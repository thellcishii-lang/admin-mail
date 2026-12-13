import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { imapConfigFor } from "./mailboxes";
import { senderNameMatches } from "./masking";

export class NotConfiguredError extends Error {}
export class ConnectionError extends Error {}

// 運営者のアドレス（移行シード用。新規顧客のアドレスは mailboxes テーブルで管理する）
export const ADDRESSES = [
  "info@push-taro.com",
  "admin@agent-partners.space",
  "info@agent-partners.space",
  "info@mottecogoods.com",
];

export function imapConfigured(mailbox) {
  return Boolean(imapConfigFor(mailbox));
}

async function withClient(fn, mailbox) {
  const config = imapConfigFor(mailbox);
  if (!config) throw new NotConfiguredError("IMAPが未設定です");
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: true,
    auth: { user: config.user, pass: config.pass },
    logger: false,
  });
  try {
    await client.connect();
    return await fn(client);
  } catch (e) {
    if (e instanceof NotConfiguredError) throw e;
    throw new ConnectionError(e.responseText || e.message || "IMAP接続に失敗しました");
  } finally {
    try { await client.logout(); } catch {}
  }
}

// ImapFlow envelopes carry arrays of {name, address}; mailparser uses {value:[...]}.
function addrList(a) {
  if (!a) return [];
  const list = Array.isArray(a) ? a : a.value || [];
  return list.map((v) => ({ name: v.name || "", address: (v.address || "").toLowerCase() }));
}
function addrText(a) {
  const v = addrList(a)[0];
  if (!v) return "";
  return v.name ? `${v.name} <${v.address}>` : v.address;
}

async function resolveFolder(client, folder) {
  if (folder === "spam") {
    const boxes = await client.list();
    const junk = boxes.find((b) => b.specialUse === "\\Junk") || boxes.find((b) => /spam|junk/i.test(b.path));
    return junk ? junk.path : "Spam";
  }
  if (folder === "trash") {
    const boxes = await client.list();
    const trash = boxes.find((b) => b.specialUse === "\\Trash") || boxes.find((b) => /trash|deleted/i.test(b.path));
    return trash ? trash.path : "Trash";
  }
  return "INBOX";
}

// MOVE が使えないサーバーでは コピー＋削除 に切り替える（messageMove は失敗時に false を返す）
async function moveMessage(client, uid, destPath) {
  const moved = await client.messageMove(String(uid), destPath, { uid: true });
  if (moved) return;
  await client.messageCopy(String(uid), destPath, { uid: true });
  await client.messageDelete(String(uid), { uid: true });
}

export async function deleteMessage(uid, folder = "inbox", mailbox = null) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, folder);
    const lock = await client.getMailboxLock(path);
    try {
      if (folder === "trash") {
        await client.messageDelete(String(uid), { uid: true });
      } else {
        const trashPath = await resolveFolder(client, "trash");
        await moveMessage(client, uid, trashPath);
      }
    } finally {
      lock.release();
    }
  }, mailbox);
}

function hasFlag(flags, name) {
  return flags?.has?.(name) ?? flags?.includes?.(name) ?? false;
}

export async function listInbox({ limit = 100, folder = "inbox", address = null, mailbox = null } = {}) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, folder);
    const lock = await client.getMailboxLock(path);
    try {
      const total = client.mailbox.exists;
      const out = [];
      if (total > 0) {
        const from = Math.max(1, total - limit + 1);
        for await (const msg of client.fetch(`${from}:*`, { envelope: true, flags: true, uid: true })) {
          if (hasFlag(msg.flags, "\\Deleted")) continue; // 削除マーク済みは一般のメールソフト同様に表示しない
          const recipients = [...addrList(msg.envelope?.to), ...addrList(msg.envelope?.cc)].map((r) => r.address);
          if (address && !recipients.includes(address.toLowerCase())) continue;
          const flagged = hasFlag(msg.flags, "\\Flagged");
          if (folder === "flagged" && !flagged) continue;
          out.push({
            uid: msg.uid,
            subject: msg.envelope?.subject || "(件名なし)",
            from: addrText(msg.envelope?.from),
            to: addrText(msg.envelope?.to),
            date: msg.envelope?.date || null,
            seen: hasFlag(msg.flags, "\\Seen"),
            flagged,
          });
        }
      }
      return out.reverse();
    } finally {
      lock.release();
    }
  }, mailbox);
}

// 自動返信用: 受信トレイの新しい方から、判定に必要な情報だけ取る
// （差出人・返信先・宛先・件名・日時・Message-ID・自動送信系ヘッダー）。
// 本文は取らない。既読にもしない。
const AUTO_REPLY_HEADERS = ["auto-submitted", "x-auto-response-suppress", "precedence", "list-id", "list-unsubscribe"];

function parseHeaders(buffer) {
  const out = {};
  if (!buffer) return out;
  const text = Buffer.isBuffer(buffer) ? buffer.toString("utf8") : String(buffer);
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && current) {
      out[current] += " " + line.trim();
      continue;
    }
    const m = line.match(/^([^:\s]+):\s*(.*)$/);
    if (!m) { current = null; continue; }
    current = m[1].toLowerCase();
    out[current] = m[2].trim();
  }
  return out;
}

export async function fetchInboxForAutoReply(mailbox, limit = 100) {
  return withClient(async (client) => {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const total = client.mailbox.exists;
      const uidValidity = client.mailbox.uidValidity ? String(client.mailbox.uidValidity) : "";
      const out = [];
      if (total > 0) {
        const from = Math.max(1, total - limit + 1);
        for await (const msg of client.fetch(`${from}:*`, {
          envelope: true, flags: true, uid: true, headers: AUTO_REPLY_HEADERS,
        })) {
          if (hasFlag(msg.flags, "\\Deleted")) continue;
          const recipients = [...addrList(msg.envelope?.to), ...addrList(msg.envelope?.cc)].map((r) => r.address);
          out.push({
            uid: msg.uid,
            uidValidity,
            messageId: msg.envelope?.messageId || "",
            subject: msg.envelope?.subject || "(件名なし)",
            from: addrText(msg.envelope?.from),
            fromAddress: addrList(msg.envelope?.from)[0]?.address || "",
            replyToAddress: addrList(msg.envelope?.replyTo)[0]?.address || "",
            recipients,
            date: msg.envelope?.date || null,
            seen: hasFlag(msg.flags, "\\Seen"),
            headers: parseHeaders(msg.headers),
          });
        }
      }
      return out.reverse();
    } finally {
      lock.release();
    }
  }, mailbox);
}

// 旗（\Flagged）の付け外し。現在の状態を見て反転させる
export async function toggleFlag(uid, folder = "inbox", mailbox = null) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, folder);
    const lock = await client.getMailboxLock(path);
    try {
      const msg = await client.fetchOne(String(uid), { flags: true }, { uid: true });
      if (!msg) return;
      if (hasFlag(msg.flags, "\\Flagged")) {
        await client.messageFlagsRemove(String(uid), ["\\Flagged"], { uid: true });
      } else {
        await client.messageFlagsAdd(String(uid), ["\\Flagged"], { uid: true });
      }
    } finally {
      lock.release();
    }
  }, mailbox);
}

// まとめて削除（削除済みフォルダでは完全削除、それ以外は削除済みへ移動）
export async function bulkDelete(uids, folder = "inbox", mailbox = null) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, folder);
    const lock = await client.getMailboxLock(path);
    try {
      if (folder === "trash") {
        for (const uid of uids) await client.messageDelete(String(uid), { uid: true });
      } else {
        const trashPath = await resolveFolder(client, "trash");
        for (const uid of uids) await moveMessage(client, uid, trashPath);
      }
    } finally {
      lock.release();
    }
  }, mailbox);
}

// 削除済みから受信トレイへ戻す（1件でも複数でも）
export async function bulkRestore(uids, mailbox = null) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, "trash");
    const lock = await client.getMailboxLock(path);
    try {
      for (const uid of uids) await moveMessage(client, uid, "INBOX");
    } finally {
      lock.release();
    }
  }, mailbox);
}

export async function getMessage(uid, folder = "inbox", mailbox = null) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, folder);
    const lock = await client.getMailboxLock(path);
    try {
      const msg = await client.fetchOne(String(uid), { source: true, envelope: true, flags: true }, { uid: true });
      if (!msg) return null;
      const parsed = await simpleParser(msg.source);
      await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      return {
        uid,
        subject: parsed.subject || msg.envelope?.subject || "(件名なし)",
        from: parsed.from?.text || addrText(msg.envelope?.from),
        to: parsed.to?.text || "",
        date: parsed.date || msg.envelope?.date || null,
        text: parsed.text || "",
        attachments: (parsed.attachments || []).map((a) => a.filename),
        flagged: hasFlag(msg.flags, "\\Flagged"),
      };
    } finally {
      lock.release();
    }
  }, mailbox);
}

// AI窓口用: 受信は件数しか見せない。件名・差出人・uidの一覧は返さない。
// count はフォルダ内の総件数、unread_count は未読件数（どちらも削除マーク済みを除く）。
export async function countInbox({ folder = "inbox", mailbox = null } = {}) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, folder);
    const lock = await client.getMailboxLock(path);
    try {
      const base = folder === "flagged" ? { flagged: true, deleted: false } : { deleted: false };
      const all = await client.search(base, { uid: true });
      const unread = await client.search({ ...base, seen: false }, { uid: true });
      return {
        count: Array.isArray(all) ? all.length : 0,
        unread_count: Array.isArray(unread) ? unread.length : 0,
      };
    } finally {
      lock.release();
    }
  }, mailbox);
}

// AI窓口の返信送信用: 差出人名で最新の受信メールを探し、返信先をサーバー側で解決する。
// uid・アドレス・件名はAIには返さない。同名が複数アドレスから来ている場合は
// 最新のメールを選び、ambiguous で知らせる（名前だけ）。
const REPLY_SCAN_LIMIT = 500;

export async function getReplyTargetByName(name, folder = "inbox", mailbox = null) {
  return withClient(async (client) => {
    const path = await resolveFolder(client, folder);
    const lock = await client.getMailboxLock(path);
    try {
      const total = client.mailbox.exists;
      if (!total) return null;
      const from = Math.max(1, total - REPLY_SCAN_LIMIT + 1);
      const matches = [];
      for await (const msg of client.fetch(`${from}:*`, { envelope: true, flags: true, uid: true })) {
        if (hasFlag(msg.flags, "\\Deleted")) continue;
        const sender = addrList(msg.envelope?.from)[0];
        if (!sender?.address || !senderNameMatches(name, sender.name)) continue;
        const replyTo = addrList(msg.envelope?.replyTo)[0];
        const target = replyTo?.address ? replyTo : sender;
        matches.push({
          uid: msg.uid,
          address: target.address,
          senderAddress: sender.address,
          name: sender.name || "",
          subject: msg.envelope?.subject || "",
          date: msg.envelope?.date ? new Date(msg.envelope.date).getTime() : 0,
        });
      }
      if (!matches.length) return null;
      matches.sort((a, b) => b.date - a.date || b.uid - a.uid);
      const latest = matches[0];
      const distinctSenders = new Set(matches.map((m) => m.senderAddress));
      return {
        address: latest.address,
        name: latest.name,
        subject: latest.subject,
        ambiguous: distinctSenders.size > 1,
      };
    } finally {
      lock.release();
    }
  }, mailbox);
}

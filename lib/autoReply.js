import { db, ensureReady } from "./db";
import { fetchInboxForAutoReply } from "./mailbox";
import { sendMail, smtpConfigured } from "./mailer";
import { imapConfigFor, listMailboxes } from "./mailboxes";
import {
  normalizeRuleInput, ruleMatches, isAutoReplyTarget,
  replySubjectFor, messageKeyFor, extractAddress,
} from "./autoReplyRules";

// 自動返信の実行エンジン。
// 受信は「開いたときにIMAPへ取りに行く」方式で定期実行が無いため、判定は
// 受信確認のタイミングで行う: 受信トレイを開いたとき／AI窓口の受信一覧を
// 見たとき／cronエンドポイント（/api/cron/auto-reply）を叩いたとき。
// ルール作成より前に届いていたメールには返さない（過去分への一斉返信防止）。

export async function listAutoReplyRules(accountId) {
  await ensureReady();
  const { rows } = await db().query(
    `SELECT r.*, b.address AS mailbox_address, t.name AS template_name
     FROM auto_reply_rules r
     JOIN mailboxes b ON b.id = r.mailbox_id
     LEFT JOIN mail_templates t ON t.id = r.template_id
     WHERE r.account_id = $1 ORDER BY b.id, r.id`,
    [accountId]
  );
  return rows;
}

export function publicRule(r) {
  return {
    id: r.id,
    mailbox_id: r.mailbox_id,
    mailbox_address: r.mailbox_address || null,
    name: r.name,
    condition_field: r.condition_field,
    match_type: r.match_type,
    // 差出人条件の値はメールアドレスそのものなのでAIには伏せる
    match_value: r.match_value && String(r.match_value).includes("@") ? "●●●" : r.match_value,
    reply_subject: r.reply_subject,
    reply_body: r.reply_body,
    template_id: r.template_id,
    template_name: r.template_name || null,
    enabled: r.enabled,
    created_at: r.created_at,
  };
}

// メールボックス・様式がそのアカウントのものか確かめてから保存する。
// 戻り値: { rule } または { error }
export async function saveAutoReplyRule(accountId, input, id = null) {
  await ensureReady();
  const data = normalizeRuleInput(input);
  if (!data.reply_body.trim()) return { error: "返信本文を入力してください" };

  let mailboxId = Number(input.mailbox_id) || null;
  if (!mailboxId && input.mailbox_address) {
    const { rows } = await db().query(
      "SELECT id FROM mailboxes WHERE account_id = $1 AND lower(address) = lower($2)",
      [accountId, String(input.mailbox_address)]
    );
    mailboxId = rows[0]?.id || null;
  }
  if (!mailboxId) return { error: "対象のアドレスが見つかりません" };
  const box = await db().query("SELECT id FROM mailboxes WHERE id = $1 AND account_id = $2", [mailboxId, accountId]);
  if (!box.rows[0]) return { error: "対象のアドレスが見つかりません" };

  let templateId = input.template_id ? Number(input.template_id) : null;
  if (templateId) {
    const t = await db().query("SELECT id FROM mail_templates WHERE id = $1 AND account_id = $2", [templateId, accountId]);
    if (!t.rows[0]) return { error: "様式が見つかりません" };
  }

  const values = [mailboxId, data.name, data.condition_field, data.match_type, data.match_value,
    data.reply_subject, data.reply_body, templateId, data.enabled];
  let rows;
  if (id) {
    ({ rows } = await db().query(
      `UPDATE auto_reply_rules SET mailbox_id = $1, name = $2, condition_field = $3, match_type = $4,
              match_value = $5, reply_subject = $6, reply_body = $7, template_id = $8, enabled = $9,
              updated_at = now()
       WHERE id = $10 AND account_id = $11 RETURNING id`,
      [...values, Number(id), accountId]
    ));
    if (!rows[0]) return { error: "ルールが見つかりません" };
  } else {
    ({ rows } = await db().query(
      `INSERT INTO auto_reply_rules
         (account_id, mailbox_id, name, condition_field, match_type, match_value,
          reply_subject, reply_body, template_id, enabled)
       VALUES ($10,$1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [...values, accountId]
    ));
  }
  const all = await listAutoReplyRules(accountId);
  return { rule: all.find((r) => r.id === rows[0].id) };
}

export async function deleteAutoReplyRule(accountId, id) {
  await ensureReady();
  const { rowCount } = await db().query(
    "DELETE FROM auto_reply_rules WHERE id = $1 AND account_id = $2",
    [Number(id), accountId]
  );
  return rowCount > 0;
}

export async function setAutoReplyRuleEnabled(accountId, id, enabled) {
  await ensureReady();
  const { rowCount } = await db().query(
    "UPDATE auto_reply_rules SET enabled = $1, updated_at = now() WHERE id = $2 AND account_id = $3",
    [Boolean(enabled), Number(id), accountId]
  );
  return rowCount > 0;
}

// 受信確認のたびにIMAPを叩き直さないための簡易スロットル（プロセス内）。
const lastRunByAccount = new Map();
const THROTTLE_MS = 20 * 1000;

// 指定メールボックス群について、有効なルールを判定して返す。
// 戻り値: { checked, sent, skipped }（失敗しても例外は投げない）
export async function runAutoReplies({ accountId, mailboxes, force = false } = {}) {
  const result = { checked: 0, sent: 0, skipped: 0 };
  try {
    await ensureReady();
    if (!force && accountId) {
      const last = lastRunByAccount.get(accountId) || 0;
      if (Date.now() - last < THROTTLE_MS) return result;
      lastRunByAccount.set(accountId, Date.now());
    }
    const boxes = (mailboxes || []).filter(Boolean);
    if (boxes.length === 0) return result;
    const boxIds = boxes.map((b) => b.id);
    const { rows: rules } = await db().query(
      "SELECT * FROM auto_reply_rules WHERE enabled AND mailbox_id = ANY($1::int[]) ORDER BY id",
      [boxIds]
    );
    if (rules.length === 0) return result;

    const ownAddresses = boxes.map((b) => b.address);
    // 同じIMAPアカウントを共有するアドレス（運営者の環境変数既定など）は1回だけ取る
    const groups = new Map();
    for (const box of boxes) {
      if (!rules.some((r) => r.mailbox_id === box.id)) continue;
      const cfg = imapConfigFor(box);
      if (!cfg) continue;
      const key = `${cfg.host}:${cfg.port}:${cfg.user}`;
      if (!groups.has(key)) groups.set(key, { box, boxes: [] });
      groups.get(key).boxes.push(box);
    }

    for (const group of groups.values()) {
      let messages;
      try {
        messages = await fetchInboxForAutoReply(group.box, 100);
      } catch {
        continue; // IMAP未設定・接続失敗時は黙って見送る（受信画面側でエラー表示される）
      }
      for (const rule of rules.filter((r) => group.boxes.some((b) => b.id === r.mailbox_id))) {
        const mailbox = boxes.find((b) => b.id === rule.mailbox_id);
        if (!mailbox || !smtpConfigured(mailbox)) continue;
        let template = null;
        if (rule.template_id) {
          const t = await db().query(
            "SELECT * FROM mail_templates WHERE id = $1 AND account_id = $2",
            [rule.template_id, rule.account_id]
          );
          template = t.rows[0] || null;
        }
        for (const message of messages) {
          result.checked++;
          if (!message.recipients.includes(mailbox.address.toLowerCase())) { result.skipped++; continue; }
          // ルール作成前に届いていたメールには返さない
          if (message.date && new Date(message.date) <= new Date(rule.created_at)) { result.skipped++; continue; }
          if (!ruleMatches(rule, message)) { result.skipped++; continue; }
          if (!isAutoReplyTarget(message, ownAddresses)) { result.skipped++; continue; }

          const sender = extractAddress(message.fromAddress || message.from);
          const to = message.replyToAddress || sender;
          if (!to) { result.skipped++; continue; }

          // 同じ差出人へは1ルールにつき1日1通まで（日本時間の日付で数える）
          const today = await db().query(
            `SELECT 1 FROM auto_reply_log
             WHERE rule_id = $1 AND sender = $2 AND status = 'sent'
               AND (created_at AT TIME ZONE 'Asia/Tokyo')::date = (now() AT TIME ZONE 'Asia/Tokyo')::date
             LIMIT 1`,
            [rule.id, sender]
          );
          if (today.rows[0]) { result.skipped++; continue; }

          // 先に記録を取ってから送る（同時実行でも同じメールに2回返さない）
          const claim = await db().query(
            `INSERT INTO auto_reply_log (rule_id, mailbox_id, sender, message_key)
             VALUES ($1,$2,$3,$4) ON CONFLICT (rule_id, message_key) DO NOTHING RETURNING id`,
            [rule.id, mailbox.id, sender, messageKeyFor(message)]
          );
          if (!claim.rows[0]) { result.skipped++; continue; }

          const subject = replySubjectFor(rule, message);
          try {
            await sendMail({
              template, to, subject, body: rule.reply_body, attachments: [], mailbox,
              headers: {
                "Auto-Submitted": "auto-replied",
                "X-Auto-Response-Suppress": "All",
              },
            });
          } catch {
            // 送信失敗時は記録を消して、次回の受信確認で再試行できるようにする
            await db().query("DELETE FROM auto_reply_log WHERE id = $1", [claim.rows[0].id]).catch(() => {});
            result.skipped++;
            continue;
          }
          await db().query("UPDATE auto_reply_log SET status = 'sent' WHERE id = $1", [claim.rows[0].id]);
          await db().query(
            `INSERT INTO sent_emails (user_id, template_id, to_address, subject, body, attachment_names, batch_id, account_id, mailbox_id)
             VALUES (NULL,$1,$2,$3,$4,'',NULL,$5,$6)`,
            [template?.id || null, to, subject, rule.reply_body, rule.account_id, mailbox.id]
          ).catch(() => {});
          result.sent++;
        }
      }
    }
  } catch {
    // 自動返信の失敗で受信画面・APIを落とさない
  }
  return result;
}

// cron用: 有効なルールがある全アカウント分を回す
export async function runAutoRepliesForAll() {
  await ensureReady();
  const { rows } = await db().query(
    `SELECT DISTINCT b.account_id FROM auto_reply_rules r
     JOIN mailboxes b ON b.id = r.mailbox_id WHERE r.enabled`
  );
  const total = { accounts: rows.length, checked: 0, sent: 0, skipped: 0 };
  for (const row of rows) {
    const boxes = await listMailboxes(row.account_id);
    const r = await runAutoReplies({ accountId: row.account_id, mailboxes: boxes, force: true });
    total.checked += r.checked;
    total.sent += r.sent;
    total.skipped += r.skipped;
  }
  return total;
}

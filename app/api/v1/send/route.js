import { db, ensureReady } from "@/lib/db";
import { authenticate, apiError } from "@/lib/apikeys";
import { listMailboxes } from "@/lib/mailboxes";
import { sendMail, smtpConfigured } from "@/lib/mailer";
import { parseAttachments } from "@/lib/attachments";
import { getReplyTargetByName, NotConfiguredError } from "@/lib/mailbox";

// AI-DXシステム: メール送信（write権限が必要）。送信履歴は sent_emails に残る。
// AI窓口からは任意のアドレスに送れない。送れるのは
//   1. 返信（reply_to_name に差出人の名前を指定。最新の受信メールを探し、宛先はサーバー側で解決）
//   2. 自分のアカウントに登録済みのアドレス宛（to_mailbox_id 指定）
// だけ。見積・請求書システム連動の /api/send（登録済み顧客宛）は別経路。
export async function POST(request) {
  await ensureReady();
  const auth = await authenticate(request, "write");
  if (auth instanceof Response) return auth;

  let payload;
  try { payload = await request.json(); } catch {
    return apiError(400, "bad_request", "リクエストが不正です");
  }
  // 任意アドレス指定は受け付けない（顧客情報を持ち出させないため）
  for (const key of ["to", "cc", "bcc", "recipient", "email", "to_address"]) {
    if (payload[key]) {
      return apiError(400, "recipient_not_allowed",
        "AI窓口からは宛先アドレスを指定できません。返信は reply_to_name（差出人の名前）、登録済みアドレス宛は to_mailbox_id を指定してください");
    }
  }
  let subject = String(payload.subject || "").trim();
  const body = String(payload.body || "");
  if (!body) {
    return apiError(400, "bad_request", "本文が必要です");
  }
  if (payload.reply_to_uid) {
    return apiError(400, "bad_request",
      "uid指定の返信はできません。返信は reply_to_name に差出人の名前を指定してください");
  }
  const replyToName = String(payload.reply_to_name || "").trim();
  if (replyToName.includes("@")) {
    return apiError(400, "recipient_not_allowed",
      "AI窓口からは宛先アドレスを指定できません。reply_to_name には差出人の名前を指定してください");
  }
  if (!replyToName && !payload.to_mailbox_id) {
    return apiError(400, "bad_request",
      "宛先の指定が必要です。返信は reply_to_name（差出人の名前）、登録済みアドレス宛は to_mailbox_id を指定してください");
  }

  // 添付: 不正なものがあればここで 400 を返し、添付なしで送らない
  let attachments = [];
  try {
    attachments = parseAttachments(payload.attachments);
  } catch (e) {
    return apiError(400, "bad_request", e.message);
  }

  let template = null;
  if (payload.template_id) {
    const { rows } = await db().query(
      "SELECT * FROM mail_templates WHERE id = $1 AND account_id = $2",
      [Number(payload.template_id), auth.account.id]
    );
    template = rows[0] || null;
  }
  if (!template) {
    const { rows } = await db().query(
      "SELECT * FROM mail_templates WHERE account_id = $1 ORDER BY position, id LIMIT 1",
      [auth.account.id]
    );
    template = rows[0] || null;
  }

  const boxes = await listMailboxes(auth.account.id);
  let mailbox = null;
  if (payload.mailbox_address) {
    mailbox = boxes.find((b) => b.address.toLowerCase() === String(payload.mailbox_address).toLowerCase()) || null;
  }
  if (!mailbox && template?.from_address) {
    mailbox = boxes.find((b) => b.address.toLowerCase() === template.from_address.toLowerCase()) || null;
  }
  if (!mailbox) mailbox = boxes[0] || null;
  if (!mailbox) return apiError(400, "no_mailbox", "送信できるアドレスが登録されていません");
  if (!smtpConfigured(mailbox)) {
    return apiError(400, "smtp_not_configured", "SMTPが未設定です（アドレス設定で登録してください）");
  }

  // 宛先解決（アドレスはサーバー側だけが知る。レスポンスには名前だけ返す）
  let to = "";
  let toName = "";
  let replyNote = null;
  if (replyToName) {
    let target;
    try {
      target = await getReplyTargetByName(replyToName, payload.folder || "inbox", mailbox);
    } catch (e) {
      if (e instanceof NotConfiguredError) {
        return apiError(400, "imap_not_configured", "受信サーバー（IMAP）が未設定です");
      }
      return apiError(502, "imap_error", `受信サーバーに接続できませんでした: ${e.message}`);
    }
    if (!target) return apiError(404, "message_not_found",
      "その名前の差出人からの受信メールが見つかりません。名前の表記を利用者に確認してください");
    to = target.address;
    toName = target.name || replyToName;
    if (target.ambiguous) {
      replyNote = "同名の差出人が複数いたため、最新の受信メールに返信しました";
    }
    if (!subject) subject = target.subject ? `Re: ${target.subject}` : "Re:";
  } else {
    const dest = boxes.find((b) => b.id === Number(payload.to_mailbox_id));
    if (!dest) return apiError(404, "mailbox_not_found", "登録済みアドレスが見つかりません");
    to = dest.address;
    toName = dest.display_name || dest.address;
    if (!subject) return apiError(400, "bad_request", "件名が必要です");
  }

  try {
    await sendMail({ template, to, subject, body, attachments, mailbox });
  } catch (e) {
    return apiError(502, "send_failed", `送信に失敗しました: ${e.message}`);
  }
  const attachmentNames = attachments.map((a) => a.filename).join(", ");
  await db().query(
    `INSERT INTO sent_emails (user_id, template_id, to_address, subject, body, attachment_names, batch_id, account_id, mailbox_id)
     VALUES (NULL,$1,$2,$3,$4,$7,NULL,$5,$6)`,
    [template?.id || null, to, subject, body, auth.account.id, mailbox.id, attachmentNames]
  );
  return Response.json({
    ok: true, from: mailbox.address, to_name: toName,
    template: template?.name || null, ...(replyNote ? { note: replyNote } : {}),
  });
}

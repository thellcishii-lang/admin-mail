import { db, ensureReady } from "@/lib/db";
import { authenticate, apiError } from "@/lib/apikeys";
import { listMailboxes } from "@/lib/mailboxes";
import { sendMail, smtpConfigured } from "@/lib/mailer";
import { parseAttachments } from "@/lib/attachments";

// AI-DXシステム: メール送信（write権限が必要）。様式と送信アドレスの解決は
// 連動送信用の /api/send と同じ考え方で、送信履歴は sent_emails に残る。
export async function POST(request) {
  await ensureReady();
  const auth = await authenticate(request, "write");
  if (auth instanceof Response) return auth;

  let payload;
  try { payload = await request.json(); } catch {
    return apiError(400, "bad_request", "リクエストが不正です");
  }
  const to = String(payload.to || "").trim();
  const subject = String(payload.subject || "").trim();
  const body = String(payload.body || "");
  if (!to || !subject || !body) {
    return apiError(400, "bad_request", "宛先・件名・本文が必要です");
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
  return Response.json({ ok: true, from: mailbox.address, template: template?.name || null });
}

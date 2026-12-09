import nodemailer from "nodemailer";

// 運営者への申込み通知。宛先はサイトメールと運営者のGmailの両方。
export const OPERATOR_NOTIFY_RECIPIENTS = [
  "admin@agent-partners.space",
  "everyone.s.ishii@gmail.com",
];

export function buildOperatorNotification({ event = "アカウント作成／申し込み受付", company, email, address, accountId, plan, at = new Date() } = {}) {
  const timestamp = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  }).format(at);
  const lines = [
    "HTMLメールで新しい申し込みがありました。",
    "",
    "製品：HTMLメール",
    `イベント：${event}`,
    `会社名：${company || "（不明）"}`,
    `管理者メール：${email || "（不明）"}`,
  ];
  if (address) lines.push(`最初のアドレス：${address}`);
  if (accountId != null) lines.push(`アカウントID：${accountId}`);
  if (plan) lines.push(`プラン：${plan}`);
  lines.push(`日時：${timestamp}（JST）`);
  return {
    to: [...OPERATOR_NOTIFY_RECIPIENTS],
    subject: `【HTMLメール】${event}：${company || email || ""}`,
    text: lines.join("\n"),
  };
}

// 運営者のZoho SMTP（環境変数 INFOMAIL_USER / INFOMAIL_PASS）で送る。
// lib/mailboxes.js の smtpConfigFor(null) の環境変数側と同じ設定。
async function sendViaOperatorSmtp(message) {
  const user = process.env.INFOMAIL_USER?.trim();
  const pass = process.env.INFOMAIL_PASS?.trim();
  if (!user || !pass) throw new Error("INFOMAIL_USER / INFOMAIL_PASS が未設定です");
  const transport = nodemailer.createTransport({
    host: (process.env.SMTP_HOST || "smtp.zoho.jp").trim(),
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  const from = (process.env.MAIL_FROM || user).trim();
  await transport.sendMail({ from: `"HTMLメール" <${from}>`, ...message });
}

// 通知の失敗でアカウント作成を止めない。例外は投げず、ログに残して結果を返す。
// send はテスト用の差し替え口。
export async function notifyOperatorSignup(info, send = sendViaOperatorSmtp) {
  try {
    const message = buildOperatorNotification(info);
    await send(message);
    return { ok: true, to: message.to };
  } catch (err) {
    console.error("[operatorNotify] 申込み通知メールの送信に失敗:", err?.message || err);
    return { ok: false, error: String(err?.message || err) };
  }
}

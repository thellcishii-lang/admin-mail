import nodemailer from "nodemailer";

// 運営者への申込み通知。宛先はサイトメールと運営者のGmailに、
// dxtaro90@gmail.com を追加（2026-12-27 ユーザー指示）。
export const OPERATOR_NOTIFY_RECIPIENTS = [
  "admin@agent-partners.space",
  "everyone.s.ishii@gmail.com",
  "dxtaro90@gmail.com",
];

function formatJst(at) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  }).format(at);
}

export function buildOperatorNotification({ event = "アカウント作成／申し込み受付", company, email, address, accountId, plan, at = new Date() } = {}) {
  const timestamp = formatJst(at);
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

// テスト送信を実行できるのは運営者アカウントの管理者だけ。
// kind:"admin" は各顧客アカウントの管理者も含むため、それだけでは不十分。
// 運営者アカウントは lib/db.js と同じく「最初のアカウント」とし、
// 環境変数 OPERATOR_EMAIL が設定されていればそのメール一致でも可とする。
export function isOperatorAdmin(user, opts = {}) {
  return operatorAccessState(user, opts) === "ok";
}

// 運営コンソールへの入り方の判定。画面表示の出し分けにも使う。
// - "ok": 運営者アカウントの管理者ログイン
// - "mailbox": 運営者アカウントのアドレス（メールボックス）ログイン。
//   本人でも管理者ログインではないので入れないが、理由を表示する対象。
// - "denied": それ以外（顧客アカウント等）
export function operatorAccessState(user, { operatorAccountId = null, operatorEmail = "" } = {}) {
  if (!user) return "denied";
  const isOperatorAccount =
    operatorAccountId != null && Number(user.accountId) === Number(operatorAccountId);
  if (user.kind === "mailbox") return isOperatorAccount ? "mailbox" : "denied";
  if (user.kind !== "admin") return "denied";
  if (isOperatorAccount) return "ok";
  const expected = String(operatorEmail || "").trim().toLowerCase();
  return !!expected && String(user.email || "").trim().toLowerCase() === expected ? "ok" : "denied";
}

export function buildTestNotification({ at = new Date(), requestedBy = "" } = {}) {
  const lines = [
    "これは運営者通知メールのテスト送信です。実際の申し込みではありません。",
    "",
    "製品：HTMLメール",
    "イベント：テスト送信",
    `宛先：${OPERATOR_NOTIFY_RECIPIENTS.join("、")}`,
  ];
  if (requestedBy) lines.push(`実行者：${requestedBy}`);
  lines.push(`日時：${formatJst(at)}（JST）`);
  return {
    to: [...OPERATOR_NOTIFY_RECIPIENTS],
    subject: "【テスト】【HTMLメール】運営者通知メールのテスト送信",
    text: lines.join("\n"),
  };
}

// 申込み通知と同じ経路（運営者SMTP）で両宛先へテスト送信する。
// 失敗時は例外を投げず { ok: false, error } を返し、呼び出し側で表示する。
// send はテスト用の差し替え口。
export async function sendOperatorTestNotification(info = {}, send = sendViaOperatorSmtp) {
  try {
    const message = buildTestNotification(info);
    await send(message);
    return { ok: true, to: message.to };
  } catch (err) {
    console.error("[operatorNotify] テスト通知メールの送信に失敗:", err?.message || err);
    return { ok: false, error: String(err?.message || err) };
  }
}

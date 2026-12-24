import { db } from "./db";
import { listMailboxes } from "./mailboxes";

// AI窓口の現状（setup-status）。連携URL本文の冒頭と
// GET /api/v1/setup-status（連携URLでは {AI連携URL}/setup-status）の
// 両方で同じ内容を使う。秘密（接続設定・パスワード）は返さない。
export async function buildSetupStatus(account, key) {
  const boxes = await listMailboxes(account.id);
  const { rows: tpl } = await db().query(
    "SELECT COUNT(*)::int AS c FROM mail_templates WHERE account_id = $1",
    [account.id]
  );
  const { rows: rules } = await db().query(
    `SELECT COUNT(*)::int AS c, COUNT(*) FILTER (WHERE enabled)::int AS enabled
     FROM auto_reply_rules WHERE account_id = $1`,
    [account.id]
  );
  const canSend = String(key?.scopes || "").split(" ").includes("write");

  const remaining = [];
  if (boxes.length === 0) {
    remaining.push("メールアドレスがまだ登録されていません。利用者に設定画面でアドレスを登録してもらってください");
  }
  for (const box of boxes) {
    if (!box.use_env_defaults && !box.imap_user) {
      remaining.push(box.address + " の受信サーバー（IMAP）が未設定です");
    }
    if (!box.use_env_defaults && !box.smtp_user) {
      remaining.push(box.address + " の送信サーバー（SMTP）が未設定です");
    }
  }
  if (!canSend) {
    remaining.push("この連携は読み取りのみです。メール送信が必要なら、利用者に「読み取り＋送信」の権限でAI連携URLを発行してもらってください");
  }

  return {
    ok: true,
    connected: true,
    account: { id: account.id, name: account.name },
    scopes: key?.scopes || "read",
    canSend,
    mailboxCount: boxes.length,
    mailboxes: boxes.map((b) => ({ id: b.id, address: b.address, display_name: b.display_name })),
    templateCount: tpl[0]?.c ?? 0,
    autoReplyRuleCount: rules[0]?.c ?? 0,
    autoReplyEnabledCount: rules[0]?.enabled ?? 0,
    remaining,
    next: "GET /mailboxes でアドレスを確認し、GET /inbox で受信件数を確認して現状を報告してください。受信メールの本文はこの窓口では読めません。本文は利用者が画面で開いて確認します。",
  };
}

import { db, ensureReady } from "./db.js";

// 運営コンソール（/operator）用のアカウント一覧と集計。
// 自社用（is_internal）は売上・契約数等の集計から除外し、別掲で数える。
// 課金・申し込み受付は第3段で実装予定のため、ここでは件数のみ扱う。

export function summarizeAccounts(accounts = []) {
  const summary = {
    total: accounts.length,
    sales: 0, // 販売先（集計対象）
    internal: 0, // 自社用（集計から除外）
    mailboxes: 0,
    salesMailboxes: 0,
    internalMailboxes: 0,
  };
  for (const account of accounts) {
    const boxes = Number(account.mailbox_count) || 0;
    summary.mailboxes += boxes;
    if (account.is_internal) {
      summary.internal += 1;
      summary.internalMailboxes += boxes;
    } else {
      summary.sales += 1;
      summary.salesMailboxes += boxes;
    }
  }
  return summary;
}

export async function listOperatorAccounts() {
  await ensureReady();
  const { rows } = await db().query(
    `SELECT a.id, a.name, a.created_at, a.units, a.api_enabled, a.is_internal,
            (SELECT email FROM users WHERE account_id = a.id ORDER BY id LIMIT 1) AS admin_email,
            (SELECT COUNT(*)::int FROM mailboxes WHERE account_id = a.id) AS mailbox_count
       FROM accounts a
      ORDER BY a.id`
  );
  return rows;
}

export async function setAccountInternal(accountId, isInternal) {
  await ensureReady();
  const { rows } = await db().query(
    "UPDATE accounts SET is_internal = $1 WHERE id = $2 RETURNING id, is_internal",
    [!!isInternal, Number(accountId)]
  );
  return rows[0] || null;
}

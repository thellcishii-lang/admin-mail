// 運営コンソール集計のスタブテスト（DB・実メールには触らない）。
// 実行: node scripts/test-operator-console.mjs
import assert from "node:assert";
import { summarizeAccounts } from "../lib/operatorConsole.js";
import { isOperatorAdmin } from "../lib/operatorNotify.js";

// 自社用は販売先（集計対象）から除外し、別掲で数える
const summary = summarizeAccounts([
  { id: 1, name: "Everyone's合同会社", is_internal: true, mailbox_count: 6 },
  { id: 2, name: "販売先A", is_internal: false, mailbox_count: 3 },
  { id: 3, name: "販売先B", is_internal: false, mailbox_count: 10 },
]);
assert.deepEqual(summary, {
  total: 3,
  sales: 2,
  internal: 1,
  mailboxes: 19,
  salesMailboxes: 13,
  internalMailboxes: 6,
});

// 空・欠けた件数でも落ちない
assert.deepEqual(summarizeAccounts([]), {
  total: 0, sales: 0, internal: 0, mailboxes: 0, salesMailboxes: 0, internalMailboxes: 0,
});
assert.equal(summarizeAccounts([{ is_internal: false }]).salesMailboxes, 0);
assert.equal(summarizeAccounts([{ is_internal: true, mailbox_count: "2" }]).internalMailboxes, 2);

// コンソールに入れるのは運営者アカウントの管理者だけ
const op = { operatorAccountId: 1, operatorEmail: "" };
assert.equal(isOperatorAdmin({ kind: "admin", accountId: 1, email: "admin@agent-partners.space" }, op), true);
assert.equal(isOperatorAdmin({ kind: "admin", accountId: 2, email: "customer@example.co.jp" }, op), false);
assert.equal(isOperatorAdmin({ kind: "mailbox", accountId: 1, email: "admin@agent-partners.space" }, op), false);
assert.equal(isOperatorAdmin(null, op), false);

console.log("operatorConsole stub test: OK (internal excluded from sales counts, operator guard)");

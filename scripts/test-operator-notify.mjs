// 運営者通知のスタブテスト（実メールは送らない）。
// 実行: node scripts/test-operator-notify.mjs
import assert from "node:assert";
import { notifyOperatorSignup, OPERATOR_NOTIFY_RECIPIENTS } from "../lib/operatorNotify.js";

let sent = null;
const result = await notifyOperatorSignup(
  {
    company: "テスト株式会社",
    email: "admin@example.co.jp",
    address: "info@example.co.jp",
    accountId: 42,
    plan: "基本（1口・アドレス10個まで）",
    at: new Date("2026-12-09T03:14:16Z"),
  },
  async (message) => { sent = message; }
);

assert.equal(result.ok, true);
assert.deepEqual(sent.to, ["admin@agent-partners.space", "everyone.s.ishii@gmail.com"]);
assert.deepEqual(OPERATOR_NOTIFY_RECIPIENTS, sent.to);
assert.match(sent.subject, /HTMLメール/);
assert.match(sent.subject, /アカウント作成／申し込み受付/);
assert.match(sent.text, /製品：HTMLメール/);
assert.match(sent.text, /会社名：テスト株式会社/);
assert.match(sent.text, /管理者メール：admin@example\.co\.jp/);
assert.match(sent.text, /プラン：基本（1口・アドレス10個まで）/);
assert.match(sent.text, /2026\/12\/09 12:14:16（JST）/);

// 送信失敗でも例外を投げない（アカウント作成を止めない）
const failed = await notifyOperatorSignup(
  { company: "テスト株式会社", email: "admin@example.co.jp" },
  async () => { throw new Error("SMTP down"); }
);
assert.equal(failed.ok, false);

console.log("operatorNotify stub test: OK (both recipients, content, failure-safe)");

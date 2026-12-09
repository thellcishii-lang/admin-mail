// 連絡先マスキングのスタブテスト。実行: node scripts/test-masking.mjs
import assert from "node:assert";
import { maskParty, scrubEmails, maskMessage } from "../lib/masking.js";

const own = ["info@my-company.co.jp"];
assert.equal(maskParty("山田太郎 <yamada@example.co.jp>", own), "山田太郎");
assert.equal(maskParty("yamada@example.co.jp", own), "（名前なし）");
assert.equal(maskParty('"山田 太郎" <yamada@example.co.jp>', own), "山田 太郎");
assert.equal(maskParty("自社 <info@my-company.co.jp>", own), "自社 <info@my-company.co.jp>");
assert.equal(maskParty("山田 <yamada@example.co.jp>, 佐藤 <sato@example.co.jp>", own), "山田, 佐藤");
assert.equal(maskParty("", own), "");

assert.equal(scrubEmails("連絡先は yamada@example.co.jp です", own), "連絡先は ●●● です");
assert.equal(scrubEmails("自社は info@my-company.co.jp です", own), "自社は info@my-company.co.jp です");

const masked = maskMessage({
  from: "山田太郎 <yamada@example.co.jp>",
  to: "自社 <info@my-company.co.jp>",
  subject: "yamada@example.co.jp より",
  text: "メールは yamada@example.co.jp、電話は本文に残る",
}, own);
assert.equal(masked.from, "山田太郎");
assert.equal(masked.to, "自社 <info@my-company.co.jp>");
assert.ok(!masked.subject.includes("yamada@example.co.jp"));
assert.ok(!masked.text.includes("yamada@example.co.jp"));

console.log("test-masking: all passed");

// 連絡先マスキングのスタブテスト。実行: node scripts/test-masking.mjs
import assert from "node:assert";
import {
  maskParty, scrubEmails, scrubPhones, scrubAddresses,
} from "../lib/masking.js";
import { normalizeSenderName, senderNameMatches } from "../lib/masking.js";

const own = ["info@my-company.co.jp"];
assert.equal(maskParty("山田太郎 <yamada@example.co.jp>", own), "山田太郎");
assert.equal(maskParty("yamada@example.co.jp", own), "（名前なし）");
assert.equal(maskParty('"山田 太郎" <yamada@example.co.jp>', own), "山田 太郎");
assert.equal(maskParty("自社 <info@my-company.co.jp>", own), "自社 <info@my-company.co.jp>");
assert.equal(maskParty("山田 <yamada@example.co.jp>, 佐藤 <sato@example.co.jp>", own), "山田, 佐藤");
assert.equal(maskParty("", own), "");

assert.equal(scrubEmails("連絡先は yamada@example.co.jp です", own), "連絡先は ●●● です");
assert.equal(scrubEmails("自社は info@my-company.co.jp です", own), "自社は info@my-company.co.jp です");

// 差出人名の照合（返信は名前指定。uid・アドレスはAIに見せない）
assert.equal(normalizeSenderName("山田 太郎さん"), "山田太郎");
assert.ok(senderNameMatches("山田さん", "山田太郎"));
assert.ok(senderNameMatches("山田太郎", "株式会社山田 山田太郎"));
assert.ok(senderNameMatches("山田 太郎 様", "山田太郎"));
assert.ok(!senderNameMatches("佐藤さん", "山田太郎"));
assert.ok(!senderNameMatches("", "山田太郎"));
assert.ok(!senderNameMatches("山田さん", ""));

// 電話番号: 署名の形は伏せる
for (const s of [
  "TEL: 090-1234-5678",
  "電話 03-1234-5678",
  "携帯：08012345678",
  "FAX 042-123-4567",
  "0120-123-456",
  "0800-123-4567",
  "0570-123-456",
  "(03)1234-5678",
  "（090）1234-5678",
  "+81-90-1234-5678",
  "０９０－１２３４－５６７８",
  "TEL: 0312345678",
]) {
  assert.ok(!/[0-9０-９]{4}/.test(scrubPhones(s).replace(/TEL|FAX/g, "")), `phone masked: ${s} -> ${scrubPhones(s)}`);
}
// 日付・金額・注文番号・郵便番号は電話として伏せない
for (const s of ["2026-12-09", "12月9日 18:00", "¥43,780", "注文番号 202612-004", "〒357-0123", "見積 202612-002 合計 84,107円"]) {
  assert.equal(scrubPhones(s), s, `not phone: ${s}`);
}

// 郵便番号・住所
assert.equal(scrubAddresses("〒357-0123 埼玉県飯能市中藤下郷23-21"), "〒●●● ●●●");
assert.ok(!scrubAddresses("住所：東京都新宿区西新宿2-8-1").includes("西新宿"));
assert.ok(!scrubAddresses("飯能市中藤下郷23-21").includes("中藤"));
assert.equal(scrubAddresses("来週の月曜日に伺います"), "来週の月曜日に伺います");

console.log("test-masking: all passed");

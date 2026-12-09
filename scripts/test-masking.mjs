// 連絡先マスキングのスタブテスト。実行: node scripts/test-masking.mjs
import assert from "node:assert";
import {
  maskParty, scrubEmails, scrubPhones, scrubAddresses,
  maskInboxMessage, maskMessageMetadata, maskMessage,
} from "../lib/masking.js";

const own = ["info@my-company.co.jp"];
assert.equal(maskParty("山田太郎 <yamada@example.co.jp>", own), "山田太郎");
assert.equal(maskParty("yamada@example.co.jp", own), "（名前なし）");
assert.equal(maskParty('"山田 太郎" <yamada@example.co.jp>', own), "山田 太郎");
assert.equal(maskParty("自社 <info@my-company.co.jp>", own), "自社 <info@my-company.co.jp>");
assert.equal(maskParty("山田 <yamada@example.co.jp>, 佐藤 <sato@example.co.jp>", own), "山田, 佐藤");
assert.equal(maskParty("", own), "");

assert.equal(scrubEmails("連絡先は yamada@example.co.jp です", own), "連絡先は ●●● です");
assert.equal(scrubEmails("自社は info@my-company.co.jp です", own), "自社は info@my-company.co.jp です");

const rawMessage = {
  uid: 123,
  from: "山田太郎 <yamada@example.co.jp>",
  to: "自社 <info@my-company.co.jp>",
  subject: "連絡先 yamada@example.co.jp / 090-1234-5678",
  date: "2026-12-10T00:00:00.000Z",
  seen: false,
  flagged: true,
  text: "本文の秘密",
  body: "本文の秘密",
  html: "<p>本文の秘密</p>",
  snippet: "抜粋の秘密",
  attachments: ["秘密.pdf"],
};

// 一覧は uid・件名・差出人名・日時だけ。本文・抜粋・添付名は出さない。
const listed = maskInboxMessage(rawMessage, own);
assert.deepEqual(Object.keys(listed), ["uid", "subject", "from", "date"]);
assert.equal(listed.uid, 123);
assert.equal(listed.from, "山田太郎");
assert.ok(!listed.subject.includes("yamada@example.co.jp"));
assert.ok(!listed.subject.includes("090-1234-5678"));
assert.ok(!JSON.stringify(listed).includes("秘密"));

// 1件取得もメタデータだけ。本文確認は画面へ誘導する。
const masked = maskMessageMetadata(rawMessage, own);
assert.equal(masked.from, "山田太郎");
assert.equal(masked.to, "自社 <info@my-company.co.jp>");
assert.equal(masked.seen, false);
assert.equal(masked.flagged, true);
assert.equal(masked.note, "本文は画面で確認してください");
for (const key of ["text", "body", "html", "snippet", "attachments"]) {
  assert.ok(!(key in masked), `${key} must be sealed`);
}
assert.ok(!JSON.stringify(masked).includes("秘密"));

// 旧 maskMessage 経由でも本文は返らない。
assert.ok(!("text" in maskMessage(rawMessage, own)));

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

// 自動返信ルール判定のスタブテスト（DB・実メールには触らない）。
// 実行: node scripts/test-auto-reply.mjs
import assert from "node:assert";
import {
normalizeRuleInput, extractAddress, ruleMatches,
isAutoReplyTarget, replySubjectFor, messageKeyFor,
} from "../lib/autoReplyRules.js";

// 既定は完全一致・差出人
const d = normalizeRuleInput({ reply_body: "ありがとうございます"});
assert.equal(d.condition_field, "from");
assert.equal(d.match_type, "exact");
assert.equal(d.enabled, true);

// 差出人の完全一致（大文字小文字・表示名付きでも当たる）
const fromRule = { condition_field: "from", match_type: "exact", match_value: "Info@Example.co.jp"};
assert.equal(ruleMatches(fromRule, { fromAddress: "info@example.co.jp", subject: "x"}), true);
assert.equal(ruleMatches(fromRule, { from: "山田 <info@example.co.jp>", subject: "x"}), true);
assert.equal(ruleMatches(fromRule, { fromAddress: "info2@example.co.jp", subject: "x"}), false);
assert.equal(ruleMatches(fromRule, { fromAddress: "info@example.co.jp.evil.com", subject: "x"}), false);

// 差出人の「含む」（ドメイン指定など）
const domainRule = { condition_field: "from", match_type: "contains", match_value: "@example.co.jp"};
assert.equal(ruleMatches(domainRule, { fromAddress: "a@example.co.jp"}), true);
assert.equal(ruleMatches(domainRule, { fromAddress: "a@other.jp"}), false);

// 件名の完全一致・含む
const subjExact = { condition_field: "subject", match_type: "exact", match_value: "お問い合わせ"};
assert.equal(ruleMatches(subjExact, { subject: "お問い合わせ"}), true);
assert.equal(ruleMatches(subjExact, { subject: " お問い合わせ "}), true);
assert.equal(ruleMatches(subjExact, { subject: "お問い合わせです"}), false);
const subjContains = { condition_field: "subject", match_type: "contains", match_value: "お問い合わせ"};
assert.equal(ruleMatches(subjContains, { subject: "お問い合わせです"}), true);

// 条件の値が空ならすべてのメール（不在通知）
assert.equal(ruleMatches({ condition_field: "from", match_type: "exact", match_value: ""},
{ fromAddress: "anyone@example.com", subject: "x"}), true);

// ループ防止
const own = ["info@push-taro.com", "admin@agent-partners.space"];
assert.equal(isAutoReplyTarget({ fromAddress: "customer@example.com", headers: {}}, own), true);
assert.equal(isAutoReplyTarget({ fromAddress: "info@push-taro.com", headers: {}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "no-reply@example.com", headers: {}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "noreply@example.com", headers: {}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "MAILER-DAEMON@example.com", headers: {}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "postmaster@example.com", headers: {}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "a@example.com", headers: { "auto-submitted": "auto-replied"}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "a@example.com", headers: { "auto-submitted": "no"}}, own), true);
assert.equal(isAutoReplyTarget({ fromAddress: "a@example.com", headers: { "x-auto-response-suppress": "All"}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "a@example.com", headers: { "list-id": "<x>"}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "a@example.com", headers: { precedence: "bulk"}}, own), false);
assert.equal(isAutoReplyTarget({ fromAddress: "", headers: {}}, own), false);
// no-reply を含むだけの通常アドレスは止めない
assert.equal(isAutoReplyTarget({ fromAddress: "noreplyfan@example.com", headers: {}}, own), true);

// 返信件名
assert.equal(replySubjectFor({ reply_subject: "受け付けました"}, { subject: "質問"}), "受け付けました");
assert.equal(replySubjectFor({ reply_subject: ""}, { subject: "質問"}), "Re: 質問");
assert.equal(replySubjectFor({ reply_subject: ""}, { subject: "Re: 質問"}), "Re: 質問");

// 重複防止キー
assert.equal(messageKeyFor({ messageId: "<abc@example.com>", uid: 5}), "mid:<abc@example.com>");
assert.equal(messageKeyFor({ uid: 5, uidValidity: "123"}), "uid:123:5");

// アドレス抽出
assert.equal(extractAddress("山田 太郎 <Yamada@Example.co.jp>"), "yamada@example.co.jp");
assert.equal(extractAddress("plain@example.co.jp"), "plain@example.co.jp");
assert.equal(extractAddress("名前だけ"), "");

console.log("autoReply stub test: OK (exact/contains, loop guard, subject, dedupe key)");

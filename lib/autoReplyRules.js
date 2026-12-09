// 自動返信ルールの判定ロジック（純粋関数。DB・IMAP・送信には触らない）。
// ルール: アドレス（メールボックス）ごとに、条件（差出人メール／件名）×
// 完全一致（既定）／含む で判定し、当たったら決めた件名・本文で返す。
// 条件の値が空のルールは「すべてのメール」に一致する（不在通知など）。

export const CONDITION_FIELDS = ["from", "subject"];
export const MATCH_TYPES = ["exact", "contains"];

export function normalizeRuleInput(input = {}) {
  const conditionField = CONDITION_FIELDS.includes(input.condition_field) ? input.condition_field : "from";
  const matchType = MATCH_TYPES.includes(input.match_type) ? input.match_type : "exact";
  return {
    name: String(input.name || "").trim().slice(0, 80),
    condition_field: conditionField,
    match_type: matchType,
    match_value: String(input.match_value || "").trim().slice(0, 300),
    reply_subject: String(input.reply_subject || "").trim().slice(0, 300),
    reply_body: String(input.reply_body || "").slice(0, 20000),
    enabled: input.enabled === undefined ? true : Boolean(input.enabled),
  };
}

// 差出人文字列（"名前 <addr>" 形式も可）からメールアドレスだけを取り出す
export function extractAddress(text) {
  const s = String(text || "").trim();
  const m = s.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (m) return m[1].toLowerCase();
  const bare = s.match(/[^\s<>]+@[^\s<>]+/);
  return bare ? bare[0].toLowerCase() : "";
}

// ルールがこのメールに当たるか。message: { fromAddress, subject }
export function ruleMatches(rule, message) {
  const value = String(rule.match_value || "").trim();
  if (!value) return true; // 空 = すべてのメール
  const target = rule.condition_field === "subject"
    ? String(message.subject || "").trim()
    : extractAddress(message.fromAddress || message.from || "");
  if (rule.match_type === "contains") {
    return target.toLowerCase().includes(value.toLowerCase());
  }
  // 完全一致（差出人は大文字小文字を区別しない。件名は前後空白だけ落として比べる）
  if (rule.condition_field === "subject") return target === value;
  return target.toLowerCase() === value.toLowerCase();
}

// ループ防止: 自動返信・配信不能・メーリングリスト・no-reply 系には返さない。
// message: { fromAddress, subject, headers: { 'auto-submitted': '...', ... } }
export function isAutoReplyTarget(message, ownAddresses = []) {
  const from = extractAddress(message.fromAddress || message.from || "");
  if (!from) return false;
  const own = ownAddresses.map((a) => String(a || "").toLowerCase());
  if (own.includes(from)) return false;

  const local = from.split("@")[0] || "";
  if (/(^|[._-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|auto-?reply|autoreply|bounce|bounces)([._-]|$)/.test(local)) {
    return false;
  }
  if (from.includes("mailer-daemon")) return false;

  const headers = message.headers || {};
  const autoSubmitted = String(headers["auto-submitted"] || "").trim().toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return false;
  if (headers["x-auto-response-suppress"]) return false;
  if (headers["list-id"] || headers["list-unsubscribe"]) return false;
  const precedence = String(headers["precedence"] || "").trim().toLowerCase();
  if (["bulk", "junk", "list"].includes(precedence)) return false;

  return true;
}

// 返信件名。ルールに件名があればそれ、なければ Re: 元件名（Re: の重ね付けはしない）
export function replySubjectFor(rule, message) {
  const fixed = String(rule.reply_subject || "").trim();
  if (fixed) return fixed;
  const original = String(message.subject || "").trim() || "(件名なし)";
  return /^re:/i.test(original) ? original : `Re: ${original}`;
}

// 重複防止キー。Message-ID があればそれ、なければ IMAP の UID（UIDVALIDITY込み）
export function messageKeyFor(message) {
  if (message.messageId) return `mid:${String(message.messageId).trim()}`;
  return `uid:${message.uidValidity || 0}:${message.uid}`;
}

export function ruleLabel(rule) {
  if (rule.name) return rule.name;
  const field = rule.condition_field === "subject" ? "件名" : "差出人";
  const type = rule.match_type === "contains" ? "を含む" : "と完全一致";
  return rule.match_value ? `${field}が「${rule.match_value}」${type}` : "すべてのメール";
}

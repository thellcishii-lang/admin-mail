// AI窓口（hmk_）向けの連絡先マスキング。
// 差出人・宛先は名前だけAIに見せ、メールアドレスは見せない。
// 自分のアカウントのアドレス（mailboxes）だけはそのまま返す。
// 件名・本文に書かれたメールアドレスも伏せる（差出人が本文に書いた
// 電話番号などまでは伏せきれない）。

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function ownSet(ownAddresses = []) {
  return new Set(ownAddresses.map((a) => String(a).toLowerCase()));
}

// "山田太郎 <yamada@example.co.jp>" → "山田太郎"
// "yamada@example.co.jp" → "（名前なし）"
// 自分のアドレスはそのまま。複数宛先はカンマ区切りでそれぞれ処理。
export function maskParty(text, ownAddresses = []) {
  if (!text) return "";
  const own = ownSet(ownAddresses);
  const parts = [];
  const re = /(?:"([^"]+)"|([^<,]+?))?\s*<([^>]+)>|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
  let m;
  while ((m = re.exec(String(text))) !== null) {
    const name = (m[1] || m[2] || "").trim();
    const address = (m[3] || m[4] || "").trim().toLowerCase();
    if (!address) continue;
    if (own.has(address)) {
      parts.push(name ? `${name} <${address}>` : address);
    } else {
      parts.push(name || "（名前なし）");
    }
  }
  return parts.length ? parts.join(", ") : "（名前なし）";
}

// 件名・本文中のメールアドレスを伏せる（自分のアドレスは除く）。
export function scrubEmails(text, ownAddresses = []) {
  if (!text) return text || "";
  const own = ownSet(ownAddresses);
  return String(text).replace(EMAIL_RE, (addr) =>
    own.has(addr.toLowerCase()) ? addr : "●●●"
  );
}

export function maskMessage(message, ownAddresses = []) {
  if (!message) return message;
  const out = { ...message };
  if ("from" in out) out.from = maskParty(out.from, ownAddresses);
  if ("to" in out) out.to = maskParty(out.to, ownAddresses);
  if ("subject" in out) out.subject = scrubEmails(out.subject, ownAddresses);
  if ("text" in out) out.text = scrubEmails(out.text, ownAddresses);
  return out;
}

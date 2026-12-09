// AI窓口（hmk_）向けの連絡先マスキングと本文封印。
// 差出人・宛先は名前だけAIに見せ、メールアドレスは見せない。
// 自分のアカウントのアドレス（mailboxes）だけはそのまま返す。
// 件名に書かれたメールアドレス・電話番号・住所らしい並びも伏せる。
// 受信メールの本文・抜粋・添付ファイル名はAI窓口へ返さない。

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

// 件名中のメールアドレスを伏せる（自分のアドレスは除く）。
export function scrubEmails(text, ownAddresses = []) {
  if (!text) return text || "";
  const own = ownSet(ownAddresses);
  return String(text).replace(EMAIL_RE, (addr) =>
    own.has(addr.toLowerCase()) ? addr : "●●●"
  );
}

// 電話番号らしい並びを伏せる。日付・金額・注文番号を巻き込まないよう、
// 0始まりで合計10〜11桁、区切り付きのグループ形を条件にする。
const D = "[0-9０-９]";
const SEP = "[-－‐‑‒–—―・ ]";
const PHONE_RES = [
  // 国際表記 +81-90-1234-5678
  new RegExp(`[+＋]81${SEP}?[1-9１-９]${D}{0,3}${SEP}${D}{1,4}${SEP}${D}{4}`, "g"),
  // 括弧付き市外局番 (03)1234-5678 / （090）1234-5678
  new RegExp(`[(（][0０]${D}{1,4}[)）]${D}{1,4}${SEP}${D}{3,4}`, "g"),
  // 区切り付き 090-1234-5678 / 03-1234-5678 / 0120-123-456 / 0570-123-456
  new RegExp(`(?<!${D})[0０]${D}{1,4}${SEP}${D}{1,4}${SEP}${D}{3,4}(?!${D})`, "g"),
  // 区切りなし携帯・フリーダイヤル 09012345678 / 0120123456 / 08001234567
  new RegExp(`(?<!${D})(?:[0０][5789５７８９][0０]${D}{8}|[0０]120${D}{6}|[0０]800${D}{7})(?!${D})`, "g"),
];

function digitCount(s) {
  return (s.match(/[0-9０-９]/g) || []).length;
}

export function scrubPhones(text) {
  if (!text) return text || "";
  let out = String(text);
  // TEL: 0312345678 のような接頭辞付き区切りなし固定電話
  out = out.replace(
    new RegExp(`((?:TEL|Tel|tel|電話|携帯|FAX|Fax|fax)[:： ]*)[0０]${D}{9,10}(?!${D})`, "g"),
    "$1●●●"
  );
  for (const re of PHONE_RES) {
    out = out.replace(re, (m) => {
      const n = digitCount(m);
      // +81表記は国番号込みで11〜12桁、それ以外は10〜11桁だけ伏せる
      const ok = m.startsWith("+") || m.startsWith("＋") ? n >= 11 && n <= 12 : n === 10 || n === 11;
      return ok ? "●●●" : m;
    });
  }
  return out;
}

const PREFECTURES =
  "北海道|青森県|岩手県|宮城県|秋田県|山形県|福島県|茨城県|栃木県|群馬県|埼玉県|千葉県|東京都|神奈川県|新潟県|富山県|石川県|福井県|山梨県|長野県|岐阜県|静岡県|愛知県|三重県|滋賀県|京都府|大阪府|兵庫県|奈良県|和歌山県|鳥取県|島根県|岡山県|広島県|山口県|徳島県|香川県|愛媛県|高知県|福岡県|佐賀県|長崎県|熊本県|大分県|宮崎県|鹿児島県|沖縄県";

// 郵便番号（〒付き）と、都道府県＋市区町村＋番地らしい住所を伏せる。
// 番地の無い住所や建物名だけの行は、誤爆を避けるため伏せきれない。
export function scrubAddresses(text) {
  if (!text) return text || "";
  let out = String(text);
  out = out.replace(new RegExp(`〒 ?${D}{3}${SEP}${D}{4}`, "g"), "〒●●●");
  out = out.replace(
    new RegExp(
      `(?:${PREFECTURES})[^\\s、。]{0,24}?(?:市|区|町|村)[^\\s、。]{0,24}?(?:${D}{1,4}丁目|${D}{1,4}番地?|${D}{1,4}${SEP}${D}{1,4})(?:${SEP}${D}{1,4})?(?:号)?`,
      "g"
    ),
    "●●●"
  );
  // 都道府県なし: 飯能市中藤下郷23-21 のような市区町村＋地名＋番地
  out = out.replace(
    new RegExp(
      `[一-龥]{2,6}(?:市|区|町|村)[一-龥ぁ-んァ-ヶー]{1,12}${D}{1,4}${SEP}${D}{1,4}(?:${SEP}${D}{1,4})?`,
      "g"
    ),
    "●●●"
  );
  return out;
}

export function scrubBody(text, ownAddresses = []) {
  return scrubAddresses(scrubPhones(scrubEmails(text, ownAddresses)));
}

// AI窓口の受信一覧用。返してよい項目だけを明示的に拾う。
// text/body/html/snippet/attachments などが将来増えても、ここを通る限り漏れない。
export function maskInboxMessage(message, ownAddresses = []) {
  if (!message) return message;
  return {
    uid: message.uid,
    subject: scrubBody(message.subject || "(件名なし)", ownAddresses),
    from: maskParty(message.from, ownAddresses),
    date: message.date || null,
  };
}

// AI窓口の1件取得用。本文そのものは返さず、画面で確認してもらう。
export function maskMessageMetadata(message, ownAddresses = []) {
  if (!message) return message;
  return {
    uid: message.uid,
    subject: scrubBody(message.subject || "(件名なし)", ownAddresses),
    from: maskParty(message.from, ownAddresses),
    to: maskParty(message.to, ownAddresses),
    date: message.date || null,
    seen: Boolean(message.seen),
    flagged: Boolean(message.flagged),
    note: "本文は画面で確認してください",
  };
}

// 旧名。呼び出し側が残っていても本文を返さないよう、メタデータだけに落とす。
export function maskMessage(message, ownAddresses = []) {
  return maskMessageMetadata(message, ownAddresses);
}

// AI連携URL（期限付きリンク）の判定と本文。じぶんでサイト作成（builder）の
// functions/lib/connect-link.js と同じ形に揃える。
// AI連携URLを発行するとURLが出て、そのURLをAIに渡すと開いた先に
// 接続一式（APIベースURL・最初に叩く先・取扱説明・現状）が全部入っている。
// キーそのものはURLに入れず、リンク用トークンのハッシュを connect_links に置く。
// 平文キーは、最初に開いてから猶予（30分）を過ぎたら消す（lib/connect.js 側で処理）。
// AIはURLを事前取得／複数回開くことがあり、一度開いたら即失効だと
// 本番の読み取り前に消費されて「リンクが切れてる」になるため、猶予内は再表示できる。
export const CONNECT_LINK_TTL_MS = 24 * 60 * 60 * 1000; // 発行から24時間
export const CONNECT_LINK_GRACE_MS = 30 * 60 * 1000; // 最初に開いてから30分は再表示できる

// リンクトークンは32バイトのhex（64文字）。形が合わないものは探しに行かない。
export function isConnectLinkToken(token) {
  return typeof token === "string" && /^[0-9a-f]{64}$/.test(token);
}

// 保存済み行と現在時刻から、開けるかどうかを判定する。
// data: { apiKey（平文）, expiresAt（Date or millis）, usedAt, keyStatus } | null
function toMillis(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

export function connectLinkState(data, nowMs) {
  if (!data) return "not_found";
  // キーが無効化されたら連携URLも止まる（本文も続きパスも）
  if (data.keyStatus && data.keyStatus !== "active") return "revoked";
  if (typeof data.apiKey !== "string" || !data.apiKey) return "not_found";
  const usedMs = toMillis(data.usedAt);
  if (usedMs !== null && nowMs > usedMs + CONNECT_LINK_GRACE_MS) return "used";
  const exp = toMillis(data.expiresAt);
  if (exp !== null && nowMs > exp) return "expired";
  return "ok";
}

// AIがURLを開いた先で読む現状。setup-status の内容を、連携URL本文の冒頭に
// そのまま載せる形。続きパスを叩く段階で止まるAIでも、開いた時点で
// 接続確認・アカウント・アドレス一覧・現状が分かる。
export function setupStatusLines(status) {
  if (!status || status.connected !== true) return [];
  const boxes = Array.isArray(status.mailboxes) ? status.mailboxes : [];
  const lines = [
    "接続できています。HTMLメール AI窓口につながりました。",
    "",
    "アカウント: " + (status.account?.name || "（名前なし）"),
    "権限: " + (status.canSend ? "読み取り＋送信" : "読み取りのみ"),
    "",
    "アドレス一覧（" + boxes.length + "件）:",
  ];
  if (boxes.length === 0) {
    lines.push("- まだアドレスが登録されていません");
  } else {
    for (const box of boxes) {
      lines.push("- " + box.address
        + (box.display_name ? "（" + box.display_name + "）" : "")
        + " id: " + box.id);
    }
  }
  const remaining = Array.isArray(status.remaining) ? status.remaining : [];
  if (remaining.length) {
    lines.push("", "残っていること:");
    for (const item of remaining) lines.push("- " + item);
  }
  if (status.next) lines.push("", "次の一手: " + status.next);
  lines.push("", "---", "");
  return lines;
}

// 連携URLを開いた先の本文（プレーンテキスト）。
// 認証ヘッダーを付けられないAIでも繋がるよう、AI連携URL自体をAPIベースURLにする。
// 例: GET https://admin-mail-green.vercel.app/connect/{token}/setup-status（ヘッダー不要）
// apiEnabled が false のときは「接続できています」とは言わず、オンにする案内を冒頭に置く。
export function connectLinkBody({ apiKey, connectUrl, baseUrl, status, apiEnabled }) {
  const lines = [];
  if (apiEnabled === false) {
    lines.push(
      "AI窓口がオフになっています。利用者に、HTMLメールの設定画面「AI-DXシステム（AI窓口）」でオンにしてもらってください。オンにすれば、下のAPIベースURLでそのまま接続できます。",
      "",
      "---",
      "",
    );
  } else {
    lines.push(...setupStatusLines(status));
  }
  lines.push(
    "HTMLメールに接続してください。",
    "",
    "取扱説明（最初に必ず読んでください）: " + baseUrl + "/ai-manual",
    "APIベースURL: " + connectUrl,
    "このベースURLの続きにパスを付けて叩いてください。認証ヘッダーは不要です（URL自体が鍵です）。",
    "",
    "まず GET " + connectUrl + "/setup-status を叩いて接続を確認してください。",
    "アドレス一覧は GET " + connectUrl + "/mailboxes、受信件数は GET " + connectUrl + "/inbox です。以後のAPIも同じく、ベースURLの続きにパスを付けてください。",
    "",
    "ヘッダーを付けられる環境では、代わりに APIベースURL " + baseUrl + "/api/v1 に認証ヘッダー Authorization: Bearer " + apiKey + " を付けて叩いても同じです。",
    "確認できたら、取扱説明 " + baseUrl + "/ai-manual を読んで、アドレスと受信件数を確認し、現状を報告してください。受信メールの本文はこの窓口では読めません。本文は利用者が画面で開いて確認します。",
    "",
    "※このAI連携URLは、最初に開いてから30分以内なら何度でも開けます。上のAPIベースURLを控えてください。30分を過ぎるとこの本文は表示されなくなりますが、ベースURLでの接続はキーが無効化されるまで使えます。",
  );
  return lines.join("\n") + "\n";
}

// 開けなかったときの本文（AIにも人にも分かる形）。
export function connectLinkGoneBody(state) {
  const reason = state === "used"
    ? "このAI連携URLは、最初に開いてから30分を過ぎているため、もう表示できません。"
    : state === "expired"
      ? "このAI連携URLは期限切れです（発行から24時間）。"
      : state === "revoked"
        ? "このAI連携URLのキーは無効化されています。"
        : "このAI連携URLは見つかりませんでした。URLが途中で切れていないか確認してください。";
  return [
    reason,
    "接続するには、HTMLメールの設定画面「AI-DXシステム（AI窓口）」でAI連携URLを新しく発行し、AIに渡してください。",
  ].join("\n") + "\n";
}

// AI連携URLの続きパスを、既存のAPI（/api/v1/...）のどれに当てるか決める。
// 続きが無い（連携URLそのもの）場合は本文表示なので null。
// 知らないパスも null（呼び出し側で404にする）。
const CONNECT_API_ROUTES = new Set([
  "setup-status", "ping", "mailboxes", "inbox", "templates", "send", "auto-reply-rules",
]);

export function connectApiRoute(rest) {
  if (!Array.isArray(rest) || rest.length === 0) return null;
  if (rest.length === 1 && CONNECT_API_ROUTES.has(rest[0])) return { name: rest[0] };
  if (rest.length === 2 && rest[0] === "auto-reply-rules") {
    return { name: "auto-reply-rules", id: rest[1] };
  }
  return null;
}

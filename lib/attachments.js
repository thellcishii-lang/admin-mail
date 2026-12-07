// 送信APIで受け取る添付ファイルの検証とデコード（連動送信 /api/send と
// AI-DX送信 /api/v1/send で共通）。
// 受け取る形: [{ filename, content (base64文字列), contentType }]
// 返す形: [{ filename, content (Buffer), contentType }]
// 不正なものが1件でもあれば例外を投げる。呼び出し側はその場合 400 を返し、
// 添付なしで送信してしまわないこと。
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 7 * 1024 * 1024;
// base64文字列の上限（デコード後7MBに相当）。これを超えるものは
// 検証の前に「大きすぎます」として弾く（巨大な文字列への正規表現は避ける）。
const MAX_BASE64_CHARS = Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4;

// base64かどうかの判定。長い文字列でもスタックを食わないよう1文字ずつ見る。
// '=' は末尾2文字まで。
function isBase64(s) {
  if (s.length % 4 !== 0) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const ok =
      (c >= 48 && c <= 57) || // 0-9
      (c >= 65 && c <= 90) || // A-Z
      (c >= 97 && c <= 122) || // a-z
      c === 43 || // +
      c === 47 || // /
      c === 61; // =
    if (!ok) return false;
    if (c === 61 && i < s.length - 2) return false;
  }
  return true;
}

export function parseAttachments(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new Error("attachments は配列で指定してください");
  }
  if (value.length > MAX_ATTACHMENTS) {
    throw new Error(`添付は${MAX_ATTACHMENTS}件までです`);
  }
  return value.map((entry, i) => {
    const rawName = String(entry?.filename || "");
    // パス部分は落とし、ファイル名だけにする
    const filename = rawName.split(/[\\/]/).pop().trim();
    if (!filename) {
      throw new Error(`添付${i + 1}件目のファイル名がありません`);
    }
    const b64 = String(entry?.content || "").replace(/\s/g, "");
    if (!b64) {
      throw new Error(`添付「${filename}」の中身がありません`);
    }
    if (b64.length > MAX_BASE64_CHARS) {
      throw new Error(`添付「${filename}」が大きすぎます（上限約7MB）`);
    }
    if (!isBase64(b64)) {
      throw new Error(`添付「${filename}」がbase64ではありません`);
    }
    const content = Buffer.from(b64, "base64");
    if (content.length === 0) {
      throw new Error(`添付「${filename}」の中身がありません`);
    }
    if (content.length > MAX_ATTACHMENT_BYTES) {
      throw new Error(`添付「${filename}」が大きすぎます（上限約7MB）`);
    }
    return {
      filename,
      content,
      contentType: String(entry?.contentType || "application/octet-stream"),
    };
  });
}

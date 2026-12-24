import crypto from "crypto";
import { db } from "./db";
import { bearerKey } from "./link";

// AI-DXシステム（AI窓口）のAPIキー。DBには SHA256 digest のみ保存する。
// 平文はAI連携URLの本文の中だけで渡し（lib/connect.js、表示は期限付き）、
// 設定画面には出さない。連動キー（link_key）とは別物で、流用しない。
export function newApiToken() {
  return "hmk_" + crypto.randomBytes(24).toString("base64url");
}

export function tokenDigest(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

const digest = tokenDigest;

export async function issueApiKey(accountId, name, scopes) {
  const token = newApiToken();
  const { rows } = await db().query(
    `INSERT INTO api_keys (account_id, name, token_digest, prefix, scopes)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, created_at`,
    [accountId, name || "APIキー", digest(token), token.slice(0, 12), scopes === "write" ? "read write" : "read"]
  );
  return { token, key: rows[0] };
}

export async function listApiKeys(accountId) {
  const { rows } = await db().query(
    "SELECT id, name, prefix, scopes, status, last_used_at, created_at FROM api_keys WHERE account_id = $1 ORDER BY id DESC",
    [accountId]
  );
  return rows;
}

export async function revokeApiKey(accountId, id) {
  await db().query(
    "UPDATE api_keys SET status = 'revoked' WHERE id = $1 AND account_id = $2",
    [Number(id), accountId]
  );
  // キーを無効化したら、AI連携URL側に残っている平文キーも消す（連携URLも止まる）
  await db().query(
    "UPDATE connect_links SET api_key_plain = NULL WHERE api_key_id = $1 AND account_id = $2",
    [Number(id), accountId]
  ).catch(() => {});
}

export async function apiEnabledFor(accountId) {
  const { rows } = await db().query("SELECT api_enabled FROM accounts WHERE id = $1", [accountId]);
  return Boolean(rows[0]?.api_enabled);
}

// レート制限: 1キーあたり120回/分（プロセス内メモリで十分）
const hits = new Map();
function rateLimited(keyId) {
  const now = Date.now();
  const arr = (hits.get(keyId) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(keyId, arr);
  return arr.length > 120;
}

export function apiError(status, code, message) {
  return Response.json({ error: { code, message } }, { status });
}

// AI連携URLの続きパス（/connect/{token}/inbox 等）からの呼び出しは、
// ディスパッチャ（lib/connect.js）がこのヘッダーにリンクトークンを入れて渡す。
// トークン自体が鍵（32バイト）なので、ヘッダーで直接渡されても同じ扱いでよい。
export const CONNECT_TOKEN_HEADER = "x-ai-connect-token";

// 成功時は { key, account }、失敗時は Response を返す。
export async function authenticate(request, scope) {
  const token = bearerKey(request);
  const connectToken = token ? null : request.headers.get(CONNECT_TOKEN_HEADER);
  if (!token && !connectToken) return apiError(401, "unauthorized", "APIキーが必要です");
  // ヘッダー認証（従来）と、AI連携URL自体を鍵にする認証（ヘッダー不要）の両方を受ける。
  // 連携URLは紐づくキーが無効化されたら止まる（status = 'active' の条件）。
  const { rows } = token
    ? await db().query(
        `SELECT k.*, a.name AS account_name, a.api_enabled
         FROM api_keys k JOIN accounts a ON a.id = k.account_id
         WHERE k.token_digest = $1 AND k.status = 'active'`,
        [digest(token)]
      )
    : await db().query(
        `SELECT k.*, a.name AS account_name, a.api_enabled
         FROM connect_links c
         JOIN api_keys k ON k.id = c.api_key_id
         JOIN accounts a ON a.id = k.account_id
         WHERE c.token_digest = $1 AND k.status = 'active'`,
        [digest(connectToken)]
      );
  const key = rows[0];
  if (!key) {
    return apiError(401, "unauthorized", token
      ? "APIキーが正しくありません"
      : "このAI連携URLは見つかりません。設定画面でAI連携URLを新しく発行して渡してください");
  }
  if (!key.api_enabled) {
    return apiError(403, "api_disabled", "AI-DXシステムがオフになっています（設定画面でオンにしてください）");
  }
  if (scope && !String(key.scopes).split(" ").includes(scope)) {
    return apiError(403, "insufficient_scope",
      scope === "write" ? "このキーには送信権限がありません" : "このキーには読み取り権限がありません");
  }
  if (rateLimited(key.id)) {
    return apiError(429, "rate_limited", "リクエストが多すぎます。少し待ってから再試行してください");
  }
  db().query("UPDATE api_keys SET last_used_at = now() WHERE id = $1", [key.id]).catch(() => {});
  return { key, account: { id: key.account_id, name: key.account_name } };
}

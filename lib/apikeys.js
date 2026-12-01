import crypto from "crypto";
import { db } from "./db";
import { bearerKey } from "./link";

// AI-DXシステム（AI窓口）のAPIキー。見積・請求書システム／代理店管理システムと
// 同じ型: 平文は発行時に一度だけ返し、DBには SHA256 digest のみ保存する。
// 連動キー（link_key）とは別物で、流用しない。
export function newApiToken() {
  return "hmk_" + crypto.randomBytes(24).toString("base64url");
}

function digest(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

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

// 成功時は { key, account }、失敗時は Response を返す。
export async function authenticate(request, scope) {
  const token = bearerKey(request);
  if (!token) return apiError(401, "unauthorized", "APIキーが必要です");
  const { rows } = await db().query(
    `SELECT k.*, a.name AS account_name, a.api_enabled
     FROM api_keys k JOIN accounts a ON a.id = k.account_id
     WHERE k.token_digest = $1 AND k.status = 'active'`,
    [digest(token)]
  );
  const key = rows[0];
  if (!key) return apiError(401, "unauthorized", "APIキーが正しくありません");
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

import crypto from "crypto";
import { db, ensureReady } from "./db";
import { tokenDigest, apiError, CONNECT_TOKEN_HEADER } from "./apikeys";
import {
  CONNECT_LINK_TTL_MS, isConnectLinkToken, connectLinkState,
  connectLinkBody, connectLinkGoneBody, connectApiRoute,
} from "./connect-link";
import { buildSetupStatus } from "./setupStatus";
import { GET as setupStatusGET } from "../app/api/v1/setup-status/route";
import { GET as pingGET } from "../app/api/v1/ping/route";
import { GET as mailboxesGET } from "../app/api/v1/mailboxes/route";
import { GET as inboxGET } from "../app/api/v1/inbox/route";
import { GET as templatesGET } from "../app/api/v1/templates/route";
import { POST as sendPOST } from "../app/api/v1/send/route";
import { GET as autoReplyRulesGET, POST as autoReplyRulesPOST } from "../app/api/v1/auto-reply-rules/route";
import { PATCH as autoReplyRulePATCH, DELETE as autoReplyRuleDELETE } from "../app/api/v1/auto-reply-rules/[id]/route";

// AI連携URLの発行・本文表示・続きパスの振り分け。判定と本文の文面は
// lib/connect-link.js（builderと同じ形）。設定画面にはURLだけを出し、
// キー平文は連携URLを開いた先の本文の中だけで渡す。

export function appBaseUrl() {
  return process.env.APP_BASE_URL || "https://admin-mail-green.vercel.app";
}

// キー発行と一緒に連携URLを作る。返すのはリンクトークンだけ。
export async function createConnectLink(accountId, apiKeyId, apiKeyPlain) {
  const linkToken = crypto.randomBytes(32).toString("hex");
  await db().query(
    `INSERT INTO connect_links (account_id, api_key_id, token_digest, api_key_plain, expires_at)
     VALUES ($1,$2,$3,$4, now() + ($5 || ' milliseconds')::interval)`,
    [accountId, apiKeyId, tokenDigest(linkToken), apiKeyPlain, String(CONNECT_LINK_TTL_MS)]
  );
  return linkToken;
}

function textResponse(body, status) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

// GET /connect/{token}（/api/v1/connect/{token} でも同じ）
// 開いた先に接続一式と現状（setup-status相当）がプレーンテキストで入っている。
// 本文表示は発行24時間・最初に開いて30分以内だけ。過ぎたら平文キーを消す。
export async function handleConnectBody(request, token) {
  await ensureReady();
  if (!isConnectLinkToken(token)) {
    return textResponse(connectLinkGoneBody("not_found"), 410);
  }
  const client = await db().connect();
  let row;
  let state;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT c.*, k.status AS key_status, k.scopes, a.name AS account_name, a.api_enabled
       FROM connect_links c
       JOIN api_keys k ON k.id = c.api_key_id
       JOIN accounts a ON a.id = c.account_id
       WHERE c.token_digest = $1 FOR UPDATE OF c`,
      [tokenDigest(token)]
    );
    row = rows[0] || null;
    state = connectLinkState(row && {
      apiKey: row.api_key_plain,
      expiresAt: row.expires_at,
      usedAt: row.used_at,
      keyStatus: row.key_status,
    }, Date.now());
    if (state !== "ok") {
      // 猶予・期限を過ぎたら（無効化されたら）平文キーを消して残さない
      if (row?.api_key_plain) {
        await client.query("UPDATE connect_links SET api_key_plain = NULL WHERE id = $1", [row.id]);
      }
    } else if (!row.used_at) {
      await client.query("UPDATE connect_links SET used_at = now() WHERE id = $1", [row.id]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(e);
    return textResponse("AI連携URLを開けませんでした。時間をおいてもう一度開くか、設定画面でAI連携URLを新しく発行してください。\n", 500);
  } finally {
    client.release();
  }
  if (state !== "ok") return textResponse(connectLinkGoneBody(state), 410);

  const origin = new URL(request.url).origin;
  const connectUrl = origin + "/connect/" + token;
  // 本文の冒頭に setup-status の内容（接続確認・アカウント・アドレス一覧・現状）を
  // そのまま含める。AI窓口がオフなら現状は載せず、オンにする案内を冒頭に置く。
  let status = null;
  if (row.api_enabled) {
    try {
      status = await buildSetupStatus(
        { id: row.account_id, name: row.account_name },
        { scopes: row.scopes }
      );
    } catch (e) {
      console.error(e);
    }
  }
  return textResponse(connectLinkBody({
    apiKey: row.api_key_plain,
    connectUrl,
    baseUrl: origin,
    status,
    apiEnabled: Boolean(row.api_enabled),
  }), 200);
}

// AI連携URLの続きにパスを付けたAPI呼び出し（/connect/{token}/inbox 等）。
// 既存の /api/v1/... ハンドラへそのまま回し、認証はリンクトークンで行う
// （ヘッダー不要。authenticate が CONNECT_TOKEN_HEADER を読む）。
// 本文表示の期限（24時間・30分）が過ぎても、キーが無効化されるまで使える。
const HANDLERS = {
  "setup-status": { GET: setupStatusGET },
  ping: { GET: pingGET },
  mailboxes: { GET: mailboxesGET },
  inbox: { GET: inboxGET },
  templates: { GET: templatesGET },
  send: { POST: sendPOST },
  "auto-reply-rules": { GET: autoReplyRulesGET, POST: autoReplyRulesPOST },
};
const HANDLERS_WITH_ID = {
  "auto-reply-rules": { PATCH: autoReplyRulePATCH, DELETE: autoReplyRuleDELETE },
};

export async function dispatchConnectApi(request, token, rest) {
  await ensureReady();
  if (!isConnectLinkToken(token)) {
    return apiError(401, "unauthorized", "このAI連携URLは見つかりません。設定画面でAI連携URLを新しく発行して渡してください");
  }
  const route = connectApiRoute(rest);
  const handler = route
    ? (route.id !== undefined ? HANDLERS_WITH_ID[route.name]?.[request.method]
                              : HANDLERS[route.name]?.[request.method])
    : null;
  if (!handler) return apiError(404, "not_found", "そのパスはありません。取扱説明を確認してください");

  const headers = new Headers(request.headers);
  headers.set(CONNECT_TOKEN_HEADER, token);
  headers.delete("authorization");
  const init = { method: request.method, headers };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.text();
  }
  const inner = new Request(request.url, init);
  const response = route.id !== undefined
    ? await handler(inner, { params: Promise.resolve({ id: route.id }) })
    : await handler(inner);
  const out = new Response(response.body, response);
  out.headers.set("Cache-Control", "no-store");
  out.headers.set("X-Robots-Tag", "noindex");
  return out;
}

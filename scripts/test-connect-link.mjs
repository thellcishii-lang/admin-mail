// AI連携URL（期限付きリンク）のテスト。実行: node scripts/test-connect-link.mjs
// 2026-12-24: じぶんでサイト作成（builder）と同じ形に揃えた。AI連携URLを発行すると
// URLが出て、そのURLをAIに渡すと開いた先に接続一式と現状が全部入っている。
// キーそのものはURLに入れず、最初に開いてから30分の猶予内は再表示できる
// （AIの事前取得で消費されないため）。続きパスはヘッダー不要で叩ける。
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONNECT_LINK_TTL_MS, CONNECT_LINK_GRACE_MS, isConnectLinkToken,
  connectLinkState, connectLinkBody, connectLinkGoneBody, connectApiRoute,
} from "../lib/connect-link.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

// リンクトークンは32バイトhexだけ受ける
assert.equal(isConnectLinkToken("a".repeat(64)), true);
assert.equal(isConnectLinkToken("a".repeat(63)), false);
assert.equal(isConnectLinkToken("hmk_" + "a".repeat(32)), false);
assert.equal(isConnectLinkToken(null), false);

// 開ける判定: 未使用・期限内、開いてから30分の猶予内は ok
{
  const now = 1_000_000_000;
  const base = { apiKey: "hmk_test", keyStatus: "active", usedAt: null, expiresAt: now + CONNECT_LINK_TTL_MS };
  assert.equal(connectLinkState(base, now), "ok");
  // 事前取得で一度開かれても、猶予内なら本番の読み取りが通る
  assert.equal(connectLinkState({ ...base, usedAt: now }, now), "ok");
  assert.equal(connectLinkState({ ...base, usedAt: now }, now + CONNECT_LINK_GRACE_MS), "ok");
  assert.equal(connectLinkState({ ...base, usedAt: now }, now + CONNECT_LINK_GRACE_MS + 1), "used");
  assert.equal(connectLinkState(base, now + CONNECT_LINK_TTL_MS + 1), "expired");
  assert.equal(connectLinkState(null, now), "not_found");
  assert.equal(connectLinkState({ ...base, apiKey: null }, now), "not_found");
  // キーが無効化されたら連携URLも止まる
  assert.equal(connectLinkState({ ...base, keyStatus: "revoked" }, now), "revoked");
  // DBの行（Date）でも判定できる
  assert.equal(connectLinkState({ ...base, expiresAt: new Date(now - 1) }, now), "expired");
  assert.equal(connectLinkState({ ...base, usedAt: new Date(now) }, now + 60_000), "ok");
}

// 開いた先の本文: 冒頭に「接続できています」と現状、続いて接続一式
{
  const token = "a".repeat(64);
  const status = {
    ok: true, connected: true, canSend: true,
    account: { id: 1, name: "テスト株式会社" },
    mailboxes: [
      { id: 1, address: "info@example.co.jp", display_name: "受付" },
      { id: 2, address: "sales@example.co.jp", display_name: "" },
    ],
    remaining: ["sales@example.co.jp の受信サーバー（IMAP）が未設定です"],
    next: "GET /mailboxes でアドレスを確認してください。",
  };
  const body = connectLinkBody({
    apiKey: "hmk_abc123",
    connectUrl: "https://admin-mail-green.vercel.app/connect/" + token,
    baseUrl: "https://admin-mail-green.vercel.app",
    status,
    apiEnabled: true,
  });
  assert.ok(body.startsWith("接続できています。HTMLメール AI窓口につながりました。"));
  assert.ok(body.includes("アカウント: テスト株式会社"));
  assert.ok(body.includes("権限: 読み取り＋送信"));
  assert.ok(body.includes("アドレス一覧（2件）:"));
  assert.ok(body.includes("- info@example.co.jp（受付） id: 1"));
  assert.ok(body.includes("残っていること:"));
  assert.ok(body.includes("次の一手: GET /mailboxes"));
  // AI連携URL自体がAPIベースURL（ヘッダーを付けられないAI向け）
  assert.ok(body.includes("APIベースURL: https://admin-mail-green.vercel.app/connect/" + token));
  assert.ok(body.includes("認証ヘッダーは不要です"));
  assert.ok(body.includes("GET https://admin-mail-green.vercel.app/connect/" + token + "/setup-status"));
  assert.ok(body.includes("Authorization: Bearer hmk_abc123"));
  assert.ok(body.includes("https://admin-mail-green.vercel.app/ai-manual"));
  assert.ok(body.includes("30分以内なら何度でも開けます"));
  assert.ok(body.includes("ベースURLでの接続はキーが無効化されるまで使えます"));

  // アドレスが無い場合も冒頭で分かる
  const empty = connectLinkBody({
    apiKey: "hmk_abc123",
    connectUrl: "https://admin-mail-green.vercel.app/connect/" + token,
    baseUrl: "https://admin-mail-green.vercel.app",
    status: { connected: true, canSend: false, account: { name: "テスト" }, mailboxes: [], remaining: [], next: "" },
    apiEnabled: true,
  });
  assert.ok(empty.startsWith("接続できています。"));
  assert.ok(empty.includes("まだアドレスが登録されていません"));
  assert.ok(empty.includes("権限: 読み取りのみ"));

  // AI窓口がオフなら「接続できています」とは言わず、オンにする案内を出す
  const off = connectLinkBody({
    apiKey: "hmk_abc123",
    connectUrl: "https://admin-mail-green.vercel.app/connect/" + token,
    baseUrl: "https://admin-mail-green.vercel.app",
    status: null,
    apiEnabled: false,
  });
  assert.ok(!off.includes("接続できています"));
  assert.ok(off.includes("AI窓口がオフになっています"));
  assert.ok(off.includes("APIベースURL: https://admin-mail-green.vercel.app/connect/" + token));
}

// 開けなかったときは再発行の案内が出る
for (const state of ["used", "expired", "revoked", "not_found"]) {
  assert.ok(connectLinkGoneBody(state).includes("新しく発行"), state);
}
assert.ok(connectLinkGoneBody("revoked").includes("無効化"));

// 続きパスは既存APIへ当たる。知らないパス・続き無しは null
assert.deepEqual(connectApiRoute(["setup-status"]), { name: "setup-status" });
assert.deepEqual(connectApiRoute(["inbox"]), { name: "inbox" });
assert.deepEqual(connectApiRoute(["send"]), { name: "send" });
assert.deepEqual(connectApiRoute(["auto-reply-rules"]), { name: "auto-reply-rules" });
assert.deepEqual(connectApiRoute(["auto-reply-rules", "3"]), { name: "auto-reply-rules", id: "3" });
assert.equal(connectApiRoute([]), null);
assert.equal(connectApiRoute(["inbox", "123"]), null);
assert.equal(connectApiRoute(["nope"]), null);

// サーバー側: プレーンテキストで返し、猶予を過ぎたら平文キーを消す
{
  const connect = read("lib/connect.js");
  assert.ok(connect.includes('"Content-Type": "text/plain; charset=utf-8"'));
  assert.ok(connect.includes('"Cache-Control": "no-store"'));
  assert.ok(connect.includes("UPDATE connect_links SET api_key_plain = NULL"));
  assert.ok(connect.includes("buildSetupStatus("));
  assert.ok(fs.existsSync(path.join(root, "app/connect/[token]/route.js")));
  assert.ok(fs.existsSync(path.join(root, "app/connect/[token]/[...rest]/route.js")));
  assert.ok(fs.existsSync(path.join(root, "app/api/v1/setup-status/route.js")));
  // 認証: 連携URL経由（ヘッダー不要）と従来のBearerの両方。無効化で止まる
  const apikeys = read("lib/apikeys.js");
  assert.ok(apikeys.includes("CONNECT_TOKEN_HEADER"));
  assert.ok(apikeys.includes("FROM connect_links c"));
  assert.ok(apikeys.includes("bearerKey(request)"));
  assert.ok(apikeys.includes("k.status = 'active'"));
  // テーブルは初回アクセス時に自動作成（既存DBにも足される）
  assert.ok(read("lib/db.js").includes("CREATE TABLE IF NOT EXISTS connect_links"));
}

// 設定画面: 発行するとAI連携URLだけが出る（キー平文・接続一式の表示は無い）
{
  const settings = read("app/(main)/settings/page.js");
  const issue = read("components/IssueConnectUrl.js");
  const actions = read("lib/actions.js");
  assert.ok(issue.includes("AI連携URLを発行"));
  assert.ok(issue.includes("AI連携URLをコピー"));
  assert.ok(!settings.includes("接続一式をコピー"));
  assert.ok(!settings.includes("issued_key"));
  assert.ok(!settings.includes("APIキーを発行する"));
  assert.ok(!actions.includes("issued_key"));
  // 欄は小さい1行表示（大きいtextareaを残さない）
  assert.ok(issue.includes("<input ref={urlRef} readOnly"));
  assert.ok(!issue.includes("<textarea"));
  // キーそのものをURLに入れない
  assert.ok(actions.includes("/connect/${linkToken}"));
  assert.ok(!actions.includes("/connect/${token}"));
}

// ai-manual にAI連携URLの案内がある
{
  const manual = read("app/ai-manual/page.js");
  assert.ok(manual.includes("渡されるのはそのURLだけで"));
  assert.ok(manual.includes("認証ヘッダーは不要です"));
  assert.ok(manual.includes("{AI連携URL}"));
  assert.ok(manual.includes("/setup-status"));
  assert.ok(manual.includes("冒頭に「接続できています」とアカウント・アドレス一覧・現状"));
  assert.ok(!manual.includes("一度だけ開ける"));
}

console.log("test-connect-link: ok");

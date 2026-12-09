import { ensureReady } from "@/lib/db";
import { runAutoRepliesForAll } from "@/lib/autoReply";

// 自動返信の定期判定用エンドポイント。
// 受信は開いたときに取りに行く方式で、アプリ内に定期実行が無いため、
// 外部cron（Vercel Cron等）からここを叩くと、受信トレイを開かなくても判定できる。
// CRON_SECRET が未設定の間は誰でも叩けてしまうので、未設定なら実行しない。
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json(
      { error: { code: "cron_not_configured", message: "CRON_SECRETが未設定です" } },
      { status: 503 }
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json(
      { error: { code: "unauthorized", message: "認証が必要です" } },
      { status: 401 }
    );
  }
  await ensureReady();
  const result = await runAutoRepliesForAll();
  return Response.json({ ok: true, ...result });
}

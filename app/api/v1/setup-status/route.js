import { ensureReady } from "@/lib/db";
import { authenticate } from "@/lib/apikeys";
import { buildSetupStatus } from "@/lib/setupStatus";

export const dynamic = "force-dynamic";

// AI-DXシステム: 接続確認と現状（アカウント・権限・アドレス一覧・残っていること）。
// AI連携URLでは {AI連携URL}/setup-status、ヘッダー認証では GET /api/v1/setup-status。
// 連携URL本文の冒頭にも同じ内容が載る。
export async function GET(request) {
  await ensureReady();
  const auth = await authenticate(request, null);
  if (auth instanceof Response) return auth;
  return Response.json(await buildSetupStatus(auth.account, auth.key));
}

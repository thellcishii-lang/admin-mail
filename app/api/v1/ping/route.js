import { ensureReady } from "@/lib/db";
import { authenticate } from "@/lib/apikeys";

// AI-DXシステム: 接続確認。キーと窓口の状態が正しければアカウント情報を返す。
export async function GET(request) {
  await ensureReady();
  const auth = await authenticate(request, null);
  if (auth instanceof Response) return auth;
  return Response.json({ ok: true, account: auth.account, scopes: auth.key.scopes });
}

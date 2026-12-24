import { dispatchConnectApi } from "@/lib/connect";

export const dynamic = "force-dynamic";

// AI連携URL自体をAPIベースURLにする形。続きに既存APIのパスを付けて叩く
// （例: /connect/{token}/setup-status、/connect/{token}/inbox）。
// 認証ヘッダーは不要で、キーが無効化されるまで使える。
async function handle(request, { params }) {
  const { token, rest } = await params;
  return dispatchConnectApi(request, token, rest);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;

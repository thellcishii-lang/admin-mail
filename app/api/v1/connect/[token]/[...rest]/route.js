import { dispatchConnectApi } from "@/lib/connect";

export const dynamic = "force-dynamic";

// AI連携URLの別形の続きパス（/connect/{token}/... と同じ）。認証ヘッダーは不要。
async function handle(request, { params }) {
  const { token, rest } = await params;
  return dispatchConnectApi(request, token, rest);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;

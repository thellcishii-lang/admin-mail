import { handleConnectBody } from "@/lib/connect";

export const dynamic = "force-dynamic";

// AI連携URLの別形（/connect/{token} と同じ本文）。builderと同じく両方受ける。
export async function GET(request, { params }) {
  const { token } = await params;
  return handleConnectBody(request, token);
}

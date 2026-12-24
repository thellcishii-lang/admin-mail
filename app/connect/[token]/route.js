import { handleConnectBody } from "@/lib/connect";

export const dynamic = "force-dynamic";

// AI連携URL（公開・認証なし、期限付きリンク）。
// AIに渡したURLを開くと、接続一式と現状がプレーンテキストで入っている。
// 本文表示は発行24時間・最初に開いて30分以内だけ（lib/connect.js）。
export async function GET(request, { params }) {
  const { token } = await params;
  return handleConnectBody(request, token);
}

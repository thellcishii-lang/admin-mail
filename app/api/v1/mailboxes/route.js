import { ensureReady } from "@/lib/db";
import { authenticate } from "@/lib/apikeys";
import { listMailboxes } from "@/lib/mailboxes";

// AI-DXシステム: このアカウントのアドレス一覧（接続設定などの秘密は返さない）。
export async function GET(request) {
  await ensureReady();
  const auth = await authenticate(request, "read");
  if (auth instanceof Response) return auth;
  const boxes = await listMailboxes(auth.account.id);
  return Response.json({
    mailboxes: boxes.map((b) => ({ id: b.id, address: b.address, display_name: b.display_name })),
  });
}

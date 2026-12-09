import { ensureReady } from "@/lib/db";
import { authenticate, apiError } from "@/lib/apikeys";
import { listMailboxes } from "@/lib/mailboxes";
import { getMessageMetadata, NotConfiguredError } from "@/lib/mailbox";
import { maskMessageMetadata } from "@/lib/masking";

// AI-DXシステム: メール1件のメタデータだけ返す。本文は返さず、既読にもしない。
// クエリ: mailbox_address（省略時は先頭のアドレス）, folder（既定 inbox）
export async function GET(request, { params }) {
  await ensureReady();
  const auth = await authenticate(request, "read");
  if (auth instanceof Response) return auth;
  const { uid } = await params;
  const url = new URL(request.url);
  const boxes = await listMailboxes(auth.account.id);
  const address = url.searchParams.get("mailbox_address");
  const mailbox = address
    ? boxes.find((b) => b.address.toLowerCase() === address.toLowerCase())
    : boxes[0];
  if (!mailbox) return apiError(404, "mailbox_not_found", "対象のアドレスが見つかりません");
  try {
    const message = await getMessageMetadata(uid, url.searchParams.get("folder") || "inbox", mailbox);
    if (!message) return apiError(404, "message_not_found", "メールが見つかりません");
    const own = boxes.map((b) => b.address);
    return Response.json({ mailbox: mailbox.address, message: maskMessageMetadata(message, own) });
  } catch (e) {
    if (e instanceof NotConfiguredError) {
      return apiError(400, "imap_not_configured", "受信サーバー（IMAP）が未設定です");
    }
    return apiError(502, "imap_error", `受信サーバーに接続できませんでした: ${e.message}`);
  }
}

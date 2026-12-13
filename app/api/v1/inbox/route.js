import { after } from "next/server";
import { ensureReady } from "@/lib/db";
import { authenticate, apiError } from "@/lib/apikeys";
import { listMailboxes } from "@/lib/mailboxes";
import { countInbox, NotConfiguredError } from "@/lib/mailbox";
import { runAutoReplies } from "@/lib/autoReply";

// AI-DXシステム: 受信は件数しか見せない。
// 件名・差出人・日時・uidの一覧も、本文・抜粋も返さない。
// 内容確認は画面で人が行い、必要なことは人がAIに伝える。
// クエリ: mailbox_address（省略時は先頭のアドレス）, folder（inbox/spam/trash/flagged）
export async function GET(request) {
  await ensureReady();
  const auth = await authenticate(request, "read");
  if (auth instanceof Response) return auth;
  const url = new URL(request.url);
  const boxes = await listMailboxes(auth.account.id);
  const address = url.searchParams.get("mailbox_address");
  const mailbox = address
    ? boxes.find((b) => b.address.toLowerCase() === address.toLowerCase())
    : boxes[0];
  if (!mailbox) return apiError(404, "mailbox_not_found", "対象のアドレスが見つかりません");
  const folder = url.searchParams.get("folder") || "inbox";
  try {
    const { count, unread_count } = await countInbox({ folder, mailbox });
    // 自動返信の判定も受信確認のタイミングで（応答の後に実行）
    if (folder === "inbox") {
      after(async () => {
        await runAutoReplies({ accountId: auth.account.id, mailboxes: boxes });
      });
    }
    return Response.json({ mailbox: mailbox.address, folder, count, unread_count });
  } catch (e) {
    if (e instanceof NotConfiguredError) {
      return apiError(400, "imap_not_configured", "受信サーバー（IMAP）が未設定です");
    }
    return apiError(502, "imap_error", `受信サーバーに接続できませんでした: ${e.message}`);
  }
}

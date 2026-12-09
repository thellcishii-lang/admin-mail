import { after } from "next/server";
import { ensureReady } from "@/lib/db";
import { authenticate, apiError } from "@/lib/apikeys";
import { listMailboxes } from "@/lib/mailboxes";
import { listInbox, NotConfiguredError } from "@/lib/mailbox";
import { runAutoReplies } from "@/lib/autoReply";
import { maskInboxMessage } from "@/lib/masking";

// AI-DXシステム: 受信一覧。件数・件名・差出人名・日時・uidだけ返す。
// 本文・抜粋は返さない。本文確認は画面で人が行う。
// クエリ: mailbox_address（省略時は先頭のアドレス）, folder（inbox/spam/trash/flagged）, limit（最大100、既定30）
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
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 30)));
  const folder = url.searchParams.get("folder") || "inbox";
  try {
    const messages = await listInbox({ limit, folder, mailbox });
    // 自動返信の判定も受信確認のタイミングで（応答の後に実行）
    if (folder === "inbox") {
      after(async () => {
        await runAutoReplies({ accountId: auth.account.id, mailboxes: boxes });
      });
    }
    // AIには差出人の名前だけ見せる（アドレスは伏せる）。本文・抜粋は含めない。
    const own = boxes.map((b) => b.address);
    const masked = messages.map((m) => maskInboxMessage(m, own));
    return Response.json({ mailbox: mailbox.address, folder, count: masked.length, messages: masked });
  } catch (e) {
    if (e instanceof NotConfiguredError) {
      return apiError(400, "imap_not_configured", "受信サーバー（IMAP）が未設定です");
    }
    return apiError(502, "imap_error", `受信サーバーに接続できませんでした: ${e.message}`);
  }
}

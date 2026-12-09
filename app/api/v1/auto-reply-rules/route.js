import { ensureReady } from "@/lib/db";
import { authenticate, apiError } from "@/lib/apikeys";
import { listAutoReplyRules, saveAutoReplyRule, publicRule } from "@/lib/autoReply";

// AI-DXシステム: 自動返信ルールの一覧（読み取り）と作成（送信権限）。
// ルール: mailbox_address（または mailbox_id）、condition_field（from / subject）、
// match_type（exact = 完全一致〈既定〉/ contains = 含む）、match_value（空なら全メール）、
// reply_subject（空なら Re: 元の件名）、reply_body（必須）、template_id（任意）、enabled。
export async function GET(request) {
  await ensureReady();
  const auth = await authenticate(request, "read");
  if (auth instanceof Response) return auth;
  const rules = await listAutoReplyRules(auth.account.id);
  return Response.json({ auto_reply_rules: rules.map(publicRule) });
}

export async function POST(request) {
  await ensureReady();
  const auth = await authenticate(request, "write");
  if (auth instanceof Response) return auth;
  let payload;
  try { payload = await request.json(); } catch {
    return apiError(400, "bad_request", "リクエストが不正です");
  }
  const result = await saveAutoReplyRule(auth.account.id, payload);
  if (result.error) return apiError(400, "bad_request", result.error);
  return Response.json({ ok: true, auto_reply_rule: publicRule(result.rule) }, { status: 201 });
}

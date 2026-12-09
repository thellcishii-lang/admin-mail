import { ensureReady } from "@/lib/db";
import { authenticate, apiError } from "@/lib/apikeys";
import {
  listAutoReplyRules, saveAutoReplyRule, deleteAutoReplyRule,
  setAutoReplyRuleEnabled, publicRule,
} from "@/lib/autoReply";

// AI-DXシステム: 自動返信ルールの変更・オン/オフ・削除（送信権限）。
// PATCH は部分更新可（enabled だけ渡せばオン/オフ切り替え）。
export async function PATCH(request, { params }) {
  await ensureReady();
  const auth = await authenticate(request, "write");
  if (auth instanceof Response) return auth;
  const { id } = await params;
  let payload;
  try { payload = await request.json(); } catch {
    return apiError(400, "bad_request", "リクエストが不正です");
  }
  const rules = await listAutoReplyRules(auth.account.id);
  const current = rules.find((r) => r.id === Number(id));
  if (!current) return apiError(404, "not_found", "ルールが見つかりません");

  const keys = ["mailbox_id", "mailbox_address", "name", "condition_field", "match_type",
    "match_value", "reply_subject", "reply_body", "template_id", "enabled"];
  const onlyEnabled = Object.keys(payload).every((k) => k === "enabled");
  if (onlyEnabled && "enabled" in payload) {
    await setAutoReplyRuleEnabled(auth.account.id, id, payload.enabled);
  } else {
    const merged = { ...current }; // 内部の生値でマージ（publicRuleは伏せ字入り）
    for (const k of keys) if (k in payload) merged[k] = payload[k];
    const result = await saveAutoReplyRule(auth.account.id, merged, Number(id));
    if (result.error) return apiError(400, "bad_request", result.error);
  }
  const updated = (await listAutoReplyRules(auth.account.id)).find((r) => r.id === Number(id));
  return Response.json({ ok: true, auto_reply_rule: publicRule(updated) });
}

export async function DELETE(request, { params }) {
  await ensureReady();
  const auth = await authenticate(request, "write");
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const deleted = await deleteAutoReplyRule(auth.account.id, id);
  if (!deleted) return apiError(404, "not_found", "ルールが見つかりません");
  return Response.json({ ok: true });
}

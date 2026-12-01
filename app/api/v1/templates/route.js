import { db, ensureReady } from "@/lib/db";
import { authenticate } from "@/lib/apikeys";

// AI-DXシステム: 送信に使える様式（テンプレート）の一覧。
export async function GET(request) {
  await ensureReady();
  const auth = await authenticate(request, "read");
  if (auth instanceof Response) return auth;
  const { rows } = await db().query(
    "SELECT id, name, brand_name, tagline, from_address, from_name FROM mail_templates WHERE account_id = $1 ORDER BY position, id",
    [auth.account.id]
  );
  return Response.json({ templates: rows });
}

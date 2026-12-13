import { db, ensureReady } from "@/lib/db";
import ComposeForm from "@/components/ComposeForm";
import { requireUser } from "@/lib/auth";
import { listImages } from "@/lib/images";

export const dynamic = "force-dynamic";

export default async function ComposePage({ searchParams }) {
  await ensureReady();
  const user = await requireUser();
  const sp = await searchParams;
  const { rows } = await db().query("SELECT id, name, header_color FROM mail_templates WHERE account_id = $1 ORDER BY position, id", [user.accountId]);
  const images = await listImages(user.accountId);
  return (
    <div>
      <h1 className="text-lg font-bold">新規作成（個別送信）</h1>
      <p className="mt-1 text-sm text-slate-500">新しいメールを作って送れます。様式を選ぶと、その製品の見た目で送られます。</p>
      <ComposeForm templates={rows} error={sp?.error || null} initialImages={images}
        defaults={{ to: sp?.to || "", subject: sp?.subject || "", body: sp?.body || "", reply: sp?.reply || "" }} />
    </div>
  );
}

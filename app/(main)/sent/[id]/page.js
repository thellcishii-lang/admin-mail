import Link from "next/link";
import { db, ensureReady } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { resolveBodyImages } from "@/lib/images";

export const dynamic = "force-dynamic";

// 送信済みの詳細。送った内容（宛先・件名・本文）をそのまま見せる。
// 本文は sent_emails.body に送信時に保存されている（画像は [画像:ID] マーカー）。
export default async function SentDetailPage({ params }) {
  await ensureReady();
  const user = await requireUser();
  const { id } = await params;
  const scope = user.kind === "mailbox" ? "s.mailbox_id = $2" : "s.account_id = $2";
  const scopeId = user.kind === "mailbox" ? user.mailboxId : user.accountId;
  const { rows } = await db().query(
    `SELECT s.*, t.name AS template_name, t.from_name AS template_from_name, t.from_address AS template_from_address
     FROM sent_emails s LEFT JOIN mail_templates t ON t.id = s.template_id
     WHERE s.id = $1 AND ${scope}`,
    [Number(id), scopeId]
  );
  const mail = rows[0];
  if (!mail) {
    return (
      <div className="rounded-xl bg-white p-6 shadow">
        <Link href="/sent" className="text-sm text-sky-600 hover:underline">← 送信済みへ</Link>
        <p className="mt-4 text-sm text-slate-500">送信済みメールが見つかりません。</p>
      </div>
    );
  }
  const imageUrls = await resolveBodyImages(user.accountId, mail.body);
  const parts = String(mail.body || "").split(/(\[画像:\d+(?::\d+)?(?::(?:left|center|right))?\])/g);
  return (
    <div className="rounded-xl bg-white p-6 shadow">
      <Link href="/sent" className="text-sm text-sky-600 hover:underline">← 送信済みへ</Link>
      <h1 className="mt-3 text-lg font-bold">{mail.subject || "（件名なし）"}</h1>
      <p className="mt-1 text-sm text-slate-500">宛先: {mail.to_address}</p>
      {(mail.template_from_name || mail.template_from_address) && (
        <p className="text-sm text-slate-500">
          差出人: {[mail.template_from_name, mail.template_from_address].filter(Boolean).join(" ")}
        </p>
      )}
      <p className="text-sm text-slate-500">
        日時: {new Date(mail.created_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}
      </p>
      {mail.template_name && (
        <p className="text-sm text-slate-500">様式: {mail.template_name}{mail.batch_id ? "（一斉送信）" : ""}</p>
      )}
      {mail.attachment_names && <p className="mt-1 text-sm text-slate-500">添付: {mail.attachment_names}</p>}
      <div className="mt-4 border-t border-slate-100 pt-4 text-sm leading-relaxed">
        {mail.body ? (
          parts.map((part, i) => {
            const m = part.match(/^\[画像:(\d+)(?::(\d+))?(?::(left|center|right))?\]$/);
            if (m && imageUrls[m[1]]) {
              const align = m[3] === "center" ? "mx-auto" : m[3] === "right" ? "ml-auto" : "";
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={imageUrls[m[1]]}
                  alt=""
                  className={`my-3 block max-w-full rounded ${align}`}
                  style={{ width: `${Number(m[2]) || 100}%` }}
                />
              );
            }
            if (m) return null;
            return (
              <span key={i} className="whitespace-pre-wrap break-words">{part}</span>
            );
          })
        ) : (
          <p className="text-slate-500">本文は保存されていません。</p>
        )}
      </div>
    </div>
  );
}

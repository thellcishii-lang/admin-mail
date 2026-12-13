import Link from "next/link";
import { requireUser, operatorAccessStateForUser } from "@/lib/auth";
import { logoutAction } from "@/lib/actions";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function MainLayout({ children }) {
  const user = await requireUser();
  const { rows } = await db().query("SELECT name FROM accounts WHERE id = $1", [user.accountId]);
  const accountName = rows[0]?.name || "";
  // 運営者アカウントのアドレスログインでもリンクは出す（開いた先で理由を表示する）
  const operatorState = await operatorAccessStateForUser(user);
  const link = "block rounded px-3 py-2 text-sm hover:bg-slate-700";
  return (
    <div className="flex min-h-screen">
      <aside className="w-52 shrink-0 bg-slate-800 text-slate-100">
        <div className="px-4 py-5">
          <p className="font-bold">HTMLメール</p>
          <p className="mt-1 break-all text-xs text-slate-400">{accountName}</p>
          <p className="break-all text-xs text-slate-400">{user.email}</p>
          <p className="text-xs text-slate-500">{user.kind === "admin" ? "管理者ログイン" : "アドレスログイン"}</p>
        </div>
        <div className="px-2 pb-3">
          <Link href="/compose" className="block rounded-lg bg-orange-500 px-3 py-2.5 text-center text-sm font-bold text-white hover:bg-orange-600">＋ 新規作成</Link>
        </div>
        <nav className="space-y-1 px-2">
          <Link href="/" className={link}>受信トレイ</Link>
          <Link href="/?folder=spam" className={link}>迷惑メール</Link>
          <Link href="/?folder=trash" className={link}>削除済み</Link>
          <Link href="/?folder=flagged" className={link}>旗付き</Link>
          <Link href="/compose" className={link}>新規作成（個別送信）</Link>
          <Link href="/broadcast" className={link}>一斉送信</Link>
          <Link href="/sent" className={link}>送信済み</Link>
          <Link href="/templates" className={link}>様式（テンプレート）</Link>
          {user.kind === "admin" && <Link href="/settings#auto-reply" className={link}>自動返信</Link>}
          {user.kind === "admin" && <Link href="/settings" className={link}>アドレス設定</Link>}
          {operatorState !== "denied" && <Link href="/operator" className={link}>運営コンソール</Link>}
          <Link href="/password" className={link}>パスワード変更</Link>
        </nav>
        <form action={logoutAction} className="px-2 pt-4">
          <button className="block w-full rounded px-3 py-2 text-left text-sm text-slate-300 hover:bg-slate-700">ログアウト</button>
        </form>
      </aside>
      <main className="min-w-0 flex-1 px-6 py-6">{children}</main>
    </div>
  );
}

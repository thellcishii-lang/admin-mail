import { requireUser, operatorAccessStateForUser } from "@/lib/auth";
import { listOperatorAccounts, summarizeAccounts } from "@/lib/operatorConsole";
import { MAILBOXES_PER_UNIT } from "@/lib/mailboxes";
import { OPERATOR_NOTIFY_RECIPIENTS } from "@/lib/operatorNotify";
import { logoutAction, sendTestNotificationAction, toggleAccountInternalAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" });
}

function StatCard({ label, value, note }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
      {note && <p className="mt-1 text-xs text-slate-400">{note}</p>}
    </div>
  );
}

export default async function OperatorPage({ searchParams }) {
  const user = await requireUser();
  // 運営者アカウントの管理者のみ。顧客アカウントの管理者・アドレスログインは不可。
  // 黙って受信トレイへ戻すと理由が分からないため、理由を表示する。
  const operatorState = await operatorAccessStateForUser(user);
  if (operatorState !== "ok") {
    return (
      <div className="max-w-xl rounded-xl bg-white p-5 shadow">
        <h1 className="text-lg font-bold">運営コンソール</h1>
        {operatorState === "mailbox" ? (
          <p className="mt-2 text-sm text-slate-600">
            今は<strong>アドレスログイン</strong>（{user.email}）で入っています。
            運営コンソールは<strong>運営者管理者でログイン</strong>してください。
            一度ログアウトして、管理者メールとパスワードで入り直すと開けます。
          </p>
        ) : (
          <p className="mt-2 text-sm text-slate-600">
            このアカウントでは運営コンソールを開けません。運営者管理者でログインしてください。
          </p>
        )}
        <form action={logoutAction} className="mt-4">
          <button className="rounded bg-slate-800 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
            ログアウトして入り直す
          </button>
        </form>
      </div>
    );
  }
  const sp = await searchParams;
  const accounts = await listOperatorAccounts();
  const summary = summarizeAccounts(accounts);
  return (
    <div>
      <h1 className="text-lg font-bold">運営コンソール</h1>
      <p className="mt-1 text-sm text-slate-500">
        全アカウントの状況です。自社用アカウントは売上・契約数などの集計から除外し、別に数えます。
        課金・申し込み受付（第3段）はまだ実装していないため、売上金額は表示されません。
      </p>
      {sp?.done && <p className="mt-3 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-700">保存しました</p>}
      {sp?.error && <p className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{sp.error}</p>}

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="アカウント総数" value={`${summary.total}件`} note={`アドレス ${summary.mailboxes}個`} />
        <StatCard label="販売先（集計対象）" value={`${summary.sales}件`} note={`アドレス ${summary.salesMailboxes}個`} />
        <StatCard label="自社用（集計から除外）" value={`${summary.internal}件`} note={`アドレス ${summary.internalMailboxes}個`} />
        <StatCard label="販売先アドレス数" value={`${summary.salesMailboxes}個`} note="自社用を除く" />
      </div>

      <div id="operator-test" className="mt-4 rounded-xl bg-white p-5 shadow">
        <h2 className="font-bold">運営者通知メールのテスト</h2>
        <p className="mt-1 text-sm text-slate-500">
          申し込み通知と同じ経路で、{OPERATOR_NOTIFY_RECIPIENTS.join(" と ")} の両方へテストメールを送ります。
        </p>
        {sp?.test_sent && (
          <p className="mt-3 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            テストメールを送信しました（{OPERATOR_NOTIFY_RECIPIENTS.join("、")}）。受信を確認してください。
          </p>
        )}
        <form action={sendTestNotificationAction} className="mt-3">
          <input type="hidden" name="return_to" value="/operator" />
          <button className="rounded bg-slate-800 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
            テストメールを送る
          </button>
        </form>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl bg-white p-5 shadow">
        <h2 className="font-bold">アカウント一覧</h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400">
              <th className="py-1 pr-2">会社名</th>
              <th className="pr-2">管理者メール</th>
              <th className="pr-2">アドレス</th>
              <th className="pr-2">口数</th>
              <th className="pr-2">AI窓口</th>
              <th className="pr-2">作成日</th>
              <th className="pr-2">集計区分</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id} className="border-t border-slate-100">
                <td className="py-2 pr-2">
                  <span className="font-medium">{account.name}</span>
                  <span className="ml-1 text-xs text-slate-400">#{account.id}</span>
                  {account.is_internal && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">自社用</span>
                  )}
                </td>
                <td className="break-all pr-2">{account.admin_email || "—"}</td>
                <td className="pr-2">{account.mailbox_count}/{Number(account.units || 1) * MAILBOXES_PER_UNIT}</td>
                <td className="pr-2">{account.units || 1}口</td>
                <td className="pr-2">{account.api_enabled ? "オン" : "オフ"}</td>
                <td className="pr-2 text-slate-500">{formatDate(account.created_at)}</td>
                <td className="pr-2">{account.is_internal ? "除外" : "集計対象"}</td>
                <td>
                  <form action={toggleAccountInternalAction}>
                    <input type="hidden" name="id" value={account.id} />
                    <input type="hidden" name="is_internal" value={account.is_internal ? "0" : "1"} />
                    <button className="whitespace-nowrap rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">
                      {account.is_internal ? "自社用を解除" : "自社用にする"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr className="border-t border-slate-100">
                <td colSpan={8} className="py-3 text-slate-500">アカウントはまだありません。</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

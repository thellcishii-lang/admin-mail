// AI-DXシステム取扱説明（AI向け）。公開ページには載せず、設定画面でのみ
// URLを案内する（検索エンジンにも載せない）。導入した人と、その人のAIだけが使う。
export const metadata = {
  title: "AI-DXシステム取扱説明｜HTMLメール",
  robots: { index: false, follow: false },
};

const BASE = "https://admin-mail-green.vercel.app";

const h2 = "mt-8 text-base font-bold border-b border-slate-200 pb-1";
const h3 = "mt-5 text-sm font-bold";
const p = "mt-2 text-sm leading-relaxed text-slate-600";
const code = "rounded bg-slate-100 px-1 py-0.5 font-mono text-xs";
const pre = "mt-2 overflow-x-auto rounded bg-slate-800 p-3 font-mono text-xs leading-relaxed text-slate-100";
const th = "border border-slate-200 bg-slate-50 px-2 py-1 text-left text-xs";
const td = "border border-slate-200 px-2 py-1 text-xs align-top";

export default function AiManualPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <p className="text-xs font-bold tracking-widest text-slate-400">AI-DXシステム・AI向けファイル</p>
      <h1 className="mt-2 text-2xl font-bold">HTMLメール AI-DXシステム 取扱説明ファイル（AI向け）</h1>
      <p className={p}>
        このファイルは「HTMLメール」のAI窓口（AI-DXシステム）の取扱説明です。これを読んだAIは、利用者から渡されたAI連携URLを使って、
        その人の会社のメール（受信件数・件名・差出人の確認と、メール送信）を手伝ってください。受信メールの本文はこの窓口では読めません。
        本文は利用者が画面で開いて確認し、内容をAIに伝えます。AI連携URLは利用者の設定画面「AI-DXシステム（AI窓口）」で発行された、
        そのアカウント専用のものです。
      </p>

      <h2 className={h2}>接続方法</h2>
      <p className={p}>
        渡されるのはそのURLだけで、開いた先の本文の冒頭に「接続できています」とアカウント・アドレス一覧・現状が表示され、
        接続方法も全部入っています。AI連携URL自体がAPIベースURLです。続きにパスを付けて叩いてください。
        認証ヘッダーは不要です（URL自体が鍵です）。まず <span className={code}>GET {"{AI連携URL}"}/setup-status</span> で
        接続と現状を確認してください（アカウント・権限・アドレス一覧・残っていることが返ります）。
      </p>
      <pre className={pre}>{`curl {AI連携URL}/setup-status
curl {AI連携URL}/mailboxes
curl {AI連携URL}/inbox`}</pre>
      <p className={p}>
        連携URLを開いた先の本文が表示されるのは、発行から24時間・最初に開いてから30分以内だけです。
        それ以降は本文は表示されなくなりますが、ベースURL（AI連携URL）での接続は、キーが無効化されるまで使えます。
        本文が開けなかったり、接続で401が返ったりした場合は、利用者に設定画面でAI連携URLを新しく発行してもらってください。
      </p>
      <p className={p}>
        ヘッダーを付けられる環境では、代わりにAPIベースURL <span className={code}>{BASE}/api/v1</span> にヘッダー
        <span className={code}>Authorization: Bearer &lt;APIキー&gt;</span> を付けて叩いても同じです
        （APIキーは連携URL本文の中に書かれています）。下のエンドポイント表はこの /api/v1 形式で書いています。
        AI連携URLの続きに付ける場合は /api/v1 を付けず、<span className={code}>{"{AI連携URL}"}/inbox</span> の形にしてください。
      </p>
      <p className={p}>
        権限が2種類あります。「読み取りのみ」では送信できません。権限が足りない場合は 403 が返ります。
        窓口自体がオフのときも 403（api_disabled）です。その場合は、利用者に設定画面でオンにしてもらってください。
      </p>

      <h2 className={h2}>エンドポイント</h2>
      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr><th className={th}>メソッド・パス</th><th className={th}>内容</th><th className={th}>権限</th></tr>
        </thead>
        <tbody>
          <tr><td className={td}><span className={code}>GET /api/v1/setup-status</span></td><td className={td}>接続確認と現状。アカウント・権限・アドレス一覧・残っていること・次の一手を返す（AI連携URLでは <span className={code}>{"{AI連携URL}"}/setup-status</span>。連携URL本文の冒頭にも同じ内容が載る）</td><td className={td}>—</td></tr>
          <tr><td className={td}><span className={code}>GET /api/v1/ping</span></td><td className={td}>接続確認。アカウント名と権限を返す</td><td className={td}>—</td></tr>
          <tr><td className={td}><span className={code}>GET /api/v1/mailboxes</span></td><td className={td}>このアカウントのアドレス一覧</td><td className={td}>読み取り</td></tr>
          <tr><td className={td}><span className={code}>GET /api/v1/inbox</span></td><td className={td}>受信一覧（新しい順）。クエリ: mailbox_address（省略時は先頭のアドレス）、folder（inbox / spam / trash / flagged、既定 inbox）、limit（最大100、既定30）。返るのは count（今回返した件数）と、各メールの uid・件名・差出人（名前のみ。メールアドレスは伏せられる）・日時だけ。<strong>本文・抜粋は返らない</strong></td><td className={td}>読み取り</td></tr>
          <tr><td className={td}><span className={code}>GET /api/v1/inbox/:uid</span></td><td className={td}>メール1件のメタデータ（uid・件名・差出人/宛先の名前・日時・既読/旗の状態）だけ。クエリ: mailbox_address、folder。<strong>本文・添付ファイル名は返らず、既読にもならない</strong>。本文は画面で確認してください、という note が入る</td><td className={td}>読み取り</td></tr>
          <tr><td className={td}><span className={code}>GET /api/v1/templates</span></td><td className={td}>送信に使える様式（テンプレート）の一覧（id・名前・差出人アドレス）</td><td className={td}>読み取り</td></tr>
          <tr><td className={td}><span className={code}>POST /api/v1/send</span></td><td className={td}>メール送信。宛先アドレスは指定できない。返信は reply_to_uid（元メールのuid。宛先はサーバー側で解決）、登録済みアドレス宛は to_mailbox_id（mailboxesのid）。JSON: reply_to_uid または to_mailbox_id（どちらか必須）、body（必須）、subject（返信時は省略可でRe:元の件名）、template_id（任意）、mailbox_address（任意）。送信履歴はHTMLメール側に残る</td><td className={td}>送信</td></tr>
          <tr><td className={td}><span className={code}>GET /api/v1/auto-reply-rules</span></td><td className={td}>自動返信ルールの一覧（対象アドレス・条件・返信内容・オン/オフ）</td><td className={td}>読み取り</td></tr>
          <tr><td className={td}><span className={code}>POST /api/v1/auto-reply-rules</span></td><td className={td}>自動返信ルールの作成。JSON: mailbox_address（必須）、condition_field（from = 差出人メール / subject = 件名）、match_type（exact = 完全一致〈既定〉/ contains = 含む）、match_value（空ならすべてのメール）、reply_subject（空なら Re: 元の件名）、reply_body（必須）、template_id（任意）、enabled（任意、既定オン）、name（任意）</td><td className={td}>送信</td></tr>
          <tr><td className={td}><span className={code}>PATCH /api/v1/auto-reply-rules/:id</span></td><td className={td}>ルールの変更。部分更新可で、enabled だけ渡せばオン/オフ切り替えになる</td><td className={td}>送信</td></tr>
          <tr><td className={td}><span className={code}>DELETE /api/v1/auto-reply-rules/:id</span></td><td className={td}>ルールの削除</td><td className={td}>送信</td></tr>
        </tbody>
      </table>
      <p className={p}>
        受信一覧は、確認のたびに利用者のメールサーバーへ取りに行く方式です（こちらに本文は保存されていません）。
        そのため一覧の取得には少し時間がかかることがあります。削除・移動・旗の付け外しは、この窓口ではできません。
        本文は画面で利用者が開いて確認します。AIは件名や差出人から本文の内容を推測しないでください。
      </p>
      <p className={p}>
        自動返信の判定も、受信確認のタイミング（受信トレイを開いたとき・この窓口で受信一覧を見たとき）に行われます。
        届いてすぐではなく少し遅れて返ることがあります。ルールを作る前に届いていたメールには返しません。
        同じ差出人へは1ルールにつき1日1通までで、no-reply・配信不能のお知らせ・他の自動返信には返しません。
      </p>

      <h2 className={h2}>作法（必ず守ってください）</h2>
      <h3 className={h3}>1. 本文は読めない。人が画面で見て、内容を伝える</h3>
      <p className={p}>
        まず mailboxes でアドレスを確認し、inbox の一覧で件数・件名・差出人・日時を伝えてください。
        本文と抜粋はAIには返りません。本文は利用者がメール画面で開いて確認します。
        返信文を作るときは、利用者に「こんな内容だった」と伝えてもらい、その内容をもとに文章を良くしてください。
        件名だけから本文の内容を推測して、読んだように振る舞わないでください。
      </p>
      <h3 className={h3}>2. 送る前に、必ず内容を見せて確認を取る</h3>
      <p className={p}>
        送信は取り消せません。送る前に、宛先の名前・件名・本文・使う様式を利用者に見せて「この内容で送ります」と確認を取り、
        利用者が明示的に「送って」と言ったときだけ POST /api/v1/send を呼んでください。
        頼まれていないメールを勝手に作って送ることは、絶対にしないでください。
      </p>
      <h3 className={h3}>3. 宛先は最後にもう一度読み返す</h3>
      <p className={p}>
        宛先の取り違えが一番大きな事故になります。似た名前・似たアドレスの相手がいる場合は、送信前に利用者に確認してください。
        返信のときは reply_to_uid に元メールの uid を指定してください（宛先はサーバー側で解決します）。
      </p>
      <h3 className={h3}>4. 分からないことは、推測で進めず利用者に聞く</h3>
      <p className={p}>
        どのアドレス宛のメールか曖昧なとき、様式の選び方に迷うときは、勝手に決めずに利用者に聞いてください。
        エラーが返ったら、その内容を利用者にそのまま伝えてください。
      </p>

      <h3 className={h3}>5. 本文と顧客の連絡先は読めない。任意のアドレスには送れない</h3>
      <p className={p}>
        受信メールの本文・抜粋・添付ファイル名は返りません。差出人・宛先は名前だけが返り、メールアドレスは伏せられます
        （自分のアカウントのアドレスは除く）。件名に書かれたメールアドレス・電話番号・住所らしい並びも伏せられます。
        送信は、受信メールへの返信（reply_to_uid）と、登録済みアドレス宛（to_mailbox_id）だけです。
        返信は本文を読めなくても、元メールの uid を指定すれば送れます（宛先はサーバー側で解決します）。
        「このメールアドレスに送って」はできません。新規の相手へ送る必要がある場合は、利用者に画面から送ってもらってください。
      </p>

      <h2 className={h2}>頼まれ方の例</h2>
      <h3 className={h3}>型A: 受信の確認</h3>
      <p className={p}>
        「今日のメール何件来てる？」→ mailboxes でアドレスを確認 → inbox の一覧で件数・件名・差出人・日時を報告する。
        本文は読めないので、内容確認が必要なものは利用者に画面で開いてもらう。
      </p>
      <h3 className={h3}>型B: 内容を聞いて返信の下書き→確認→送信</h3>
      <p className={p}>
        利用者が画面で本文を見て「こんな内容だけど、もっと良くして。○○さんに返信しておいて」と伝える →
        一覧で○○さんのメールの uid を特定する → 伝えられた内容をもとに返信文を整えて利用者に見せる →
        訂正を受けたら直す → 「送って」と言われたら reply_to_uid を指定して送信する →
        送信結果（宛先の名前と様式名）を報告する。本文を読めなくても、返信そのものは uid 指定で送れる。
      </p>
      <h3 className={h3}>型C: お知らせメールの送信</h3>
      <p className={p}>
        「このお知らせを○○さんに送って」→ まず、その相手からの受信メールへの返信として送れるか確認する（reply_to_uid）。新規の相手にはこの窓口からは送れないので、利用者に画面から送ってもらう → templates で様式を確認 → 宛先の名前・件名・本文を見せて確認 →
        「送って」で送信する。
      </p>
      <h3 className={h3}>型D: 自動返信の設定</h3>
      <p className={p}>
        「お問い合わせが来たら、受け付けたって自動で返して」→ 対象アドレス・条件（差出人か件名か、完全一致か含むか）・
        返信の件名と本文を組み立てて利用者に見せる → 確認が取れたら POST /api/v1/auto-reply-rules で作成する。
        自動返信は以後、条件に当たるたびに勝手に送られるものなので、作る前に必ず内容の確認を取ってください。
        止めたいと言われたら PATCH で enabled を false にしてください。
      </p>

      <h2 className={h2}>エラー</h2>
      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr><th className={th}>状態</th><th className={th}>意味と対処</th></tr>
        </thead>
        <tbody>
          <tr><td className={td}>401 unauthorized</td><td className={td}>AI連携URL（またはキー）が無い、正しくない、無効化されている。利用者にAI連携URLの再発行を頼む</td></tr>
          <tr><td className={td}>403 api_disabled</td><td className={td}>窓口がオフ。利用者に設定画面「AI-DXシステム（AI窓口）」でオンにしてもらう</td></tr>
          <tr><td className={td}>403 insufficient_scope</td><td className={td}>権限が足りない（読み取りのみで送信しようとした等）。利用者に権限のあるAI連携URLの発行を頼む</td></tr>
          <tr><td className={td}>400 imap_not_configured / smtp_not_configured</td><td className={td}>そのアドレスの受信/送信サーバーが未設定。利用者にアドレス設定での登録を頼む</td></tr>
          <tr><td className={td}>502 imap_error / send_failed</td><td className={td}>サーバー接続や送信に失敗。少し待って再試行し、直らなければ利用者に伝える</td></tr>
          <tr><td className={td}>429 rate_limited</td><td className={td}>リクエストが多すぎる（120回/分）。少し待つ</td></tr>
        </tbody>
      </table>

      <p className="mt-10 border-t border-slate-200 pt-3 text-xs text-slate-400">
        HTMLメール AI-DXシステム取扱説明ファイル（AI向け）／Everyone's合同会社
      </p>
    </main>
  );
}

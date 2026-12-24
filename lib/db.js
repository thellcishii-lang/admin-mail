import { Pool } from "pg";

let pool;
export function db() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes("localhost") ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}

const COMPANY = "Everyone's合同会社";
const ADDRESS = "〒357-0123 埼玉県飯能市中藤下郷23-21";
export const SEED_TEMPLATES = [
  { name: "DX-taro", brand_name: "DX-taro.", tagline: "話すだけで、サイトができる。じぶんでサイト作成", header_color: "#0a1a2e", footer_email: "info@dx-taro.com", footer_url: "https://dx-taro.com" },
  { name: "Push-taro（本体）", brand_name: "Push-taro", tagline: "店舗向けプッシュ通知", header_color: "#1e2a3a", footer_email: "info@push-taro.com", footer_url: "https://push-taro.com" },
  { name: "Push-taro.EVENT", brand_name: "Push-taro.EVENT", tagline: "イベント向けプッシュ通知", header_color: "#7c3aed", footer_email: "info@push-taro.com", footer_url: "https://push-taro.com" },
  { name: "Push-taro.町おこし", brand_name: "Push-taro.町おこし", tagline: "地域を元気にするプッシュ通知", header_color: "#92400e", footer_email: "info@push-taro.com", footer_url: "https://push-taro.com" },
  { name: "Push-taro FES", brand_name: "Push-taro FES", tagline: "フェス・展示会向けプッシュ通知", header_color: "#0f766e", footer_email: "info@push-taro.com", footer_url: "https://push-taro.com" },
  { name: "Push-taro 初詣", brand_name: "Push-taro 初詣", tagline: "初詣向けプッシュ通知", header_color: "#b91c1c", footer_email: "info@push-taro.com", footer_url: "https://push-taro.com" },
  { name: "Push-taro.スタンプラリー", brand_name: "Push-taro.スタンプラリー", tagline: "スタンプラリー", header_color: "#dc2626", footer_email: "info@push-taro.com", footer_url: "https://push-taro.com" },
  { name: "代理店管理システム", brand_name: "代理店管理システム", tagline: "代理店管理のSaaS", header_color: "#1e2a3a", footer_email: "admin@agent-partners.space", footer_url: "https://代理店管理システム.com" },
  { name: "代理店・加盟店募集.com", brand_name: "代理店・加盟店募集.com", tagline: "独立開業への、最短ルート。代理店・加盟店募集の掲載サイト", header_color: "#065f46", footer_email: "", footer_url: "https://代理店・加盟店募集.com" },
  { name: "見積・請求書システム", brand_name: "見積・請求書システム", tagline: "請求書・見積書のクラウド", header_color: "#1e40af", footer_email: "admin@agent-partners.space", footer_url: "" },
  { name: "標準", brand_name: "Everyone's合同会社", tagline: "", header_color: "#374151", footer_email: "admin@agent-partners.space", footer_url: "" },
];

let ready;
export function ensureReady() {
  if (!ready) ready = setup();
  return ready;
}

async function setup() {
  const p = db();
  await p.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await p.query(`CREATE TABLE IF NOT EXISTS mail_templates (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, brand_name TEXT NOT NULL DEFAULT '',
    tagline TEXT NOT NULL DEFAULT '', header_color TEXT NOT NULL DEFAULT '#1e2a3a',
    from_name TEXT NOT NULL DEFAULT '', footer_company TEXT NOT NULL DEFAULT '',
    footer_address TEXT NOT NULL DEFAULT '', footer_email TEXT NOT NULL DEFAULT '',
    footer_url TEXT NOT NULL DEFAULT '', from_address TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await p.query(`CREATE TABLE IF NOT EXISTS sent_emails (
    id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users(id),
    template_id INTEGER REFERENCES mail_templates(id),
    to_address TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
    attachment_names TEXT NOT NULL DEFAULT '', batch_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS from_address TEXT NOT NULL DEFAULT ''");
  // ロゴ: 画像そのものを DB に持つ（メールから参照される公開URLで配信する）。
  // 配置は3か所（ヘッダー／フッター／背景透かし）を様式ごとに選べる。
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS logo_base64 TEXT NOT NULL DEFAULT ''");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS logo_mime TEXT NOT NULL DEFAULT ''");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS logo_header BOOLEAN NOT NULL DEFAULT false");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS logo_footer BOOLEAN NOT NULL DEFAULT false");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS logo_background BOOLEAN NOT NULL DEFAULT false");
  const FROM_BY_NAME = {
    "DX-taro": "info@dx-taro.com",
    "Push-taro（本体）": "info@push-taro.com", "Push-taro.EVENT": "info@push-taro.com",
    "Push-taro.町おこし": "info@push-taro.com", "Push-taro FES": "info@push-taro.com",
    "Push-taro 初詣": "info@push-taro.com", "Push-taro.スタンプラリー": "info@push-taro.com",
    "代理店管理システム": "admin@agent-partners.space", "見積・請求書システム": "admin@agent-partners.space",
    "代理店・加盟店募集.com": "info@agent-partners.space",
    "標準": "info@push-taro.com",
  };
  for (const [name, addr] of Object.entries(FROM_BY_NAME)) {
    await p.query("UPDATE mail_templates SET from_address = $1 WHERE name = $2 AND from_address = ''", [addr, name]);
  }

  await p.query("UPDATE mail_templates SET name = '見積・請求書システム', brand_name = '見積・請求書システム' WHERE name = '請求書システム'");
  const { rows } = await p.query("SELECT COUNT(*)::int AS c FROM mail_templates");
  if (rows[0].c === 0) {
    for (const [i, t] of SEED_TEMPLATES.entries()) {
      await p.query(
        `INSERT INTO mail_templates (name, brand_name, tagline, header_color, from_name, footer_company, footer_address, footer_email, footer_url, position, from_address)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [t.name, t.brand_name, t.tagline, t.header_color, t.brand_name, COMPANY, ADDRESS, t.footer_email, t.footer_url, i + 1, FROM_BY_NAME[t.name] || t.footer_email]
      );
    }
  }

  const u = await p.query("SELECT COUNT(*)::int AS c FROM users");
  if (u.rows[0].c === 0) {
    const bcrypt = (await import("bcryptjs")).default;
    const email = process.env.OPERATOR_EMAIL || "admin@example.co.jp";
    const password = process.env.OPERATOR_PASSWORD || "password";
    await p.query("INSERT INTO users (email, password_hash) VALUES ($1,$2)", [email, await bcrypt.hash(password, 10)]);
  }

  // --- 会社（アカウント）単位のマルチテナント化 ---
  // accounts = 会社（課金単位）、mailboxes = アドレス（ログイン単位）。
  // 既存の運営者データは Everyone's合同会社 のアカウントへ寄せる。
  await p.query(`CREATE TABLE IF NOT EXISTS accounts (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await p.query(`CREATE TABLE IF NOT EXISTS mailboxes (
    id SERIAL PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
    address TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    imap_host TEXT NOT NULL DEFAULT '', imap_port INTEGER NOT NULL DEFAULT 993,
    imap_user TEXT NOT NULL DEFAULT '', imap_pass_enc TEXT NOT NULL DEFAULT '',
    smtp_host TEXT NOT NULL DEFAULT '', smtp_port INTEGER NOT NULL DEFAULT 465,
    smtp_user TEXT NOT NULL DEFAULT '', smtp_pass_enc TEXT NOT NULL DEFAULT '',
    use_env_defaults BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await p.query("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS units INTEGER NOT NULL DEFAULT 1");
  await p.query("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS link_key TEXT NOT NULL DEFAULT ''");
  // AI-DXシステム（AI窓口）: アカウント単位のON/OFFと、AI用のAPIキー。
  // キーは digest のみ保存し、平文はAI連携URLの本文の中だけで渡す。
  await p.query("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS api_enabled BOOLEAN NOT NULL DEFAULT false");
  // 自社用（運営者自身のアカウント）フラグ。売上・契約数・MRR等の集計からは
  // 除外する（集計・課金は第3段で実装予定。その際は WHERE NOT is_internal で数える）。
  await p.query("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT false");
  await p.query(`CREATE TABLE IF NOT EXISTS api_keys (
    id SERIAL PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
    name TEXT NOT NULL DEFAULT '', token_digest TEXT UNIQUE NOT NULL,
    prefix TEXT NOT NULL DEFAULT '', scopes TEXT NOT NULL DEFAULT 'read',
    status TEXT NOT NULL DEFAULT 'active', last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  // AI連携URL（期限付きリンク）: キーそのものはURLに入れず、リンクトークンの
  // digest で引く。平文キーは連携URL本文の表示用に一時だけ持ち、発行24時間・
  // 最初に開いて30分を過ぎたら消す（lib/connect.js）。本文の表示期限が過ぎても
  // 連携URL自体はAPIベースURLとして、キーが無効化されるまで使える。
  await p.query(`CREATE TABLE IF NOT EXISTS connect_links (
    id SERIAL PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
    api_key_id INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
    token_digest TEXT UNIQUE NOT NULL, api_key_plain TEXT,
    expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  // 自動返信: アドレスごとのフィルター（差出人／件名 × 完全一致／含む）で、
  // 当たったメールに決めた件名・本文を返す。判定は受信確認時（受信トレイを
  // 開いたとき・AI窓口の受信一覧・cronエンドポイント）に行う。
  // auto_reply_log は重複・ループ防止の記録（同じメールに2回返さない、
  // 同じ差出人へは1ルール1日1通まで）。
  await p.query(`CREATE TABLE IF NOT EXISTS auto_reply_rules (
    id SERIAL PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
    mailbox_id INTEGER NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    condition_field TEXT NOT NULL DEFAULT 'from',
    match_type TEXT NOT NULL DEFAULT 'exact',
    match_value TEXT NOT NULL DEFAULT '',
    reply_subject TEXT NOT NULL DEFAULT '',
    reply_body TEXT NOT NULL DEFAULT '',
    template_id INTEGER REFERENCES mail_templates(id) ON DELETE SET NULL,
    enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await p.query(`CREATE TABLE IF NOT EXISTS auto_reply_log (
    id SERIAL PRIMARY KEY,
    rule_id INTEGER NOT NULL REFERENCES auto_reply_rules(id) ON DELETE CASCADE,
    mailbox_id INTEGER NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    sender TEXT NOT NULL DEFAULT '',
    message_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'sending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await p.query(`CREATE UNIQUE INDEX IF NOT EXISTS auto_reply_log_rule_message
    ON auto_reply_log (rule_id, message_key)`);
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS logo_layout TEXT NOT NULL DEFAULT 'left'");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS logo_size INTEGER NOT NULL DEFAULT 36");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS header_padding INTEGER NOT NULL DEFAULT 20");
  await p.query(`CREATE TABLE IF NOT EXISTS mail_images (
    id SERIAL PRIMARY KEY,
    account_id INTEGER NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    mime TEXT NOT NULL DEFAULT 'image/png',
    base64 TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await p.query("ALTER TABLE mail_images ADD COLUMN IF NOT EXISTS source_key TEXT");
  await p.query("ALTER TABLE mail_images ADD COLUMN IF NOT EXISTS opacity REAL");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS watermark_config TEXT NOT NULL DEFAULT '[]'");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS footer_style TEXT NOT NULL DEFAULT 'light'");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS footer_color TEXT NOT NULL DEFAULT '#334155'");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS footer_padding INTEGER NOT NULL DEFAULT 20");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS footer_layout TEXT NOT NULL DEFAULT 'left'");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS footer_image_id INTEGER");
  await p.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS account_id INTEGER REFERENCES accounts(id)");
  await p.query("ALTER TABLE mail_templates ADD COLUMN IF NOT EXISTS account_id INTEGER REFERENCES accounts(id)");
  await p.query("ALTER TABLE sent_emails ADD COLUMN IF NOT EXISTS account_id INTEGER REFERENCES accounts(id)");
  await p.query("ALTER TABLE sent_emails ADD COLUMN IF NOT EXISTS mailbox_id INTEGER REFERENCES mailboxes(id)");

  const acc = await p.query("SELECT id FROM accounts ORDER BY id LIMIT 1");
  let operatorAccountId = acc.rows[0]?.id;
  if (!operatorAccountId) {
    const ins = await p.query("INSERT INTO accounts (name) VALUES ($1) RETURNING id", [COMPANY]);
    operatorAccountId = ins.rows[0].id;
  }
  // 運営者アカウント（最初のアカウント）は自社用として立てる。既に自社用が
  // 1つでもあれば触らない（設定画面のトグルで外した状態を上書きしないため。
  // ただし自社用が0件に戻ると次回起動時に運営者アカウントへ再び立つ）。
  await p.query(
    "UPDATE accounts SET is_internal = true WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM accounts WHERE is_internal)",
    [operatorAccountId]
  );
  await p.query("UPDATE users SET account_id = $1 WHERE account_id IS NULL", [operatorAccountId]);
  await p.query("UPDATE mail_templates SET account_id = $1 WHERE account_id IS NULL", [operatorAccountId]);
  // 後から足した様式（DX-taro返信メール用・代理店・加盟店募集.com）。
  // 既存DBにも無ければ足す（運営者アカウントのみ）。
  for (const name of ["DX-taro", "代理店・加盟店募集.com"]) {
    const t = SEED_TEMPLATES.find((s) => s.name === name);
    await p.query(
      `INSERT INTO mail_templates (name, brand_name, tagline, header_color, from_name, footer_company, footer_address, footer_email, footer_url, position, from_address, account_id)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,
              COALESCE((SELECT MAX(position) FROM mail_templates WHERE account_id = $11), 0) + 1,
              $10, $11
       WHERE NOT EXISTS (SELECT 1 FROM mail_templates WHERE account_id = $11 AND name = $1)`,
      [t.name, t.brand_name, t.tagline, t.header_color, t.brand_name, COMPANY, ADDRESS, t.footer_email, t.footer_url, FROM_BY_NAME[t.name] || t.footer_email, operatorAccountId]
    );
  }
  await p.query("UPDATE sent_emails SET account_id = $1 WHERE account_id IS NULL", [operatorAccountId]);

  // 運営者のアドレスをメールボックスとして登録する。接続設定は環境変数のまま
  // （use_env_defaults）で、ログインパスワードは運営者ユーザーのものを引き継ぐ。
  const opUser = await p.query("SELECT password_hash FROM users WHERE account_id = $1 ORDER BY id LIMIT 1", [operatorAccountId]);
  if (opUser.rows[0]) {
    const { ADDRESSES } = await import("./mailbox.js");
    for (const address of ADDRESSES) {
      await p.query(
        `INSERT INTO mailboxes (account_id, address, password_hash, use_env_defaults)
         VALUES ($1,$2,$3,true) ON CONFLICT (address) DO NOTHING`,
        [operatorAccountId, address, opUser.rows[0].password_hash]
      );
    }
  }
}

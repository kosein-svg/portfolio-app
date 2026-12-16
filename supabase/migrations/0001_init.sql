-- ポートフォリオ管理アプリの初期スキーマ（Supabase / Postgres）
-- 利用者は本人のみ。全テーブルに user_id を持たせ、行レベルセキュリティで本人の行だけ読めるようにする。

create type broker as enum ('sbi', 'rakuten', 'monex');
create type account_type as enum ('tokutei', 'ippan', 'nisa_growth', 'nisa_tsumitate', 'nisa_old', 'unknown');
create type asset_class as enum ('jp_stock', 'us_stock', 'fund');
create type trade_side as enum (
  'buy', 'sell',
  'margin_open_long', 'margin_close_long', 'margin_open_short', 'margin_close_short',
  'delivery_take', 'delivery_give', 'transfer_in', 'transfer_out', 'reinvest'
);
create type dividend_kind as enum ('dividend', 'margin_adjustment');

-- 銘柄。日本株は証券コード、米国株はティッカー、投信は協会コード（分かるまでは名前）で識別する
create table securities (
  id bigint generated always as identity primary key,
  asset_class asset_class not null,
  code text,
  name text not null,
  currency text not null default 'JPY' check (currency in ('JPY', 'USD')),
  sector text,
  -- 価格取得用のシンボル（例: 7203.T, AAPL, 投信の協会コード）
  price_symbol text,
  unique nulls not distinct (asset_class, code, name)
);

-- CSVの取り込み1回分
create table import_batches (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  broker broker not null,
  file_kind text not null,
  file_name text not null,
  imported_at timestamptz not null default now(),
  trade_count int not null default 0,
  dividend_count int not null default 0
);

create table trades (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  import_batch_id bigint references import_batches on delete set null,
  broker broker not null,
  account_type account_type not null,
  security_id bigint not null references securities,
  trade_date date not null,
  settle_date date,
  side trade_side not null,
  quantity numeric not null,
  price numeric,
  currency text not null,
  fx_rate numeric,
  fee numeric not null default 0,
  amount_jpy numeric,
  realized_pnl_jpy numeric,
  market text,
  dedupe_key text not null,
  unique (user_id, dedupe_key)
);
create index trades_user_date on trades (user_id, trade_date);

create table dividends (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  import_batch_id bigint references import_batches on delete set null,
  broker broker not null,
  account_type account_type not null,
  security_id bigint not null references securities,
  pay_date date not null,
  kind dividend_kind not null,
  quantity numeric,
  gross numeric,
  net numeric not null,
  currency text not null,
  net_jpy numeric,
  tax_jpy numeric,
  fx_rate numeric,
  dedupe_key text not null,
  unique (user_id, dedupe_key)
);
create index dividends_user_date on dividends (user_id, pay_date);

-- 保有証券一覧CSV（または手入力）による、ある日の保有の写し。履歴より前から持っている分の補正に使う
create table holding_snapshots (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  as_of date not null,
  broker broker not null,
  account_type account_type not null,
  security_id bigint not null references securities,
  quantity numeric not null,
  avg_cost numeric,
  cost_jpy numeric,
  market_price numeric,
  unique (user_id, as_of, broker, account_type, security_id)
);

-- 日次の終値（投信は基準価額）。全員共通のデータなので user_id は持たない
create table prices (
  security_id bigint not null references securities,
  price_date date not null,
  close numeric not null,
  source text not null,
  primary key (security_id, price_date)
);

create table fx_rates (
  rate_date date primary key,
  usd_jpy numeric not null
);

-- 行レベルセキュリティ: 本人の行だけ読み書きできる
alter table import_batches enable row level security;
alter table trades enable row level security;
alter table dividends enable row level security;
alter table holding_snapshots enable row level security;
alter table securities enable row level security;
alter table prices enable row level security;
alter table fx_rates enable row level security;

create policy own_rows on import_batches for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_rows on trades for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_rows on dividends for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_rows on holding_snapshots for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 銘柄・価格・為替はログイン中なら読める。書き込みは価格更新ジョブ（service role）と取り込み処理から行う
create policy read_all on securities for select to authenticated using (true);
create policy insert_any on securities for insert to authenticated with check (true);
create policy read_all on prices for select to authenticated using (true);
create policy read_all on fx_rates for select to authenticated using (true);

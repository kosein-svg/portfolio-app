-- ポートフォリオ管理アプリの初期スキーマ（Supabase / Postgres）
-- 利用者は本人のみ。全テーブルに user_id を持たせ、行レベルセキュリティで本人の行だけ読み書きできるようにする。
-- 銘柄はコードと名前を各行に直接持つ（証券会社ごとに名前の表記が違うため、名寄せは画面側で行う）。

create type broker as enum ('sbi', 'rakuten', 'monex');
create type account_type as enum ('tokutei', 'ippan', 'nisa_growth', 'nisa_tsumitate', 'nisa_old', 'unknown');
create type asset_class as enum ('jp_stock', 'us_stock', 'fund');
create type trade_side as enum (
  'buy', 'sell',
  'margin_open_long', 'margin_close_long', 'margin_open_short', 'margin_close_short',
  'delivery_take', 'delivery_give', 'transfer_in', 'transfer_out', 'reinvest'
);
create type dividend_kind as enum ('dividend', 'margin_adjustment');

-- CSVの取り込み1回分
create table import_batches (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  file_kind text not null,
  file_name text not null,
  imported_at timestamptz not null default now(),
  trade_count int not null default 0,
  dividend_count int not null default 0
);

create table trades (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  import_batch_id bigint references import_batches on delete cascade,
  broker broker not null,
  account_type account_type not null,
  asset_class asset_class not null,
  code text,
  name text not null,
  trade_date date not null,
  settle_date date,
  side trade_side not null,
  quantity numeric not null,
  price numeric,
  currency text not null check (currency in ('JPY', 'USD')),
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
  import_batch_id bigint references import_batches on delete cascade,
  broker broker not null,
  account_type account_type not null,
  asset_class asset_class not null,
  code text,
  name text not null,
  pay_date date not null,
  kind dividend_kind not null,
  quantity numeric,
  gross numeric,
  net numeric not null,
  currency text not null check (currency in ('JPY', 'USD')),
  net_jpy numeric,
  tax_jpy numeric,
  fx_rate numeric,
  dedupe_key text not null,
  unique (user_id, dedupe_key)
);
create index dividends_user_date on dividends (user_id, pay_date);

-- 保有の手動補正。取引履歴から計算した保有を、この値で置き換える（数量0なら持っていない扱い）
create table holding_overrides (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  holding_key text not null,
  broker broker not null,
  account_type account_type not null,
  asset_class asset_class not null,
  code text,
  name text not null,
  quantity numeric not null,
  avg_cost numeric not null,
  currency text not null check (currency in ('JPY', 'USD')),
  fx_rate numeric,
  price_symbol text,
  manual_price numeric,
  updated_at timestamptz not null default now(),
  unique (user_id, holding_key)
);

-- 日次の終値と為替（毎日の価格更新ジョブで使う。全員共通なので user_id は持たない）
create table prices (
  symbol text not null,
  price_date date not null,
  close numeric not null,
  source text not null,
  primary key (symbol, price_date)
);

create table fx_rates (
  rate_date date primary key,
  usd_jpy numeric not null
);

alter table import_batches enable row level security;
alter table trades enable row level security;
alter table dividends enable row level security;
alter table holding_overrides enable row level security;
alter table prices enable row level security;
alter table fx_rates enable row level security;

create policy own_rows on import_batches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on trades for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on dividends for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on holding_overrides for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 価格と為替はログイン中なら読める。書き込みは価格更新ジョブ（service role）から行う
create policy read_all on prices for select to authenticated using (true);
create policy read_all on fx_rates for select to authenticated using (true);

-- テーブルの操作権限（0002_grants.sql と同じ。新規に作るときはここで付く）
grant usage on schema public to authenticated;
grant select, insert, update, delete on table import_batches, trades, dividends, holding_overrides to authenticated;
grant select on table prices, fx_rates to authenticated;
grant usage, select on all sequences in schema public to authenticated;

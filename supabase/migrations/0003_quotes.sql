-- 最新の株価（銘柄ごとに1行）。毎日の自動更新と「価格を更新」ボタンが書き込み、画面を開いたときに読む
create table quotes (
  symbol text primary key,
  price numeric not null,
  previous_close numeric,
  currency text,
  as_of timestamptz,
  updated_at timestamptz not null default now()
);

alter table quotes enable row level security;

-- 株価は個人のデータではないので、ログインした人は誰でも読み書きできる（このアプリの利用者は本人だけ）
create policy read_all on quotes for select to authenticated using (true);
create policy write_all on quotes for insert to authenticated with check (true);
create policy update_all on quotes for update to authenticated using (true) with check (true);
create policy write_all on prices for insert to authenticated with check (true);
create policy update_all on prices for update to authenticated using (true) with check (true);

grant select, insert, update on table quotes, prices to authenticated;

-- 新しい Supabase プロジェクトでは、作ったテーブルがアプリ（authenticated ロール）から自動では使えない。
-- 行レベルセキュリティで本人の行だけに絞った上で、テーブルの操作権限を付ける。
grant usage on schema public to authenticated;

grant select, insert, update, delete on table
  import_batches, trades, dividends, holding_overrides
  to authenticated;

grant select on table prices, fx_rates to authenticated;

grant usage, select on all sequences in schema public to authenticated;

# portfolio-app

SBI証券・楽天証券・マネックス証券の取引履歴と配当金のCSVを取り込み、日本株・米国株・投資信託の保有と損益をまとめて見る個人用のWebアプリ。

設計書: [ポートフォリオ管理アプリ 設計書（ステップ1）](https://claude.ai/artifact/672KoW7cn2XKmCRiu5jkXx)

## 対応しているCSV

| 証券会社 | ファイル | 中身 |
| --- | --- | --- |
| SBI | 約定履歴照会 | 日本株の現物・信用 |
| SBI | 配当金・分配金（DISTRIBUTION_*.csv） | 国内株・米国株の配当、信用の配当落調整金 |
| 楽天 | 国内株式 取引履歴 | 日本株の現物・信用・入出庫 |
| 楽天 | 米国株式 取引履歴 | 米国株（円貨・外貨決済） |
| 楽天 | 配当金・分配金・利金一覧 | 国内株・米国株の配当、信用配当落調整金 |
| マネックス | 取引履歴 | 株・信用・投信積立・配当・入出金 |

どれもShift-JISのまま読み込める。ファイルの種類は中身の見出しから自動で判定する。

## Supabase の準備（初回だけ）

設定しなくても動く（ローカルモード: CSVはその場で読むだけ、補正はブラウザに保存）。保存とログインを使うときは次の手順で設定する。

1. [Supabase](https://supabase.com/dashboard) で新しいプロジェクトを作る（リージョンは Tokyo）
2. SQL Editor で `supabase/migrations/0001_init.sql` の中身を実行する。続けて `0003_quotes.sql` も実行する（以前に 0001 を実行済みなら、まだ実行していない番号のファイルだけを順に実行する）
3. Authentication > Users > Add user で、自分のメールアドレスのユーザーを1人作る。ログイン画面は登録済みのアドレスにしかリンクを送らない
4. Authentication > Sign In / Providers で「Allow new users to sign up」をオフにする（他人が登録できないように）
5. Authentication > URL Configuration で、Site URL と Redirect URLs に `http://localhost:3000/auth/callback`（公開後は本番のURLの `/auth/callback` も）を入れる
6. `.env.example` を `.env.local` にコピーし、Project URL と Publishable key を入れる


```bash
npm install
npm run dev     # http://localhost:3000
npm test        # CSV読み取りと保有計算のテスト
npm run lint
```

## Vercel で公開する

1. Supabase の SQL Editor で `supabase/migrations/0003_quotes.sql` を実行しておく（株価の保存先）
2. [Vercel](https://vercel.com/signup) に GitHub アカウントでサインアップし、Add New > Project でこのリポジトリを選ぶ
3. Environment Variables に次の4つを入れて Deploy する
   - `NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`（`.env.local` と同じ値）
   - `SUPABASE_SECRET_KEY` Supabase の Project Settings > API Keys の Secret key。毎日の株価更新だけが使う。画面やGitHubには出さない
   - `CRON_SECRET` 自動更新を呼べるのは Vercel だけにするための合言葉。16文字以上の適当な文字列
4. 公開されたURL（`https://〜.vercel.app`）の `/auth/callback` を、Supabase の Authentication > URL Configuration の Redirect URLs に足し、Site URL も公開URLにする
5. 公開URLを開き、ログインして「価格を更新」を1回押す。以後は平日の16時と翌朝7時（日本時間）に、押したことのある銘柄の価格を自動で取り直す（`vercel.json`）

## 構成

- `src/lib/importers/` 証券会社ごとのCSV読み取り。共通の `Trade`（約定）と `Dividend`（配当）に変換する
- `src/lib/portfolio/positions.ts` 取引履歴から保有（移動平均法）・信用建玉・実現損益を計算する
- `src/lib/portfolio/overrides.ts` 保有の手動補正（履歴より前の保有や、計算が合わない銘柄の上書き）
- `src/lib/portfolio/valuation.ts` 現在値から評価額・評価損益・前日比を計算する
- `src/lib/prices/yahoo.ts` と `src/app/api/prices` Yahoo!ファイナンスから現在値と為替を取る（公式APIではないため、取れない銘柄は手入力の現在値を使う）
- `src/lib/prices/toushin.ts` 投資信託協会の基準価額CSVを読む（ISIN → 協会コード → CSV）
- `src/lib/portfolio/openings.ts` 履歴より前の保有（期首残高）
- `src/lib/prices/store.ts` と `src/app/api/cron/prices` 取った価格を保存し、毎日自動で取り直す
- `src/app/` 画面。CSVをブラウザ内で読み、保有一覧と信用建玉を表示する
- `src/app/actions.ts` と `src/lib/db/` Supabase への保存と読み込み（同じ行は重複キーで1件にまとめる）
- `src/proxy.ts` と `src/app/login/` メールのログインリンクによるログイン
- `supabase/migrations/` データベースのスキーマ

## 補足

- 投信の価格: 保有一覧の「補正」で ISIN（例: JP90C000H1T1）を入れると、「価格を更新」で投資信託協会から基準価額を取る
- 履歴より前の保有: 売却数が履歴上の保有数を上回った銘柄は、保有一覧の下に入力欄が出る。数量と平均取得単価を入れると、履歴の最初に入庫として足して実現損益を計算する

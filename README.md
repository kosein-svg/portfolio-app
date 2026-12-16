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

## 開発

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # CSV読み取りと保有計算のテスト
npm run lint
```

## 構成

- `src/lib/importers/` 証券会社ごとのCSV読み取り。共通の `Trade`（約定）と `Dividend`（配当）に変換する
- `src/lib/portfolio/positions.ts` 取引履歴から保有（移動平均法）・信用建玉・実現損益を計算する
- `src/lib/portfolio/overrides.ts` 保有の手動補正（履歴より前の保有や、計算が合わない銘柄の上書き）
- `src/lib/portfolio/valuation.ts` 現在値から評価額・評価損益・前日比を計算する
- `src/lib/prices/yahoo.ts` と `src/app/api/prices` Yahoo!ファイナンスから現在値と為替を取る（公式APIではないため、取れない銘柄は手入力の現在値を使う）
- `src/app/` 画面。CSVをブラウザ内で読み、保有一覧と信用建玉を表示する。補正は今はブラウザの localStorage に保存
- `supabase/migrations/` データベースのスキーマ

## これから

1. Supabase に保存し、ログインを付ける（取引・配当・補正）
2. 投信の基準価額の自動取得
3. 資産配分・銘柄別損益・ヒートマップ・配当の画面
4. Vercel で公開し、毎日の価格更新を自動化

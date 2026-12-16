export type Broker = "sbi" | "rakuten" | "monex";

/** 口座区分（税区分）。信用取引は口座区分とは別に Trade.side で表す。 */
export type AccountType =
  | "tokutei" // 特定
  | "ippan" // 一般
  | "nisa_growth" // NISA 成長投資枠
  | "nisa_tsumitate" // NISA つみたて投資枠
  | "nisa_old" // 旧NISA
  | "unknown";

export type AssetClass = "jp_stock" | "us_stock" | "fund";

export type Currency = "JPY" | "USD";

export type TradeSide =
  | "buy" // 現物買
  | "sell" // 現物売
  | "margin_open_long" // 信用新規買（買建）
  | "margin_close_long" // 信用返済売（売埋）
  | "margin_open_short" // 信用新規売（売建）
  | "margin_close_short" // 信用返済買（買埋）
  | "delivery_take" // 現引（買建を現物に）
  | "delivery_give" // 現渡（売建を現物で返す）
  | "transfer_in" // 入庫
  | "transfer_out" // 出庫
  | "reinvest"; // 投信の分配金再投資

export interface Trade {
  broker: Broker;
  accountType: AccountType;
  assetClass: AssetClass;
  /** 証券コード・ティッカー。投信でコードが無いときは null */
  code: string | null;
  name: string;
  tradeDate: string; // YYYY-MM-DD
  settleDate: string | null; // YYYY-MM-DD
  side: TradeSide;
  quantity: number; // 株数・口数
  /** 約定単価（原通貨）。投信は1万口あたりの基準価額 */
  price: number | null;
  currency: Currency;
  fxRate: number | null;
  /** 手数料と税金の合計（原通貨） */
  fee: number;
  /** 受渡金額（円）。支払いは負、受取りは正。不明なら null */
  amountJpy: number | null;
  /** 信用返済の決済損益（円）。証券会社が出している場合のみ */
  realizedPnlJpy: number | null;
  market: string | null;
  /** 重複取り込みを防ぐためのキー */
  dedupeKey: string;
}

export interface Dividend {
  broker: Broker;
  accountType: AccountType;
  assetClass: AssetClass;
  code: string | null;
  name: string;
  payDate: string; // YYYY-MM-DD
  quantity: number | null;
  /** 税引前の金額（原通貨） */
  gross: number | null;
  /** 税引後の受取額（原通貨） */
  net: number;
  currency: Currency;
  /** 税引後の受取額（円）。円でわかる場合のみ */
  netJpy: number | null;
  taxJpy: number | null;
  fxRate: number | null;
  /** 信用配当落調整金など、通常の配当以外 */
  kind: "dividend" | "margin_adjustment";
  dedupeKey: string;
}

export type FileKind =
  | "sbi_trades"
  | "sbi_dividends"
  | "rakuten_jp_trades"
  | "rakuten_us_trades"
  | "rakuten_dividends"
  | "monex_history";

export interface ParseResult {
  kind: FileKind;
  trades: Trade[];
  dividends: Dividend[];
  /** 読み飛ばした行（未対応の取引区分など） */
  skipped: { line: number; reason: string }[];
}

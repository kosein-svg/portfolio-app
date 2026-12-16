import { parseMonexHistory } from "./monex";
import { parseRakutenDividends, parseRakutenJpTrades, parseRakutenUsTrades } from "./rakuten";
import { parseSbiDividends, parseSbiTrades } from "./sbi";
import type { FileKind, ParseResult } from "./types";
import { decodeCsv, parseRows } from "./util";

export * from "./types";

/** CSVの中身から、どの証券会社のどのファイルかを判定する */
export function detectKind(rows: string[][]): FileKind | null {
  const head = rows.slice(0, 20).map((r) => r.join(","));
  const has = (s: string) => head.some((line) => line.includes(s));

  if (has("約定履歴照会") || head.some((l) => l.startsWith("約定日,銘柄,銘柄コード,市場,取引"))) {
    return "sbi_trades";
  }
  if (head.some((l) => l.startsWith("受渡日,口座,商品,銘柄名"))) return "sbi_dividends";
  if (has("配当金・分配金・利金一覧") || head.some((l) => l.startsWith("入金日(受渡日)"))) {
    return "rakuten_dividends";
  }
  if (head.some((l) => l.startsWith("約定日,受渡日,ティッカー"))) return "rakuten_us_trades";
  if (head.some((l) => l.startsWith("約定日,受渡日,銘柄コード,銘柄名,市場名称"))) {
    return "rakuten_jp_trades";
  }
  if (head.some((l) => l.startsWith("銘柄名,銘柄コード,市場名,口座区分,商品区分,取引区分"))) {
    return "monex_history";
  }
  return null;
}

const PARSERS: Record<FileKind, (rows: string[][]) => ParseResult> = {
  sbi_trades: parseSbiTrades,
  sbi_dividends: parseSbiDividends,
  rakuten_jp_trades: parseRakutenJpTrades,
  rakuten_us_trades: parseRakutenUsTrades,
  rakuten_dividends: parseRakutenDividends,
  monex_history: parseMonexHistory,
};

export const FILE_KIND_LABEL: Record<FileKind, string> = {
  sbi_trades: "SBI 約定履歴",
  sbi_dividends: "SBI 配当金",
  rakuten_jp_trades: "楽天 国内株式 取引履歴",
  rakuten_us_trades: "楽天 米国株式 取引履歴",
  rakuten_dividends: "楽天 配当金",
  monex_history: "マネックス 取引履歴",
};

/** 証券会社のCSVファイル（バイト列）を読み取り、取引と配当に変換する */
export function parseBrokerCsv(bytes: Uint8Array): ParseResult {
  const rows = parseRows(decodeCsv(bytes));
  const kind = detectKind(rows);
  if (!kind) throw new Error("対応していないCSVです（SBI・楽天・マネックスの取引履歴または配当金のCSVに対応）");
  return PARSERS[kind](rows);
}

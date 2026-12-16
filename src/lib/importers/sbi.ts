import type { Dividend, ParseResult, TradeSide } from "./types";
import {
  accountType,
  date,
  findHeader,
  makeDedupeKey,
  num,
  numOr0,
  occurrenceCounter,
  toHalfWidth,
} from "./util";

const SBI_SIDE: Record<string, TradeSide> = {
  株式現物買: "buy",
  株式現物売: "sell",
  信用新規買: "margin_open_long",
  信用返済売: "margin_close_long",
  信用新規売: "margin_open_short",
  信用返済買: "margin_close_short",
  現引: "delivery_take",
  現渡: "delivery_give",
};

/**
 * SBI証券「約定履歴照会」のCSV。
 * 先頭に検索条件の見出しがあり、「約定日,銘柄,…」の行から明細が始まる。
 * 列: 約定日,銘柄,銘柄コード,市場,取引,期限,預り,課税,約定数量,約定単価,手数料/諸経費等,税額,受渡日,受渡金額/決済損益
 */
export function parseSbiTrades(rows: string[][]): ParseResult {
  const result: ParseResult = { kind: "sbi_trades", trades: [], dividends: [], skipped: [] };
  const header = findHeader(rows, "約定日");
  if (header < 0) throw new Error("SBI約定履歴の見出し行が見つかりません");
  const occ = occurrenceCounter();

  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 14 || !date(r[0])) continue;
    const side = SBI_SIDE[r[4]];
    if (!side) {
      result.skipped.push({ line: i + 1, reason: `未対応の取引区分: ${r[4]}` });
      continue;
    }
    const tradeDate = date(r[0])!;
    const quantity = numOr0(r[8]);
    const price = num(r[9]);
    const fee = numOr0(r[10]) + numOr0(r[11]);
    const last = num(r[13]);
    const isClose = side === "margin_close_long" || side === "margin_close_short";

    let amountJpy: number | null = null;
    if (!isClose && last !== null) {
      // 買付・現引は支払い（負）、売却は受取り（正）。CSV上は買付も正の値で出るため符号をそろえる
      amountJpy = side === "buy" || side === "delivery_take" ? -Math.abs(last) : last;
    }

    const base = makeDedupeKey(["sbi", tradeDate, r[2], r[4], r[6], quantity, price, r[3]], 0);
    result.trades.push({
      broker: "sbi",
      accountType: accountType(r[6]),
      assetClass: "jp_stock",
      code: toHalfWidth(r[2]),
      name: toHalfWidth(r[1]),
      tradeDate,
      settleDate: date(r[12]),
      side,
      quantity,
      price,
      currency: "JPY",
      fxRate: null,
      fee,
      amountJpy,
      realizedPnlJpy: isClose ? last : null,
      market: r[3] === "--" ? null : r[3],
      dedupeKey: `${base}#${occ(base)}`,
    });
  }
  return result;
}

/**
 * SBI証券「配当金・分配金」のCSV（DISTRIBUTION_*.csv）。
 * 先頭に集計表があり、「受渡日,口座,商品,銘柄名,数量,金額(税引後・円)」の行から明細が始まる。
 * 銘柄名の列は「学研ホールディングス 9470」のように末尾にコードが付く。
 */
export function parseSbiDividends(rows: string[][]): ParseResult {
  const result: ParseResult = { kind: "sbi_dividends", trades: [], dividends: [], skipped: [] };
  const header = rows.findIndex((r) => r[0] === "受渡日" && r[1] === "口座");
  if (header < 0) throw new Error("SBI配当金の明細見出しが見つかりません");
  const occ = occurrenceCounter();

  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    const payDate = date(r[0]);
    if (!payDate || r.length < 6) continue;
    const product = r[2];
    const isUs = product.startsWith("米国");
    const isMargin = product.includes("信用");
    const nameCell = toHalfWidth(r[3]);
    const m = nameCell.match(/^(.*)\s+(\S+)$/);
    const name = m ? m[1] : nameCell;
    const code = m ? m[2] : null;
    const net = numOr0(r[5]);

    const base = makeDedupeKey(["sbi", payDate, r[1], product, code, r[4], net], 0);
    const dividend: Dividend = {
      broker: "sbi",
      accountType: accountType(r[1]),
      assetClass: isUs ? "us_stock" : "jp_stock",
      code,
      name,
      payDate,
      quantity: num(r[4]),
      gross: null,
      net,
      currency: "JPY",
      netJpy: net,
      taxJpy: null,
      fxRate: null,
      kind: isMargin ? "margin_adjustment" : "dividend",
      dedupeKey: `${base}#${occ(base)}`,
    };
    result.dividends.push(dividend);
  }
  return result;
}

import type { Currency, Dividend, ParseResult, TradeSide } from "./types";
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

function rakutenSide(kind: string, side: string): TradeSide | null {
  if (side === "入庫") return "transfer_in";
  if (side === "出庫") return "transfer_out";
  if (kind === "現引" || side === "現引") return "delivery_take";
  if (kind === "現渡" || side === "現渡") return "delivery_give";
  if (kind === "現物" && side === "買付") return "buy";
  if (kind === "現物" && side === "売付") return "sell";
  if (kind === "信用新規" && side === "買建") return "margin_open_long";
  if (kind === "信用新規" && side === "売建") return "margin_open_short";
  if (kind === "信用返済" && side === "売埋") return "margin_close_long";
  if (kind === "信用返済" && side === "買埋") return "margin_close_short";
  return null;
}

/**
 * 楽天証券「国内株式 取引履歴」のCSV（tradehistory(JP)_*.csv）。
 * 列: 約定日,受渡日,銘柄コード,銘柄名,市場名称,口座区分,取引区分,売買区分,信用区分,弁済期限,
 *     数量［株］,単価［円］,手数料［円］,税金等［円］,諸費用［円］,税区分,受渡金額［円］,
 *     建約定日,建単価［円］,建手数料［円］,建手数料消費税［円］,金利（支払）,金利（受取）,
 *     逆日歩／特別空売り料（支払）,逆日歩（受取）,貸株料,事務管理費（税抜）,名義書換料（税抜）
 */
export function parseRakutenJpTrades(rows: string[][]): ParseResult {
  const result: ParseResult = { kind: "rakuten_jp_trades", trades: [], dividends: [], skipped: [] };
  const header = findHeader(rows, "約定日");
  if (header < 0) throw new Error("楽天証券 国内株式取引履歴の見出し行が見つかりません");
  const occ = occurrenceCounter();

  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    const tradeDate = date(r[0]);
    if (!tradeDate || r.length < 17) continue;
    const side = rakutenSide(r[6], r[7]);
    if (!side) {
      result.skipped.push({ line: i + 1, reason: `未対応の取引区分: ${r[6]} ${r[7]}` });
      continue;
    }
    const quantity = numOr0(r[10]);
    const price = num(r[11]);
    const tradeCost = numOr0(r[12]) + numOr0(r[13]) + numOr0(r[14]);
    const isClose = side === "margin_close_long" || side === "margin_close_short";

    let amountJpy: number | null = null;
    let realizedPnlJpy: number | null = null;
    if (isClose) {
      // 決済損益 = 値幅 × 株数 − 手数料・税金・諸費用。
      // 諸費用には金利・貸株料・管理費などの建玉の費用がまとめて入っている（下の列はその内訳）
      const openPrice = numOr0(r[18]);
      const direction = side === "margin_close_long" ? 1 : -1;
      realizedPnlJpy = Math.round(direction * ((price ?? 0) - openPrice) * quantity - tradeCost);
    } else {
      const settled = num(r[16]);
      if (settled !== null) {
        amountJpy = side === "buy" || side === "delivery_take" ? -Math.abs(settled) : Math.abs(settled);
      }
    }

    const base = makeDedupeKey(["rakuten", tradeDate, r[2], r[6], r[7], r[5], quantity, price], 0);
    result.trades.push({
      broker: "rakuten",
      accountType: accountType(r[5]),
      assetClass: "jp_stock",
      code: toHalfWidth(r[2]),
      name: toHalfWidth(r[3]),
      tradeDate,
      settleDate: date(r[1]),
      side,
      quantity,
      price,
      currency: "JPY",
      fxRate: null,
      fee: tradeCost,
      amountJpy,
      realizedPnlJpy,
      market: r[4] || null,
      dedupeKey: `${base}#${occ(base)}`,
    });
  }
  return result;
}

/**
 * 楽天証券「米国株式 取引履歴」のCSV（tradehistory(US)_*.csv）。
 * 列: 約定日,受渡日,ティッカー,銘柄名,口座,取引区分,売買区分,信用区分,弁済期限,決済通貨,
 *     数量［株］,単価［USドル］,約定代金［USドル］,為替レート,手数料［USドル］,税金［USドル］,
 *     受渡金額［USドル］,受渡金額［円］
 * 円貨決済なら受渡金額［円］、外貨決済なら受渡金額［USドル］だけが入る。
 */
export function parseRakutenUsTrades(rows: string[][]): ParseResult {
  const result: ParseResult = { kind: "rakuten_us_trades", trades: [], dividends: [], skipped: [] };
  const header = findHeader(rows, "約定日");
  if (header < 0) throw new Error("楽天証券 米国株式取引履歴の見出し行が見つかりません");
  const occ = occurrenceCounter();

  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    const tradeDate = date(r[0]);
    if (!tradeDate || r.length < 18) continue;
    const side = rakutenSide(r[5], r[6]);
    if (!side) {
      result.skipped.push({ line: i + 1, reason: `未対応の取引区分: ${r[5]} ${r[6]}` });
      continue;
    }
    const quantity = numOr0(r[10]);
    const price = num(r[11]);
    const fxRate = num(r[13]);
    const fee = Math.round((numOr0(r[14]) + numOr0(r[15])) * 100) / 100;
    const outgoing = side === "buy";

    let amountJpy = num(r[17]);
    const amountUsd = num(r[16]);
    if (amountJpy === null && amountUsd !== null && fxRate !== null) {
      amountJpy = Math.round(amountUsd * fxRate);
    }
    if (amountJpy !== null) amountJpy = outgoing ? -Math.abs(amountJpy) : Math.abs(amountJpy);

    const base = makeDedupeKey(["rakuten", tradeDate, r[2], r[5], r[6], r[4], quantity, price], 0);
    result.trades.push({
      broker: "rakuten",
      accountType: accountType(r[4]),
      assetClass: "us_stock",
      code: r[2],
      name: r[3],
      tradeDate,
      settleDate: date(r[1]),
      side,
      quantity,
      price,
      currency: "USD",
      fxRate,
      fee,
      amountJpy,
      realizedPnlJpy: null,
      market: null,
      dedupeKey: `${base}#${occ(base)}`,
    });
  }
  return result;
}

/**
 * 楽天証券「配当金・分配金・利金一覧」のCSV（dividendlist_*.csv）。
 * 1行目は表題、2行目が見出し。
 * 列: 入金日(受渡日),商品,口座,銘柄コード,銘柄,受取通貨,単価,数量,配当金等合計(税引前),
 *     外国税額[円],為替レート,申告レート,国内税額合計[円],受取金額(税引後)
 */
export function parseRakutenDividends(rows: string[][]): ParseResult {
  const result: ParseResult = { kind: "rakuten_dividends", trades: [], dividends: [], skipped: [] };
  const header = rows.findIndex((r) => r[0]?.startsWith("入金日"));
  if (header < 0) throw new Error("楽天証券 配当金一覧の見出し行が見つかりません");
  const occ = occurrenceCounter();

  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    const payDate = date(r[0]);
    if (!payDate || r.length < 14) continue;
    const product = r[1];
    const currency: Currency = r[5].includes("ドル") ? "USD" : "JPY";
    const fxRate = num(r[10]);
    const net = numOr0(r[13]);
    const netJpy =
      currency === "JPY" ? net : fxRate !== null ? Math.round(net * fxRate * 100) / 100 : null;
    const domesticTax = num(r[12]);
    const foreignTax = num(r[9]);
    const taxJpy =
      domesticTax === null && foreignTax === null ? null : (domesticTax ?? 0) + (foreignTax ?? 0);

    const base = makeDedupeKey(["rakuten", payDate, product, r[2], r[3], r[7], net], 0);
    const dividend: Dividend = {
      broker: "rakuten",
      accountType: accountType(r[2]),
      assetClass: product.startsWith("米国") ? "us_stock" : "jp_stock",
      code: toHalfWidth(r[3]),
      name: toHalfWidth(r[4]),
      payDate,
      quantity: num(r[7]),
      gross: num(r[8]),
      net,
      currency,
      netJpy,
      taxJpy,
      fxRate,
      kind: product.includes("信用") ? "margin_adjustment" : "dividend",
      dedupeKey: `${base}#${occ(base)}`,
    };
    result.dividends.push(dividend);
  }
  return result;
}

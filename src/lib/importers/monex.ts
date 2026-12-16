import type { AssetClass, Dividend, ParseResult, TradeSide } from "./types";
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

function monexStockSide(kind: string): TradeSide | null {
  if (kind === "株式現物買") return "buy";
  if (kind === "株式現物売") return "sell";
  if (kind === "入庫") return "transfer_in";
  if (kind === "出庫") return "transfer_out";
  if (kind.startsWith("現引")) return "delivery_take";
  if (kind.startsWith("現渡")) return "delivery_give";
  if (kind.startsWith("新規") && kind.endsWith("買")) return "margin_open_long";
  if (kind.startsWith("新規") && kind.endsWith("売")) return "margin_open_short";
  if (kind.startsWith("返済") && kind.endsWith("売")) return "margin_close_long";
  if (kind.startsWith("返済") && kind.endsWith("買")) return "margin_close_short";
  return null;
}

function monexFundSide(kind: string): TradeSide | null {
  if (kind.startsWith("再投資")) return "reinvest";
  if (kind === "カード積立" || kind.startsWith("買付") || kind.startsWith("積立")) return "buy";
  if (kind.startsWith("解約") || kind.startsWith("売却")) return "sell";
  return null;
}

/** 入出金など、保有にも配当にも関わらない行。黙って読み飛ばす */
const CASH_ONLY = /入金|出金|振替|税額還付/;

/**
 * マネックス証券「取引履歴」のCSV。株・信用・投信・配当・入出金が1つのファイルに入っている。
 * 列: 銘柄名,銘柄コード,市場名,口座区分,商品区分,取引区分,預り区分,受渡日,約定日,数量,約定価格,為替レート,受渡金額
 *
 * - 「国内株式配当」の受渡金額は税引後。税引前は 数量 × 1株配当（約定価格の列）で求める。
 * - 「信用配当金」の受渡金額は税引前で、直後の「源泉徴収（所得税／地方税）」行が税額。
 * - 投信の約定価格は1万口あたりの基準価額。CSVに協会コードは無い。
 */
export function parseMonexHistory(rows: string[][]): ParseResult {
  const result: ParseResult = { kind: "monex_history", trades: [], dividends: [], skipped: [] };
  const header = findHeader(rows, "銘柄名");
  if (header < 0) throw new Error("マネックス証券 取引履歴の見出し行が見つかりません");
  const occ = occurrenceCounter();
  let lastMarginDividend: Dividend | null = null;

  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 13) continue;
    const settleDate = date(r[7]);
    const tradeDate = date(r[8]) ?? settleDate;
    if (!tradeDate) continue;
    const productType = r[4];
    const kind = r[5];
    const name = toHalfWidth(r[0]);
    const code = r[1] ? toHalfWidth(r[1]) : null;
    const amount = num(r[12]);

    if (productType === "その他") {
      if (kind.startsWith("源泉徴収")) {
        // 直前の信用配当金に税額を付ける
        if (lastMarginDividend && lastMarginDividend.payDate === settleDate && amount !== null) {
          lastMarginDividend.taxJpy = (lastMarginDividend.taxJpy ?? 0) + Math.abs(amount);
          lastMarginDividend.net += amount;
          lastMarginDividend.netJpy = lastMarginDividend.net;
        }
        continue;
      }
      if (kind === "国内株式配当" || kind === "信用配当金") {
        const isMargin = kind === "信用配当金";
        const quantity = num(r[9]);
        const perShare = num(r[10]);
        const value = amount ?? 0;
        const gross = isMargin ? value : quantity !== null && perShare !== null ? Math.round(quantity * perShare) : null;
        const base = makeDedupeKey(["monex", settleDate, kind, code, quantity, value], 0);
        const dividend: Dividend = {
          broker: "monex",
          accountType: accountType(r[3]),
          assetClass: "jp_stock",
          code,
          name,
          payDate: settleDate ?? tradeDate,
          quantity,
          gross,
          net: value,
          currency: "JPY",
          netJpy: value,
          taxJpy: isMargin ? 0 : gross !== null ? gross - value : null,
          fxRate: null,
          kind: isMargin ? "margin_adjustment" : "dividend",
          dedupeKey: "",
        };
        dividend.dedupeKey = `${base}#${occ(base)}`;
        result.dividends.push(dividend);
        lastMarginDividend = isMargin ? dividend : null;
        continue;
      }
      if (!CASH_ONLY.test(kind)) {
        result.skipped.push({ line: i + 1, reason: `未対応の取引区分: ${kind}` });
      }
      continue;
    }

    const isFund = productType === "投信";
    const side = isFund ? monexFundSide(kind) : productType === "株式" ? monexStockSide(kind) : null;
    if (!side) {
      result.skipped.push({ line: i + 1, reason: `未対応の取引区分: ${productType} ${kind}` });
      continue;
    }
    const assetClass: AssetClass = isFund ? "fund" : "jp_stock";
    const quantity = numOr0(r[9]);
    const price = num(r[10]);
    const isClose = side === "margin_close_long" || side === "margin_close_short";

    const base = makeDedupeKey(["monex", tradeDate, code ?? name, kind, r[3], r[6], quantity, price], 0);
    result.trades.push({
      broker: "monex",
      accountType: accountType(r[3]),
      assetClass,
      code,
      name,
      tradeDate,
      settleDate,
      side,
      quantity,
      price,
      currency: "JPY",
      fxRate: num(r[11]),
      fee: 0,
      amountJpy: isClose ? null : amount,
      realizedPnlJpy: isClose ? amount : null,
      market: r[2] || null,
      dedupeKey: `${base}#${occ(base)}`,
    });
  }
  return result;
}

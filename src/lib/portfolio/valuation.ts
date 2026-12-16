import type { Quote } from "@/lib/prices/yahoo";
import { USDJPY, yahooSymbol } from "@/lib/prices/yahoo";
import type { AdjustedHolding } from "./overrides";
import type { MarginPosition } from "./positions";

export interface ValuedHolding extends AdjustedHolding {
  symbol: string | null;
  /** 現在値（原通貨。投信は1万口あたり） */
  price: number | null;
  priceSource: "quote" | "manual" | null;
  marketValueJpy: number | null;
  unrealizedPnlJpy: number | null;
  unrealizedPnlPct: number | null;
  /** 前日比（%） */
  dayChangePct: number | null;
}

export interface ValuedMargin extends MarginPosition {
  symbol: string | null;
  price: number | null;
  unrealizedPnlJpy: number | null;
}

/** 価格を取りに行くシンボルの一覧（為替を含む） */
export function symbolsFor(holdings: AdjustedHolding[], margins: MarginPosition[]): string[] {
  const set = new Set<string>([USDJPY]);
  for (const h of holdings) {
    const s = yahooSymbol(h, h.priceSymbol);
    if (s) set.add(s);
  }
  for (const m of margins) {
    const s = yahooSymbol({ assetClass: "jp_stock", code: m.code });
    if (s) set.add(s);
  }
  return [...set];
}

export function valueHoldings(holdings: AdjustedHolding[], quotes: Record<string, Quote>): ValuedHolding[] {
  const usdJpy = quotes[USDJPY]?.price ?? null;
  return holdings.map((h) => {
    const symbol = yahooSymbol(h, h.priceSymbol);
    const quote = symbol ? quotes[symbol] : undefined;
    const price = h.manualPrice ?? quote?.price ?? null;
    const priceSource = h.manualPrice != null ? "manual" : quote ? "quote" : null;
    const units = h.assetClass === "fund" ? h.quantity / 10000 : h.quantity;
    let marketValueJpy: number | null = null;
    if (price !== null) {
      const local = price * units;
      marketValueJpy = h.currency === "USD" ? (usdJpy !== null ? local * usdJpy : null) : local;
    }
    const unrealizedPnlJpy = marketValueJpy !== null ? marketValueJpy - h.costJpy : null;
    const dayChangePct =
      priceSource === "quote" && quote?.previousClose ? (quote.price / quote.previousClose - 1) * 100 : null;
    return {
      ...h,
      symbol,
      price,
      priceSource,
      marketValueJpy,
      unrealizedPnlJpy,
      unrealizedPnlPct: unrealizedPnlJpy !== null && h.costJpy > 0 ? (unrealizedPnlJpy / h.costJpy) * 100 : null,
      dayChangePct,
    };
  });
}

export function valueMargins(margins: MarginPosition[], quotes: Record<string, Quote>): ValuedMargin[] {
  return margins.map((m) => {
    const symbol = yahooSymbol({ assetClass: "jp_stock", code: m.code });
    const price = symbol ? (quotes[symbol]?.price ?? null) : null;
    const direction = m.direction === "long" ? 1 : -1;
    return {
      ...m,
      symbol,
      price,
      unrealizedPnlJpy: price !== null ? direction * (price * m.quantity - m.openValueJpy) : null,
    };
  });
}

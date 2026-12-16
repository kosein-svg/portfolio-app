import type { AccountType, AssetClass, Broker, Dividend, Trade } from "@/lib/importers/types";
import type { Holding } from "./positions";
import type { ValuedHolding } from "./valuation";

/** 銘柄を証券会社・口座をまたいでまとめるためのキー */
export function securityKey(x: { assetClass: AssetClass; code: string | null; name: string }): string {
  return `${x.assetClass}:${x.code ?? x.name}`;
}

export type AllocationDimension = "assetClass" | "accountType" | "broker";

export interface AllocationSlice {
  key: string;
  valueJpy: number;
  share: number;
}

/**
 * 資産配分。評価額で集計し、現在値の無い銘柄は取得額で代用する（usedCostCount で件数を返す）。
 */
export function allocation(
  holdings: ValuedHolding[],
  by: AllocationDimension,
): { slices: AllocationSlice[]; totalJpy: number; usedCostCount: number } {
  const sums = new Map<string, number>();
  let usedCostCount = 0;
  for (const h of holdings) {
    const value = h.marketValueJpy ?? h.costJpy;
    if (h.marketValueJpy === null) usedCostCount++;
    const key = h[by] as string;
    sums.set(key, (sums.get(key) ?? 0) + value);
  }
  const totalJpy = [...sums.values()].reduce((s, v) => s + v, 0);
  const slices = [...sums.entries()]
    .map(([key, valueJpy]) => ({ key, valueJpy, share: totalJpy > 0 ? valueJpy / totalJpy : 0 }))
    .sort((a, b) => b.valueJpy - a.valueJpy);
  return { slices, totalJpy, usedCostCount };
}

export interface SymbolPnl {
  key: string;
  assetClass: AssetClass;
  code: string | null;
  name: string;
  /** 現在の評価額（保有していなければ0） */
  marketValueJpy: number;
  unrealizedJpy: number;
  realizedCashJpy: number;
  realizedMarginJpy: number;
  dividendsJpy: number;
  totalJpy: number;
  /** 履歴不足で実現損益が不確か */
  incomplete: boolean;
  /** 現在値が無く、含み損益を出せていない */
  missingPrice: boolean;
}

/**
 * 銘柄別損益 = 含み損益 + 現物の実現損益 + 信用の実現損益 + 受取配当（信用の配当落調整金を含む）。
 * 証券会社・口座をまたいで、同じ銘柄は1行にまとめる。
 */
export function pnlBySymbol(
  holdings: ValuedHolding[],
  closedHoldings: Holding[],
  trades: Trade[],
  dividends: Dividend[],
): SymbolPnl[] {
  const rows = new Map<string, SymbolPnl>();
  const rowFor = (x: { assetClass: AssetClass; code: string | null; name: string }) => {
    const key = securityKey(x);
    let r = rows.get(key);
    if (!r) {
      r = {
        key, assetClass: x.assetClass, code: x.code, name: x.name,
        marketValueJpy: 0, unrealizedJpy: 0, realizedCashJpy: 0, realizedMarginJpy: 0, dividendsJpy: 0, totalJpy: 0,
        incomplete: false, missingPrice: false,
      };
      rows.set(key, r);
    }
    return r;
  };

  for (const h of holdings) {
    const r = rowFor(h);
    r.name = h.name;
    r.marketValueJpy += h.marketValueJpy ?? 0;
    r.unrealizedJpy += h.unrealizedPnlJpy ?? 0;
    r.realizedCashJpy += h.realizedPnlJpy;
    r.incomplete ||= h.incomplete;
    r.missingPrice ||= h.unrealizedPnlJpy === null;
  }
  for (const h of closedHoldings) {
    const r = rowFor(h);
    r.realizedCashJpy += h.realizedPnlJpy;
    r.incomplete ||= h.incomplete;
  }
  for (const t of trades) {
    if (t.realizedPnlJpy !== null && (t.side === "margin_close_long" || t.side === "margin_close_short")) {
      rowFor(t).realizedMarginJpy += t.realizedPnlJpy;
    }
  }
  for (const d of dividends) {
    rowFor(d).dividendsJpy += d.netJpy ?? 0;
  }
  for (const r of rows.values()) {
    r.totalJpy = r.unrealizedJpy + r.realizedCashJpy + r.realizedMarginJpy + r.dividendsJpy;
  }
  return [...rows.values()].sort((a, b) => b.totalJpy - a.totalJpy);
}

export interface DividendMonth {
  year: number;
  month: number; // 1-12
  netJpy: number;
}

/** 受取配当（税引後・円）を年月ごとに集計する。信用の配当落調整金は配当に含めない */
export function dividendsByMonth(dividends: Dividend[]): DividendMonth[] {
  const sums = new Map<string, DividendMonth>();
  for (const d of dividends) {
    if (d.kind !== "dividend" || d.netJpy === null) continue;
    const year = Number(d.payDate.slice(0, 4));
    const month = Number(d.payDate.slice(5, 7));
    const key = `${year}-${month}`;
    const m = sums.get(key) ?? { year, month, netJpy: 0 };
    m.netJpy += d.netJpy;
    sums.set(key, m);
  }
  return [...sums.values()].sort((a, b) => a.year - b.year || a.month - b.month);
}

export function dividendsByYear(months: DividendMonth[]): { year: number; netJpy: number }[] {
  const sums = new Map<number, number>();
  for (const m of months) sums.set(m.year, (sums.get(m.year) ?? 0) + m.netJpy);
  return [...sums.entries()].map(([year, netJpy]) => ({ year, netJpy })).sort((a, b) => a.year - b.year);
}

export interface HeatmapCell {
  key: string;
  code: string | null;
  name: string;
  valueJpy: number;
  dayChangePct: number | null;
  unrealizedPct: number | null;
}

/** ヒートマップ用に、同じ銘柄を1マスにまとめる（大きさ＝評価額） */
export function heatmapCells(holdings: ValuedHolding[]): HeatmapCell[] {
  const cells = new Map<string, HeatmapCell & { cost: number; unrealized: number }>();
  for (const h of holdings) {
    if (h.marketValueJpy === null || h.marketValueJpy <= 0) continue;
    const key = securityKey(h);
    const c = cells.get(key) ?? {
      key, code: h.code, name: h.name, valueJpy: 0, dayChangePct: h.dayChangePct, unrealizedPct: null, cost: 0, unrealized: 0,
    };
    c.valueJpy += h.marketValueJpy;
    c.cost += h.costJpy;
    c.unrealized += h.unrealizedPnlJpy ?? 0;
    c.unrealizedPct = c.cost > 0 ? (c.unrealized / c.cost) * 100 : null;
    cells.set(key, c);
  }
  return [...cells.values()]
    .map((c): HeatmapCell => ({ key: c.key, code: c.code, name: c.name, valueJpy: c.valueJpy, dayChangePct: c.dayChangePct, unrealizedPct: c.unrealizedPct }))
    .sort((a, b) => b.valueJpy - a.valueJpy);
}

export type { AccountType, Broker };

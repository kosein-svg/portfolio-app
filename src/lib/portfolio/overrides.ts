import type { AccountType, AssetClass, Broker, Currency } from "@/lib/importers/types";
import type { Holding } from "./positions";

/**
 * 保有の手動補正。取引履歴から計算した保有を、この値で置き換える（無ければ足す）。
 * 履歴より前から持っている銘柄や、計算が証券会社の画面と合わない銘柄に使う。
 */
export interface HoldingOverride {
  broker: Broker;
  accountType: AccountType;
  assetClass: AssetClass;
  code: string | null;
  name: string;
  quantity: number;
  /** 平均取得単価（原通貨。投信は1万口あたり） */
  avgCost: number;
  currency: Currency;
  /** 取得時の為替。米国株で円の取得額を出すのに使う */
  fxRate?: number | null;
  /** 価格取得のシンボル（投信など、自動で決まらないとき） */
  priceSymbol?: string | null;
  /** 手入力の現在値（原通貨）。価格が取れない銘柄用 */
  manualPrice?: number | null;
}

export function overrideKey(o: Pick<HoldingOverride, "broker" | "accountType" | "assetClass" | "code" | "name">): string {
  return `${o.broker}|${o.accountType}|${o.assetClass}:${o.code ?? o.name}`;
}

export interface AdjustedHolding extends Holding {
  overridden: boolean;
  priceSymbol: string | null;
  manualPrice: number | null;
}

/** 計算した保有に手動補正を当てる。数量0の補正は「持っていない」として消す */
export function applyOverrides(holdings: Holding[], overrides: HoldingOverride[]): AdjustedHolding[] {
  const byKey = new Map<string, AdjustedHolding>(
    holdings.map((h) => [h.key, { ...h, overridden: false, priceSymbol: null, manualPrice: null }]),
  );
  for (const o of overrides) {
    const key = overrideKey(o);
    const units = o.assetClass === "fund" ? o.quantity / 10000 : o.quantity;
    const costLocal = o.avgCost * units;
    const costJpy = o.currency === "USD" ? costLocal * (o.fxRate ?? 0) : costLocal;
    const base = byKey.get(key);
    byKey.set(key, {
      key,
      broker: o.broker,
      accountType: o.accountType,
      assetClass: o.assetClass,
      code: o.code,
      name: o.name || base?.name || "",
      currency: o.currency,
      quantity: o.quantity,
      costLocal,
      costJpy: o.currency === "USD" && !o.fxRate && base ? (base.costJpy / (base.costLocal || 1)) * costLocal : costJpy,
      realizedPnlJpy: base?.realizedPnlJpy ?? 0,
      incomplete: false,
      shortfall: 0,
      overridden: true,
      priceSymbol: o.priceSymbol ?? null,
      manualPrice: o.manualPrice ?? null,
    });
  }
  return [...byKey.values()].filter((h) => h.quantity > 0).sort((a, b) => b.costJpy - a.costJpy);
}

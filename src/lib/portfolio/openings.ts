import type { Trade } from "@/lib/importers/types";
import { overrideKey, type HoldingOverride } from "./overrides";

/**
 * 履歴より前の保有（期首残高）。CSVの取引履歴が始まる前から持っていた株数と平均取得単価。
 * 履歴の最初に「入庫」として足すので、その後の売却の実現損益が正しく計算される。
 */
export type OpeningPosition = Omit<HoldingOverride, "priceSymbol" | "manualPrice">;

/** 保存するときのキー。補正（holding_overrides）と同じ表に、この接頭辞を付けて置く */
export const OPENING_PREFIX = "opening|";
export const openingKey = (o: Parameters<typeof overrideKey>[0]) => `${OPENING_PREFIX}${overrideKey(o)}`;

/** どの取引よりも前に処理される日付 */
const OPENING_DATE = "1900-01-01";

export function openingTrades(openings: OpeningPosition[]): Trade[] {
  return openings
    .filter((o) => o.quantity > 0)
    .map((o) => {
      const units = o.assetClass === "fund" ? o.quantity / 10000 : o.quantity;
      const local = o.avgCost * units;
      const jpy = o.currency === "USD" ? local * (o.fxRate ?? 0) : local;
      return {
        broker: o.broker,
        accountType: o.accountType,
        assetClass: o.assetClass,
        code: o.code,
        name: o.name,
        tradeDate: OPENING_DATE,
        settleDate: null,
        side: "transfer_in",
        quantity: o.quantity,
        price: o.avgCost,
        currency: o.currency,
        fxRate: o.fxRate ?? null,
        fee: 0,
        amountJpy: -jpy,
        realizedPnlJpy: null,
        market: null,
        dedupeKey: openingKey(o),
      };
    });
}

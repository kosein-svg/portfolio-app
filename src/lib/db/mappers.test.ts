import { describe, expect, it } from "vitest";
import type { Dividend, Trade } from "@/lib/importers/types";
import type { HoldingOverride } from "@/lib/portfolio/overrides";
import { dividendToRow, overrideToRow, rowToDividend, rowToOverride, rowToTrade, tradeToRow } from "./mappers";

// Postgres の numeric はクライアントに文字列で届くことがあるので、その形でも元に戻ることを確かめる
const asDb = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "number" ? String(v) : v]));

describe("データベースの行との変換", () => {
  it("取引は保存して読み戻すと同じになる", () => {
    const t: Trade = {
      broker: "rakuten", accountType: "nisa_old", assetClass: "us_stock", code: "QQQ", name: "INVESCO QQQ",
      tradeDate: "2020-07-16", settleDate: "2020-07-20", side: "buy", quantity: 1, price: 261.48, currency: "USD",
      fxRate: 107.22, fee: 1.28, amountJpy: -28172, realizedPnlJpy: null, market: null, dedupeKey: "k#0",
    };
    expect(rowToTrade(asDb(tradeToRow(t, 1)))).toEqual(t);
  });

  it("配当は保存して読み戻すと同じになる", () => {
    const d: Dividend = {
      broker: "sbi", accountType: "tokutei", assetClass: "jp_stock", code: "9470", name: "例", payDate: "2026-12-10",
      quantity: 100, gross: null, net: 1156, currency: "JPY", netJpy: 1156, taxJpy: null, fxRate: null,
      kind: "dividend", dedupeKey: "d#0",
    };
    expect(rowToDividend(asDb(dividendToRow(d, null)))).toEqual(d);
  });

  it("補正は保存して読み戻すと同じになる", () => {
    const o: HoldingOverride = {
      broker: "sbi", accountType: "tokutei", assetClass: "jp_stock", code: "4437", name: "GDH", quantity: 1500,
      avgCost: 609, currency: "JPY", fxRate: null, priceSymbol: null, manualPrice: null,
    };
    const row = overrideToRow(o);
    expect(row.holding_key).toBe("sbi|tokutei|jp_stock:4437");
    expect(rowToOverride(asDb(row))).toEqual(o);
  });
});

import { describe, expect, it } from "vitest";
import type { Dividend, Trade } from "@/lib/importers/types";
import { allocation, dividendsByMonth, dividendsByYear, heatmapCells, pnlBySymbol } from "./analytics";
import type { Holding } from "./positions";
import type { ValuedHolding } from "./valuation";

const valued = (h: Partial<ValuedHolding>): ValuedHolding => ({
  key: "k", broker: "sbi", accountType: "tokutei", assetClass: "jp_stock", code: "1111", name: "A", currency: "JPY",
  quantity: 100, costJpy: 100000, costLocal: 100000, realizedPnlJpy: 0, incomplete: false, shortfall: 0, overridden: false,
  priceSymbol: null, manualPrice: null, symbol: "1111.T", price: 1200, priceSource: "quote",
  marketValueJpy: 120000, unrealizedPnlJpy: 20000, unrealizedPnlPct: 20, dayChangePct: 1.5, ...h,
});

const dividend = (d: Partial<Dividend>): Dividend => ({
  broker: "sbi", accountType: "tokutei", assetClass: "jp_stock", code: "1111", name: "A", payDate: "2025-06-30",
  quantity: 100, gross: null, net: 1000, currency: "JPY", netJpy: 1000, taxJpy: null, fxRate: null, kind: "dividend",
  dedupeKey: "d", ...d,
});

describe("資産配分", () => {
  it("評価額で割合を出し、現在値の無い銘柄は取得額で数える", () => {
    const { slices, totalJpy, usedCostCount } = allocation(
      [
        valued({ assetClass: "jp_stock", marketValueJpy: 300000 }),
        valued({ assetClass: "us_stock", marketValueJpy: 100000 }),
        valued({ assetClass: "fund", marketValueJpy: null, costJpy: 100000 }),
      ],
      "assetClass",
    );
    expect(totalJpy).toBe(500000);
    expect(usedCostCount).toBe(1);
    expect(slices.map((s) => [s.key, s.share])).toEqual([
      ["jp_stock", 0.6],
      ["us_stock", 0.2],
      ["fund", 0.2],
    ]);
  });
});

describe("銘柄別損益", () => {
  it("証券会社をまたいで、含み・現物実現・信用実現・配当を合計する", () => {
    const closed: Holding[] = [
      { key: "c", broker: "monex", accountType: "tokutei", assetClass: "jp_stock", code: "2222", name: "B", currency: "JPY",
        quantity: 0, costJpy: 0, costLocal: 0, realizedPnlJpy: -5000, incomplete: false, shortfall: 0 },
    ];
    const trades = [
      { side: "margin_close_long", realizedPnlJpy: 3000, assetClass: "jp_stock", code: "1111", name: "A" },
      { side: "buy", realizedPnlJpy: null, assetClass: "jp_stock", code: "1111", name: "A" },
    ] as Trade[];
    const rows = pnlBySymbol(
      [valued({ broker: "sbi", realizedPnlJpy: 1000 }), valued({ broker: "rakuten", unrealizedPnlJpy: -4000, marketValueJpy: 50000 })],
      closed,
      trades,
      [dividend({}), dividend({ code: "2222", name: "B", netJpy: 700 })],
    );
    const a = rows.find((r) => r.code === "1111")!;
    expect(a).toMatchObject({ unrealizedJpy: 16000, realizedCashJpy: 1000, realizedMarginJpy: 3000, dividendsJpy: 1000, totalJpy: 21000, marketValueJpy: 170000 });
    expect(rows.find((r) => r.code === "2222")!.totalJpy).toBe(-4300);
    expect(rows[0].code).toBe("1111");
  });
});

describe("配当の推移", () => {
  it("年月ごとに合計し、信用の配当落調整金は除く", () => {
    const months = dividendsByMonth([
      dividend({ payDate: "2025-06-30", netJpy: 1000 }),
      dividend({ payDate: "2025-06-10", netJpy: 500 }),
      dividend({ payDate: "2026-03-26", netJpy: 2000 }),
      dividend({ payDate: "2026-03-27", netJpy: -1227, kind: "margin_adjustment" }),
    ]);
    expect(months).toEqual([
      { year: 2025, month: 6, netJpy: 1500 },
      { year: 2026, month: 3, netJpy: 2000 },
    ]);
    expect(dividendsByYear(months)).toEqual([
      { year: 2025, netJpy: 1500 },
      { year: 2026, netJpy: 2000 },
    ]);
  });
});

describe("ヒートマップ", () => {
  it("同じ銘柄を1マスにまとめ、評価額の大きい順に並べる", () => {
    const cells = heatmapCells([
      valued({ broker: "sbi", marketValueJpy: 100000, costJpy: 80000, unrealizedPnlJpy: 20000 }),
      valued({ broker: "rakuten", marketValueJpy: 100000, costJpy: 120000, unrealizedPnlJpy: -20000 }),
      valued({ code: "3333", marketValueJpy: 300000 }),
      valued({ code: "4444", marketValueJpy: null }),
    ]);
    expect(cells.map((c) => [c.code, c.valueJpy])).toEqual([
      ["3333", 300000],
      ["1111", 200000],
    ]);
    expect(cells[1].unrealizedPct).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import type { Trade } from "@/lib/importers/types";
import { openingTrades, type OpeningPosition } from "./openings";
import { buildPortfolio } from "./positions";

// 数値はすべて架空
const trade = (side: Trade["side"], date: string, quantity: number, amountJpy: number): Trade => ({
  broker: "sbi", accountType: "tokutei", assetClass: "jp_stock", code: "1111", name: "テスト工業",
  tradeDate: date, settleDate: null, side, quantity, price: null, currency: "JPY", fxRate: null, fee: 0,
  amountJpy, realizedPnlJpy: null, market: null, dedupeKey: `${side}-${date}`,
});

// 履歴には「100株買って300株売った」しか無い（200株は履歴より前から持っていた）
const trades = [trade("buy", "2025-01-06", 100, -100000), trade("sell", "2025-02-03", 300, 360000)];

describe("履歴より前の保有", () => {
  it("入力が無いと、不足した株数を出し、実現損益は計算しない", () => {
    const p = buildPortfolio(trades, []);
    expect(p.incompleteHoldings).toHaveLength(1);
    expect(p.incompleteHoldings[0].shortfall).toBe(200);
    expect(p.cashRealizedPnlJpy).toBe(0);
    expect(p.warnings).toHaveLength(1);
  });

  it("入力すると最初に入庫として足し、実現損益が出る", () => {
    const opening: OpeningPosition = {
      broker: "sbi", accountType: "tokutei", assetClass: "jp_stock", code: "1111", name: "テスト工業",
      quantity: 200, avgCost: 800, currency: "JPY",
    };
    const p = buildPortfolio([...openingTrades([opening]), ...trades], []);
    expect(p.incompleteHoldings).toHaveLength(0);
    expect(p.warnings).toHaveLength(0);
    // 取得 200×800 + 100,000 = 260,000、売却 360,000 → +100,000
    expect(p.cashRealizedPnlJpy).toBe(100000);
    expect(p.holdings).toHaveLength(0);
  });

  it("米国株は取得時の為替で円にする", () => {
    const [t] = openingTrades([
      { broker: "rakuten", accountType: "tokutei", assetClass: "us_stock", code: "AAA", name: "AAA INC", quantity: 2, avgCost: 50, currency: "USD", fxRate: 150 },
    ]);
    expect(t.amountJpy).toBe(-15000);
    expect(t.side).toBe("transfer_in");
  });
});

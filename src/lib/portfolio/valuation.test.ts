import { describe, expect, it } from "vitest";
import { fetchYahooQuotes, parseChart, USDJPY, yahooSymbol } from "@/lib/prices/yahoo";
import { applyOverrides, type HoldingOverride } from "./overrides";
import type { Holding, MarginPosition } from "./positions";
import { symbolsFor, valueHoldings, valueMargins } from "./valuation";

const holding = (h: Partial<Holding>): Holding => ({
  key: "",
  broker: "rakuten",
  accountType: "tokutei",
  assetClass: "jp_stock",
  code: "4437",
  name: "GDH",
  currency: "JPY",
  quantity: 1000,
  costJpy: 825886,
  costLocal: 825886,
  realizedPnlJpy: 0,
  incomplete: false,
  shortfall: 0,
  ...h,
});

describe("保有の手動補正", () => {
  it("計算と合わない銘柄を、証券会社の画面の値で上書きする", () => {
    const h = holding({ key: "rakuten|tokutei|jp_stock:4437" });
    const o: HoldingOverride = {
      broker: "rakuten", accountType: "tokutei", assetClass: "jp_stock", code: "4437", name: "GDH",
      quantity: 1000, avgCost: 566, currency: "JPY",
    };
    const [adjusted] = applyOverrides([h], [o]);
    expect(adjusted).toMatchObject({ quantity: 1000, costJpy: 566000, overridden: true });
  });

  it("履歴より前から持っている銘柄を足し、数量0の補正で消す", () => {
    const keep = holding({ key: "sbi|tokutei|jp_stock:9984", broker: "sbi", code: "9984" });
    const gone = holding({ key: "rakuten|tokutei|jp_stock:4437" });
    const result = applyOverrides(
      [keep, gone],
      [
        { broker: "sbi", accountType: "tokutei", assetClass: "jp_stock", code: "4437", name: "GDH", quantity: 1500, avgCost: 609, currency: "JPY" },
        { broker: "rakuten", accountType: "tokutei", assetClass: "jp_stock", code: "4437", name: "GDH", quantity: 0, avgCost: 0, currency: "JPY" },
      ],
    );
    expect(result.map((r) => r.key)).toEqual(["sbi|tokutei|jp_stock:4437", "sbi|tokutei|jp_stock:9984"]);
    expect(result[0].costJpy).toBe(913500);
  });
});

describe("評価額と評価損益", () => {
  const quotes = {
    "4437.T": { symbol: "4437.T", price: 598, previousClose: 596, currency: "JPY", asOf: null },
    NET: { symbol: "NET", price: 343.54, previousClose: 311.54, currency: "USD", asOf: null },
    [USDJPY]: { symbol: USDJPY, price: 150, previousClose: 150, currency: "JPY", asOf: null },
  };

  it("日本株・米国株・手入力価格の投信を円で評価する", () => {
    const adjusted = applyOverrides(
      [
        holding({ key: "a", quantity: 1000, costJpy: 566000 }),
        holding({ key: "b", assetClass: "us_stock", code: "NET", currency: "USD", quantity: 2, costJpy: 24224, costLocal: 170.01 }),
      ],
      [
        { broker: "monex", accountType: "nisa_tsumitate", assetClass: "fund", code: null, name: "eMAXIS Slim 例", quantity: 20000, avgCost: 30000, currency: "JPY", manualPrice: 31000 },
      ],
    );
    const [a, b, fund] = valueHoldings(adjusted, quotes).sort((x, y) => x.key.localeCompare(y.key));
    expect(a).toMatchObject({ price: 598, marketValueJpy: 598000, unrealizedPnlJpy: 32000, priceSource: "quote" });
    expect(a.dayChangePct).toBeCloseTo(0.3356, 3);
    expect(b.marketValueJpy).toBeCloseTo(343.54 * 2 * 150, 6);
    expect(fund).toMatchObject({ priceSource: "manual", marketValueJpy: 62000, unrealizedPnlJpy: 2000 });
  });

  it("信用建玉の含み損益は売建なら符号が逆になる", () => {
    const m = (direction: "long" | "short"): MarginPosition => ({
      key: direction, broker: "sbi", code: "4437", name: "GDH", direction, quantity: 100, openValueJpy: 50000, incomplete: false,
    });
    const [long, short] = valueMargins([m("long"), m("short")], quotes);
    expect(long.unrealizedPnlJpy).toBe(9800);
    expect(short.unrealizedPnlJpy).toBe(-9800);
  });

  it("取りに行くシンボルに為替と信用建玉の銘柄が入る", () => {
    const symbols = symbolsFor(applyOverrides([holding({ key: "a" })], []), [
      { key: "m", broker: "sbi", code: "9984", name: "SBG", direction: "long", quantity: 100, openValueJpy: 1, incomplete: false },
    ]);
    expect(symbols.sort()).toEqual(["4437.T", "9984.T", USDJPY].sort());
  });
});

describe("Yahoo!ファイナンスの価格", () => {
  it("シンボルは日本株が「コード.T」、米国株がティッカー、投信は指定時のみ", () => {
    expect(yahooSymbol({ assetClass: "jp_stock", code: "325A" })).toBe("325A.T");
    expect(yahooSymbol({ assetClass: "us_stock", code: "PEP" })).toBe("PEP");
    expect(yahooSymbol({ assetClass: "fund", code: null })).toBeNull();
    expect(yahooSymbol({ assetClass: "fund", code: null }, "0331418A.T")).toBe("0331418A.T");
  });

  it("chart APIの応答から価格と前日終値を取り出す", () => {
    const q = parseChart("7203.T", {
      chart: { result: [{ meta: { regularMarketPrice: 2800, chartPreviousClose: 2750, currency: "JPY", regularMarketTime: 1765872000 } }] },
    });
    expect(q).toMatchObject({ price: 2800, previousClose: 2750, currency: "JPY" });
    expect(parseChart("X", { chart: { result: [], error: { description: "No data" } } })).toBeNull();
  });

  it("取れなかった銘柄は結果に入れない", async () => {
    const fake = (async (url: string) => {
      if (url.includes("BAD")) return new Response("", { status: 404 });
      return Response.json({ chart: { result: [{ meta: { regularMarketPrice: 10 } }] } });
    }) as typeof fetch;
    const quotes = await fetchYahooQuotes(["AAA", "BAD", "AAA"], fake);
    expect(Object.keys(quotes)).toEqual(["AAA"]);
  });
});

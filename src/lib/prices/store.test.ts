import { describe, expect, it } from "vitest";
import { priceDate, quoteToRow, rowToQuote } from "./store";

describe("株価の保存", () => {
  it("日本株と為替は東京、米国株はニューヨークの日付になる", () => {
    // 2026-12-15 21:00 UTC = 東京 12/16 06:00、ニューヨーク 12/15 16:00
    const asOf = "2026-12-15T21:00:00.000Z";
    expect(priceDate({ symbol: "7203.T", asOf })).toBe("2026-12-16");
    expect(priceDate({ symbol: "USDJPY=X", asOf })).toBe("2026-12-16");
    expect(priceDate({ symbol: "AAPL", asOf })).toBe("2026-12-15");
    expect(priceDate({ symbol: "AAPL", asOf: null })).toBeNull();
  });

  it("行と Quote を相互に変換できる（numeric は文字列で返ることがある）", () => {
    const q = { symbol: "AAPL", price: 201.5, previousClose: 199, currency: "USD", asOf: "2026-12-15T21:00:00.000Z" };
    const row = quoteToRow(q);
    expect(rowToQuote({ ...row, price: "201.5", previous_close: "199" })).toEqual(q);
    expect(rowToQuote({ symbol: "X", price: 1, previous_close: null, currency: null, as_of: null }).previousClose).toBeNull();
  });
});

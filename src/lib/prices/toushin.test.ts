import iconv from "iconv-lite";
import { describe, expect, it } from "vitest";
import { fetchQuotes } from "./quotes";
import { priceDate } from "./store";
import { fetchFundQuote, isFundIsin, parseAssociCode, parseNavCsv } from "./toushin";

// 基準価額はすべて架空。並びは投資信託協会のCSVに合わせている
const CSV = [
  "年月日,基準価額(円),純資産総額（百万円）,分配金,決算期",
  "2026年12月11日,35000,13000000,,",
  "2026年12月14日,35200,13100000,,",
  "2026年12月15日,35476,13812927,,",
].join("\r\n");

const HTML = '<a href="/FdsWeb/FDST030000/csv-file-download?isinCd=JP90C000H1T1&amp;associFundCd=0331418A">CSV</a>';

describe("投信の基準価額", () => {
  it("ISIN を見分ける", () => {
    expect(isFundIsin("JP90C000H1T1")).toBe(true);
    expect(isFundIsin("7203.T")).toBe(false);
    expect(isFundIsin("AAPL")).toBe(false);
  });

  it("ページから協会コード、CSVから最新と前日の基準価額を取る", () => {
    expect(parseAssociCode(HTML)).toBe("0331418A");
    const q = parseNavCsv("JP90C000H1T1", CSV)!;
    expect(q).toMatchObject({ price: 35476, previousClose: 35200, currency: "JPY" });
    expect(priceDate(q)).toBe("2026-12-15");
  });

  it("Shift_JIS のCSVを取りに行き、株は Yahoo、投信は協会から取る", async () => {
    const fake = (async (url: string) => {
      if (url.includes("csv-file-download")) return new Response(new Uint8Array(iconv.encode(CSV, "cp932")));
      if (url.includes("FDST030000?isinCd=")) return new Response(HTML);
      if (url.includes("yahoo")) return Response.json({ chart: { result: [{ meta: { regularMarketPrice: 100, chartPreviousClose: 99 } }] } });
      return new Response("", { status: 404 });
    }) as typeof fetch;
    expect((await fetchFundQuote("JP90C000H1T1", fake))?.price).toBe(35476);
    const all = await fetchQuotes(["JP90C000H1T1", "AAPL"], fake);
    expect(Object.keys(all).sort()).toEqual(["AAPL", "JP90C000H1T1"]);
  });

  it("協会コードが見つからなければ null", async () => {
    const fake = (async () => new Response("<html></html>")) as typeof fetch;
    expect(await fetchFundQuote("JP90C000XXXX", fake)).toBeNull();
  });
});

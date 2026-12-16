import { fetchYahooQuotes } from "@/lib/prices/yahoo";

const MAX_SYMBOLS = 200;
const SYMBOL = /^[A-Za-z0-9.^=-]{1,20}$/;

/** GET /api/prices?symbols=7203.T,AAPL,USDJPY=X → { quotes: { [symbol]: Quote } } */
export async function GET(request: Request) {
  const param = new URL(request.url).searchParams.get("symbols") ?? "";
  const symbols = param
    .split(",")
    .map((s) => s.trim())
    .filter((s) => SYMBOL.test(s))
    .slice(0, MAX_SYMBOLS);
  if (symbols.length === 0) {
    return Response.json({ error: "symbols を指定してください" }, { status: 400 });
  }
  const quotes = await fetchYahooQuotes(symbols);
  return Response.json({ quotes, missing: symbols.filter((s) => !quotes[s]) });
}

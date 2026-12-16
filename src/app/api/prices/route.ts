import { saveQuotes } from "@/lib/prices/store";
import { fetchYahooQuotes } from "@/lib/prices/yahoo";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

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
  if (isSupabaseConfigured) {
    // 次に画面を開いたときと毎日の自動更新のために保存する。失敗しても価格は返す
    try {
      await saveQuotes(await createClient(), Object.values(quotes));
    } catch (e) {
      console.error(e);
    }
  }
  return Response.json({ quotes, missing: symbols.filter((s) => !quotes[s]) });
}

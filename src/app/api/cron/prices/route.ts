import { createAdminClient } from "@/lib/supabase/admin";
import { loadQuotes, saveQuotes } from "@/lib/prices/store";
import { fetchQuotes } from "@/lib/prices/quotes";
import { USDJPY } from "@/lib/prices/yahoo";

/**
 * 毎日の株価更新（Vercel Cron から呼ばれる）。
 * 「価格を更新」で一度でも取った銘柄（quotes にある銘柄）の価格を取り直して保存する。
 * Vercel は CRON_SECRET を設定すると Authorization: Bearer <CRON_SECRET> を付けて呼ぶ。
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const supabase = createAdminClient();
  const symbols = [...new Set([USDJPY, ...Object.keys(await loadQuotes(supabase))])];
  const quotes = await fetchQuotes(symbols);
  await saveQuotes(supabase, Object.values(quotes));
  const missing = symbols.filter((s) => !quotes[s]);
  return Response.json({ updated: Object.keys(quotes).length, missing });
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { isFundIsin } from "./toushin";
import type { Quote } from "./yahoo";

/** 価格の日付。日本株と為替は東京、それ以外はニューヨークの日付にする */
export function priceDate(q: Pick<Quote, "symbol" | "asOf">): string | null {
  if (!q.asOf) return null;
  const tokyo = q.symbol.endsWith(".T") || q.symbol.endsWith("=X") || isFundIsin(q.symbol);
  const tz = tokyo ? "Asia/Tokyo" : "America/New_York";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(q.asOf),
  );
}

export function quoteToRow(q: Quote) {
  return {
    symbol: q.symbol,
    price: q.price,
    previous_close: q.previousClose,
    currency: q.currency,
    as_of: q.asOf,
    updated_at: new Date().toISOString(),
  };
}

export function rowToQuote(r: Record<string, unknown>): Quote {
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    symbol: String(r.symbol),
    price: Number(r.price),
    previousClose: n(r.previous_close),
    currency: (r.currency as string | null) ?? null,
    asOf: (r.as_of as string | null) ?? null,
  };
}

/** 最新価格（quotes）と日々の終値（prices）を保存する */
export async function saveQuotes(supabase: SupabaseClient, quotes: Quote[]): Promise<void> {
  if (quotes.length === 0) return;
  const { error } = await supabase.from("quotes").upsert(quotes.map(quoteToRow), { onConflict: "symbol" });
  if (error) throw new Error(`株価の保存に失敗しました: ${error.message}`);
  const daily = quotes
    .map((q) => ({ symbol: q.symbol, price_date: priceDate(q), close: q.price, source: "yahoo" }))
    .filter((r) => r.price_date !== null);
  const { error: e2 } = await supabase.from("prices").upsert(daily, { onConflict: "symbol,price_date" });
  if (e2) throw new Error(`終値の保存に失敗しました: ${e2.message}`);
}

export async function loadQuotes(supabase: SupabaseClient): Promise<Record<string, Quote>> {
  const { data, error } = await supabase.from("quotes").select("*").limit(1000);
  if (error) throw new Error(`株価の読み込みに失敗しました: ${error.message}`);
  return Object.fromEntries(data.map((r) => [String(r.symbol), rowToQuote(r)]));
}

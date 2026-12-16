import { fetchFundQuote, isFundIsin } from "./toushin";
import { fetchYahooQuotes, type Quote } from "./yahoo";

/** 投信（ISIN）は投資信託協会、それ以外は Yahoo!ファイナンスから取る */
export async function fetchQuotes(symbols: string[], fetchImpl: typeof fetch = fetch): Promise<Record<string, Quote>> {
  const unique = [...new Set(symbols)];
  const funds = unique.filter(isFundIsin);
  const [yahoo, fundQuotes] = await Promise.all([
    fetchYahooQuotes(unique.filter((s) => !isFundIsin(s)), fetchImpl),
    Promise.all(funds.map((s) => fetchFundQuote(s, fetchImpl))),
  ]);
  const out = { ...yahoo };
  fundQuotes.forEach((q) => {
    if (q) out[q.symbol] = q;
  });
  return out;
}

import type { AssetClass } from "@/lib/importers/types";

export interface Quote {
  symbol: string;
  price: number;
  previousClose: number | null;
  currency: string | null;
  /** 価格の時刻（ISO 8601） */
  asOf: string | null;
}

/** 為替（米ドル/円）のシンボル */
export const USDJPY = "USDJPY=X";

/**
 * 銘柄から Yahoo!ファイナンスのシンボルを作る。
 * 日本株は「証券コード.T」、米国株はティッカーそのまま。
 * 投信はシンボルが一定しないため、補正画面で指定されたものだけを使う。
 */
export function yahooSymbol(asset: { assetClass: AssetClass; code: string | null }, override?: string | null): string | null {
  if (override) return override;
  if (!asset.code) return null;
  if (asset.assetClass === "jp_stock") return `${asset.code}.T`;
  if (asset.assetClass === "us_stock") return asset.code;
  return null;
}

interface ChartResponse {
  chart?: {
    result?: {
      meta?: {
        symbol?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        currency?: string;
        regularMarketTime?: number;
      };
    }[];
    error?: { description?: string } | null;
  };
}

/** Yahoo!ファイナンスの chart API の応答から価格を取り出す */
export function parseChart(symbol: string, body: ChartResponse): Quote | null {
  const meta = body.chart?.result?.[0]?.meta;
  if (!meta || typeof meta.regularMarketPrice !== "number") return null;
  return {
    symbol,
    price: meta.regularMarketPrice,
    previousClose: meta.chartPreviousClose ?? meta.previousClose ?? null,
    currency: meta.currency ?? null,
    asOf: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
  };
}

/**
 * 1銘柄の最新価格を取る。公式に公開されたAPIではないため、失敗したら null を返し、
 * 画面側は手入力の価格にフォールバックする。
 */
export async function fetchYahooQuote(symbol: string, fetchImpl: typeof fetch = fetch): Promise<Quote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  try {
    const res = await fetchImpl(url, { headers: { "User-Agent": "Mozilla/5.0 (portfolio-app)" } });
    if (!res.ok) return null;
    return parseChart(symbol, (await res.json()) as ChartResponse);
  } catch {
    return null;
  }
}

/** 複数銘柄の価格を、同時に数件ずつ取る */
export async function fetchYahooQuotes(
  symbols: string[],
  fetchImpl: typeof fetch = fetch,
  concurrency = 4,
): Promise<Record<string, Quote>> {
  const out: Record<string, Quote> = {};
  const queue = [...new Set(symbols)];
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let s = queue.shift(); s !== undefined; s = queue.shift()) {
      const q = await fetchYahooQuote(s, fetchImpl);
      if (q) out[s] = q;
    }
  });
  await Promise.all(workers);
  return out;
}

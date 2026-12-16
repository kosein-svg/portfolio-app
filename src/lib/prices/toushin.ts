import { decodeCsv } from "@/lib/importers/util";
import type { Quote } from "./yahoo";

/**
 * 投資信託協会「投信総合検索ライブラリー」から基準価額を取る（無料・ログイン不要）。
 * ISIN のページに協会コードが載っているので、それを取り出してから基準価額のCSVを読む。
 */
const BASE = "https://toushin-lib.fwg.ne.jp/FdsWeb/FDST030000";

/** 日本の投信の ISIN（例: JP90C000H1T1）か */
export const isFundIsin = (s: string) => /^JP[0-9A-Z]{10}$/.test(s);

/** ページの HTML から協会コード（例: 0331418A）を取り出す */
export function parseAssociCode(html: string): string | null {
  return html.match(/associFundCd=([0-9A-Z]{8})/)?.[1] ?? null;
}

/**
 * 基準価額CSV（Shift_JIS、見出し「年月日,基準価額(円),…」、日付「2026年12月15日」）から
 * 最新と前日の基準価額を取る。基準価額は1万口あたりの円。
 */
export function parseNavCsv(isin: string, text: string): Quote | null {
  const rows: { date: string; nav: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [d, v] = line.split(",");
    const m = d?.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
    const nav = Number(v);
    if (!m || !v || !Number.isFinite(nav)) continue;
    rows.push({ date: `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, nav });
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const last = rows[rows.length - 1];
  return {
    symbol: isin,
    price: last.nav,
    previousClose: rows.length > 1 ? rows[rows.length - 2].nav : null,
    currency: "JPY",
    // 基準価額はその日の15時（日本時間）時点の値
    asOf: `${last.date}T06:00:00.000Z`,
  };
}

export async function fetchFundQuote(isin: string, fetchImpl: typeof fetch = fetch): Promise<Quote | null> {
  const headers = { "User-Agent": "Mozilla/5.0 (portfolio-app)" };
  try {
    const page = await fetchImpl(`${BASE}?isinCd=${isin}`, { headers });
    if (!page.ok) return null;
    const code = parseAssociCode(await page.text());
    if (!code) return null;
    const csv = await fetchImpl(`${BASE}/csv-file-download?isinCd=${isin}&associFundCd=${code}`, { headers });
    if (!csv.ok) return null;
    return parseNavCsv(isin, decodeCsv(new Uint8Array(await csv.arrayBuffer())));
  } catch {
    return null;
  }
}

import "server-only";
import type { Dividend, Trade } from "@/lib/importers/types";
import { OPENING_PREFIX, type OpeningPosition } from "@/lib/portfolio/openings";
import type { HoldingOverride } from "@/lib/portfolio/overrides";
import { loadQuotes } from "@/lib/prices/store";
import type { Quote } from "@/lib/prices/yahoo";
import { createClient } from "@/lib/supabase/server";
import { rowToDividend, rowToOverride, rowToTrade } from "./mappers";

// Supabase は1回の取得が既定で1,000行までなので、範囲を区切って全件読む
const PAGE = 1000;

type Client = Awaited<ReturnType<typeof createClient>>;

/** 1ページ目で件数を知り、残りのページはまとめて同時に取る */
async function fetchAll(supabase: Client, table: string, orderBy: string): Promise<Record<string, unknown>[]> {
  const page = (from: number, count = false) =>
    supabase
      .from(table)
      .select("*", count ? { count: "exact" } : undefined)
      .order(orderBy)
      .order("id")
      .range(from, from + PAGE - 1)
      .then(({ data, error, count: total }) => {
        if (error) throw new Error(`${table} の読み込みに失敗しました: ${error.message}`);
        return { data, total };
      });
  const first = await page(0, true);
  const total = first.total ?? first.data.length;
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, Math.ceil(total / PAGE) - 1) }, (_, i) => page((i + 1) * PAGE)),
  );
  return [first.data, ...rest.map((r) => r.data)].flat();
}

export interface SavedData {
  trades: Trade[];
  dividends: Dividend[];
  overrides: HoldingOverride[];
  /** 履歴より前の保有（期首残高） */
  openings: OpeningPosition[];
  /** 保存済みの最新株価（毎日の自動更新か「価格を更新」で保存されたもの） */
  quotes: Record<string, Quote>;
}

const isOpening = (r: Record<string, unknown>) => String(r.holding_key).startsWith(OPENING_PREFIX);

export async function loadSavedData(): Promise<SavedData> {
  const supabase = await createClient();
  const [trades, dividends, overrides, quotes] = await Promise.all([
    fetchAll(supabase, "trades", "trade_date"),
    fetchAll(supabase, "dividends", "pay_date"),
    fetchAll(supabase, "holding_overrides", "updated_at"),
    // 0003_quotes.sql をまだ実行していなくても画面は出す
    loadQuotes(supabase).catch(() => ({})),
  ]);
  return {
    trades: trades.map(rowToTrade),
    dividends: dividends.map(rowToDividend),
    overrides: overrides.filter((r) => !isOpening(r)).map(rowToOverride),
    openings: overrides.filter(isOpening).map(rowToOverride),
    quotes,
  };
}

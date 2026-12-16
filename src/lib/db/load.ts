import "server-only";
import type { Dividend, Trade } from "@/lib/importers/types";
import type { HoldingOverride } from "@/lib/portfolio/overrides";
import { createClient } from "@/lib/supabase/server";
import { rowToDividend, rowToOverride, rowToTrade } from "./mappers";

// Supabase は1回の取得が既定で1,000行までなので、範囲を区切って全件読む
const PAGE = 1000;

async function fetchAll(table: string, orderBy: string): Promise<Record<string, unknown>[]> {
  const supabase = await createClient();
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order(orderBy)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${table} の読み込みに失敗しました: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

export interface SavedData {
  trades: Trade[];
  dividends: Dividend[];
  overrides: HoldingOverride[];
}

export async function loadSavedData(): Promise<SavedData> {
  const [trades, dividends, overrides] = await Promise.all([
    fetchAll("trades", "trade_date"),
    fetchAll("dividends", "pay_date"),
    fetchAll("holding_overrides", "updated_at"),
  ]);
  return {
    trades: trades.map(rowToTrade),
    dividends: dividends.map(rowToDividend),
    overrides: overrides.map(rowToOverride),
  };
}

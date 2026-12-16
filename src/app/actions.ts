"use server";

import { revalidatePath } from "next/cache";
import { dividendToRow, overrideToRow, tradeToRow } from "@/lib/db/mappers";
import type { Dividend, FileKind, Trade } from "@/lib/importers/types";
import { openingKey, type OpeningPosition } from "@/lib/portfolio/openings";
import { overrideKey, type HoldingOverride } from "@/lib/portfolio/overrides";
import { createClient, currentUserId } from "@/lib/supabase/server";

async function requireUser() {
  const userId = await currentUserId();
  if (!userId) throw new Error("ログインしてください");
  return { supabase: await createClient(), userId };
}

/** 取り込み1回分の記録を作る。続けて saveRows で中身を少しずつ送る */
export async function createImportBatch(fileName: string, kind: FileKind): Promise<number> {
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase
    .from("import_batches")
    .insert({ user_id: userId, file_kind: kind, file_name: fileName })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "取り込みの記録を作れませんでした");
  return data.id as number;
}

/**
 * 取引と配当を保存する。重複キーが同じ行は保存済みとして読み飛ばし、新しく入った件数を返す。
 * 1回の送信量を抑えるため、呼び出し側で1,000件ずつに分けて呼ぶ。
 */
export async function saveRows(
  batchId: number,
  trades: Trade[],
  dividends: Dividend[],
): Promise<{ newTrades: number; newDividends: number }> {
  const { supabase, userId } = await requireUser();
  let newTrades = 0;
  let newDividends = 0;
  if (trades.length > 0) {
    const res = await supabase
      .from("trades")
      .upsert(trades.map((t) => ({ ...tradeToRow(t, batchId), user_id: userId })), {
        onConflict: "user_id,dedupe_key",
        ignoreDuplicates: true,
      })
      .select("id");
    if (res.error) throw new Error(res.error.message);
    newTrades = res.data.length;
  }
  if (dividends.length > 0) {
    const res = await supabase
      .from("dividends")
      .upsert(dividends.map((d) => ({ ...dividendToRow(d, batchId), user_id: userId })), {
        onConflict: "user_id,dedupe_key",
        ignoreDuplicates: true,
      })
      .select("id");
    if (res.error) throw new Error(res.error.message);
    newDividends = res.data.length;
  }
  if (newTrades || newDividends) {
    const { data } = await supabase.from("import_batches").select("trade_count,dividend_count").eq("id", batchId).single();
    await supabase
      .from("import_batches")
      .update({
        trade_count: (data?.trade_count ?? 0) + newTrades,
        dividend_count: (data?.dividend_count ?? 0) + newDividends,
      })
      .eq("id", batchId);
  }
  return { newTrades, newDividends };
}

/** 保存が終わったら一覧を読み直す */
export async function refreshSaved(): Promise<void> {
  revalidatePath("/");
}

export async function saveOverride(o: HoldingOverride): Promise<void> {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase
    .from("holding_overrides")
    .upsert({ ...overrideToRow(o), user_id: userId }, { onConflict: "user_id,holding_key" });
  if (error) throw new Error(error.message);
  revalidatePath("/");
}

export async function deleteOverride(o: HoldingOverride): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("holding_overrides").delete().eq("holding_key", overrideKey(o));
  if (error) throw new Error(error.message);
  revalidatePath("/");
}

export async function saveOpening(o: OpeningPosition): Promise<void> {
  const { supabase, userId } = await requireUser();
  const row = { ...overrideToRow({ ...o, priceSymbol: null, manualPrice: null }), holding_key: openingKey(o), user_id: userId };
  const { error } = await supabase.from("holding_overrides").upsert(row, { onConflict: "user_id,holding_key" });
  if (error) throw new Error(error.message);
  revalidatePath("/");
}

export async function deleteOpening(o: OpeningPosition): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("holding_overrides").delete().eq("holding_key", openingKey(o));
  if (error) throw new Error(error.message);
  revalidatePath("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/");
}

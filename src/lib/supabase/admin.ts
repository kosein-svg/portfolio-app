import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./config";

/**
 * 秘密鍵（secret key）で接続するクライアント。ログインしていない処理（毎日の株価更新）だけで使う。
 * RLS を通らないので、ユーザーのデータには触らないこと。
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !key) throw new Error("SUPABASE_SECRET_KEY が設定されていません");
  return createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

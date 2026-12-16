/** Supabase の接続設定。未設定ならアプリはログイン無し・保存無しの「ローカルモード」で動く */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const isSupabaseConfigured = supabaseUrl !== "" && supabaseKey !== "";

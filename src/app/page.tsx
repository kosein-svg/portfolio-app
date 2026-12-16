import { connection } from "next/server";
import { Suspense } from "react";
import { loadSavedData } from "@/lib/db/load";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signOut } from "./actions";
import { ImportWorkbench } from "./import-workbench";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <h1 className="text-2xl font-semibold">ポートフォリオ</h1>
      {isSupabaseConfigured ? (
        <Suspense fallback={<p className="mt-2 text-sm text-neutral-500">保存済みのデータを読み込み中…</p>}>
          <SavedPortfolio />
        </Suspense>
      ) : (
        <>
          <p className="mt-2 text-sm text-neutral-500">
            SBI・楽天・マネックスの取引履歴と配当金のCSVを選ぶと、保有銘柄と損益を計算します。データベース未設定のため、ファイルはブラウザの中だけで読み、保存しません。
          </p>
          <ImportWorkbench saved={null} />
        </>
      )}
    </main>
  );
}

async function SavedPortfolio() {
  // ログイン中の本人のデータなので、毎回リクエスト時に読む（事前レンダリングしない）
  await connection();
  const saved = await loadSavedData();
  return (
    <>
      <div className="mt-2 flex items-baseline justify-between gap-4 text-sm text-neutral-500">
        <p>
          保存済み: 取引 {saved.trades.length.toLocaleString("ja-JP")} 件・配当 {saved.dividends.length.toLocaleString("ja-JP")} 件。新しいCSVを選ぶと、まだ無い行だけを保存します。
        </p>
        <form action={signOut}>
          <button className="hover:underline">ログアウト</button>
        </form>
      </div>
      <ImportWorkbench saved={saved} />
    </>
  );
}

import { ImportWorkbench } from "./import-workbench";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <h1 className="text-2xl font-semibold">ポートフォリオ</h1>
      <p className="mt-2 text-sm text-neutral-500">
        SBI・楽天・マネックスの取引履歴と配当金のCSVを選ぶと、保有銘柄と損益を計算します。ファイルはブラウザの中だけで読み、どこにも送りません。
      </p>
      <ImportWorkbench />
    </main>
  );
}

import { Suspense } from "react";
import { LoginForm } from "./login-form";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto w-full max-w-sm px-6 py-24">
      <h1 className="text-2xl font-semibold">ポートフォリオ</h1>
      <p className="mt-2 text-sm text-neutral-500">登録済みのメールアドレスに、ログイン用のリンクを送ります。</p>
      <Suspense>
        <LinkError searchParams={searchParams} />
      </Suspense>
      <LoginForm />
    </main>
  );
}

async function LinkError({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error } = await searchParams;
  if (!error) return null;
  return <p className="mt-4 text-sm text-red-600">リンクが無効か期限切れです。もう一度送ってください。</p>;
}

"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  return (
    <form
      className="mt-6 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        const { error } = await createClient().auth.signInWithOtp({
          email,
          // 自分専用なので、未登録のアドレスではアカウントを作らない
          options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/auth/callback` },
        });
        if (error) {
          setState("error");
          setMessage(error.message);
        } else {
          setState("sent");
        }
      }}
    >
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="メールアドレス"
        className="w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
      />
      <button
        type="submit"
        disabled={state === "sending"}
        className="w-full rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900"
      >
        {state === "sending" ? "送信中…" : "ログインリンクを送る"}
      </button>
      {state === "sent" && <p className="text-sm text-neutral-600">メールを送りました。届いたリンクを、このブラウザで開いてください。</p>}
      {state === "error" && <p className="text-sm text-red-600">送れませんでした: {message}</p>}
    </form>
  );
}

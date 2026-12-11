
"use client";

import { createClient } from "@/lib/supabase/client";

export default function Home() {
  const handleGoogleLogin = async () => {
    const supabase = createClient();

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    if (error) {
      alert(error.message);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-lg">
        <div className="mb-5 text-4xl">✧</div>

        <h1 className="text-2xl font-bold text-slate-900">
          Research Assistant
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Sign in to access your personal research workspace.
        </p>

        <button
          onClick={handleGoogleLogin}
          className="mt-8 flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 px-5 py-3 font-medium text-slate-700 hover:bg-slate-50"
        >
          <span className="text-xl font-bold">G</span>
          Continue with Google
        </button>

        <p className="mt-6 text-xs text-slate-400">
          Secure authentication powered by Supabase.
        </p>
      </div>
    </main>
  );
}

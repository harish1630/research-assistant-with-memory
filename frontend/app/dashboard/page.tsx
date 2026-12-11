
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function DashboardContent() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-xl rounded-2xl bg-white p-8 text-center shadow-lg">
        <div className="mb-4 text-4xl">✧</div>
        <h1 className="text-2xl font-bold text-slate-900">
          Welcome to Research Assistant!
        </h1>
        <p className="mt-3 text-slate-600">
          Google authentication successful.
        </p>
        <div className="mt-6 rounded-xl bg-slate-50 p-4 text-left">
          <p className="text-xs font-semibold uppercase text-slate-400">
            Signed-in account
          </p>
          <p className="mt-2 font-medium text-slate-800">
            {user.email}
          </p>
        </div>
      </div>
    </main>
  );
}

export default function Dashboard() {
  return (
    <Suspense fallback={<p className="p-8 text-center">Loading dashboard...</p>}>
      <DashboardContent />
    </Suspense>
  );
}

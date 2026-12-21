import type { ReactNode } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import DashboardSidebar from "./sidebar";
import { createClient } from "@/lib/supabase/server";
import { ProjectWorkspaceProvider } from "@/lib/projects";
import ActivityTracker from "./activity-tracker";

export const instant = false;

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Authentication depends on request cookies and current token expiry. Keep
  // that work out of the prerendered shell.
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
    <main className="dashboard-shell flex min-h-screen bg-slate-50 text-slate-900">
      <ProjectWorkspaceProvider>
        <ActivityTracker />
        <DashboardSidebar />
        <section className="min-w-0 flex-1 p-6 md:p-12">
          {children}
        </section>
      </ProjectWorkspaceProvider>
    </main>
  );
}

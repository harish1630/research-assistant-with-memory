"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const navigation = [
  { href: "/dashboard", label: "Overview", icon: "◈" },
  { href: "/dashboard/sources", label: "My Sources", icon: "▤" },
  { href: "/dashboard/history", label: "Research History", icon: "◷" },
];

type Account = { name: string; email: string };

export default function DashboardSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [account, setAccount] = useState<Account>({ name: "Your profile", email: "" });
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void createClient().auth.getUser().then(({ data }) => {
      if (!active || !data.user) return;
      const email = data.user.email ?? "";
      const metadataName = data.user.user_metadata?.full_name ?? data.user.user_metadata?.name;
      setAccount({
        name: typeof metadataName === "string" && metadataName ? metadataName : email.split("@")[0] || "Your profile",
        email,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  };

  const initials = account.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "P";

  return (
    <aside className="flex w-44 shrink-0 flex-col border-r border-slate-200 bg-white p-3 sm:w-64 sm:p-6">
      <Link href="/dashboard" className="text-xl font-bold">✧ Research AI</Link>
      <nav aria-label="Workspace" className="mt-10 space-y-3 text-sm">
        {navigation.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`block rounded-lg px-3 py-3 sm:px-4 ${
                active
                  ? "bg-indigo-50 font-semibold text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span className="mr-2" aria-hidden="true">{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="relative mt-auto border-t border-slate-200 pt-4">
        {menuOpen && (
          <section
            aria-label="Profile menu"
            className="absolute bottom-[calc(100%+0.75rem)] left-0 z-20 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-white/10 bg-[#252525] p-3 text-white shadow-2xl"
          >
            <div className="flex items-center gap-3 px-2 py-2">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-orange-600 text-xs font-semibold">
                {initials}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{account.name}</span>
                <span className="block truncate text-xs text-white/60">{account.email || "Free plan"}</span>
              </span>
              <span className="text-sm text-white/50" aria-hidden="true">›</span>
            </div>
            <div className="my-2 border-t border-white/15" />
            <button type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-white/10" onClick={() => setMenuOpen(false)}>
              <span aria-hidden="true">✧</span><span>Try Plus free</span>
            </button>
            <button type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-white/10" onClick={() => setMenuOpen(false)}>
              <span aria-hidden="true">◷</span><span>Personalization</span>
            </button>
            <button type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-white/10" onClick={() => setMenuOpen(false)}>
              <span aria-hidden="true">◎</span><span>Profile</span>
            </button>
            <button type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-white/10" onClick={() => setMenuOpen(false)}>
              <span aria-hidden="true">⚙</span><span>Settings</span>
            </button>
            <div className="my-2 border-t border-white/15" />
            <button type="button" onClick={() => setMenuOpen(false)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-white/10">
              <span aria-hidden="true">◉</span><span>Help</span><span className="ml-auto text-white/50">›</span>
            </button>
            <button type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-white/10">
              <span aria-hidden="true">↪</span><span>Log out</span>
            </button>
          </section>
        )}

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="true"
          aria-label={`Open profile menu for ${account.name}`}
          onClick={() => setMenuOpen((open) => !open)}
          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-100"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-orange-600 text-xs font-semibold text-white">{initials}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-800">{account.name}</span>
            <span className="block text-xs text-slate-500">Free</span>
          </span>
          <span className="text-slate-400" aria-hidden="true">⌃</span>
        </button>
      </div>
    </aside>
  );
}

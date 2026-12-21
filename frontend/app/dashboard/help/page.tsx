"use client";

import Link from "next/link";
import { useState } from "react";
import { downloadSessionPdf } from "@/lib/api";
import { useProjectWorkspace } from "@/lib/projects";

const helpItems = [
  { icon: "ⓘ", title: "Help center", detail: "Find answers about your research workspace.", href: "#help-center" },
  { icon: "♧", title: "Privacy center", detail: "Review your account and profile settings.", href: "/dashboard/settings" },
  { icon: "✎", title: "Release notes", detail: "See what is available in this workspace.", href: "#release-notes" },
  { icon: "⇩", title: "Download PDF", detail: "Export your saved research history as a PDF.", action: "pdf" },
  { icon: "⌨", title: "Keyboard shortcuts", detail: "Use Tab to move between controls and Enter to activate them.", href: "#shortcuts" },
  { icon: "▤", title: "Terms of Service", detail: "Account and workspace usage information.", href: "#terms" },
  { icon: "ⓘ", title: "Privacy Policy", detail: "How account data is separated in this workspace.", href: "#privacy" },
  { icon: "⚑", title: "Report a bug", detail: "Send a problem report to your project maintainer.", href: "#report" },
];

export default function HelpPage() {
  const { activeProject } = useProjectWorkspace();
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const downloadPdf = async () => {
    setError("");
    setDownloading(true);
    try {
      if (!activeProject?.id) throw new Error("Select a project before exporting.");
      await downloadSessionPdf(activeProject.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "PDF download failed.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard" className="text-sm text-slate-500 hover:text-indigo-600">Workspace / Help</Link>
      <h1 className="mt-3 text-3xl font-semibold">Help</h1>
      <p className="mt-2 text-slate-600">Support and useful actions for your research workspace.</p>

      <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {helpItems.map((item) => item.action === "pdf" ? (
          <button key={item.title} type="button" onClick={downloadPdf} disabled={downloading || !activeProject} className="flex w-full items-center gap-4 border-b border-slate-100 px-5 py-4 text-left last:border-0 hover:bg-slate-50 disabled:opacity-60">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-lg text-indigo-700">{item.icon}</span>
            <span className="min-w-0 flex-1"><strong className="block text-sm">{downloading ? "Preparing PDF…" : item.title}</strong><small className="mt-1 block text-slate-500">{item.detail}</small></span>
            <span aria-hidden="true" className="text-slate-400">↓</span>
          </button>
        ) : (
          <a key={item.title} href={item.href} className="flex items-center gap-4 border-b border-slate-100 px-5 py-4 last:border-0 hover:bg-slate-50">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-lg text-slate-700">{item.icon}</span>
            <span className="min-w-0 flex-1"><strong className="block text-sm">{item.title}</strong><small className="mt-1 block text-slate-500">{item.detail}</small></span>
            <span aria-hidden="true" className="text-slate-400">›</span>
          </a>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}

      <section id="help-center" className="mt-10 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold">Help center</h2>
        <div className="mt-4 space-y-4 text-sm text-slate-600">
          <div><h3 className="font-medium text-slate-900">Where are my sources and history?</h3><p className="mt-1">They are available in My Sources and Research History while you are signed into this account.</p></div>
          <div><h3 className="font-medium text-slate-900">How do I save a copy of my research?</h3><p className="mt-1">Choose Download PDF above to export your saved research history.</p></div>
          <div><h3 className="font-medium text-slate-900">How do I edit my account details?</h3><p className="mt-1">Open <Link href="/dashboard/settings" className="text-indigo-600 hover:underline">Settings</Link> to change your name and username.</p></div>
        </div>
      </section>
      <section id="release-notes" className="mt-4 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Release notes</h2>
        <p className="mt-2 text-sm text-slate-600">This workspace includes personal source storage, research history, account settings, and PDF export.</p>
      </section>
      <section id="shortcuts" className="mt-4 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Keyboard shortcuts</h2>
        <p className="mt-2 text-sm text-slate-600">Use Tab to move between controls and Enter or Space to activate a focused control. No custom shortcuts are configured.</p>
      </section>
      <section id="terms" className="mt-4 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Terms of Service</h2>
        <p className="mt-2 text-sm text-slate-600">Terms for this deployment are provided by the person or organization that operates it.</p>
      </section>
      <section id="privacy" className="mt-4 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Privacy information</h2>
        <p className="mt-2 text-sm text-slate-600">Profile details are saved to your signed-in account. Source and history isolation requires the Supabase SQL migrations supplied with this app. Manage profile details in <Link href="/dashboard/settings" className="text-indigo-600 hover:underline">Settings</Link>.</p>
      </section>
      <section id="report" className="mt-4 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Report a bug</h2>
        <p className="mt-2 text-sm text-slate-600">Contact the person who manages this Research Assistant deployment and include what you were doing when the issue happened.</p>
      </section>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Profile = { name: string; username: string; isPublic: boolean; email: string };

export default function SettingsPage() {
  const [profile, setProfile] = useState<Profile>({ name: "", username: "", isPublic: false, email: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void fetch("/api/profile", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load account settings.");
        setProfile(data.profile as Profile);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load account settings."))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save account settings.");
      setProfile(data.profile as Profile);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save account settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/dashboard" className="text-sm text-slate-500 hover:text-indigo-600">Workspace / Settings</Link>
      <h1 className="mt-3 text-3xl font-semibold">Account</h1>
      <p className="mt-1 text-slate-600">Review and update your account details.</p>

      {loading ? <p className="mt-10 text-slate-500">Loading account settings…</p> : (
        <section className="mt-10" aria-labelledby="account-details-heading">
          <h2 id="account-details-heading" className="font-semibold">Details</h2>
          <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
            <label className="grid gap-2 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <span><strong className="block text-sm">Name</strong><small className="mt-1 block text-slate-500">The name associated with your account</small></span>
              <input aria-label="Account name" maxLength={80} value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-right sm:w-64" />
            </label>
            <label className="grid gap-2 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <span><strong className="block text-sm">Username</strong><small className="mt-1 block text-slate-500">Your account handle</small></span>
              <span className="flex items-center rounded-lg border border-slate-300 bg-white px-3 sm:w-64"><span className="text-slate-500">@</span><input aria-label="Username" maxLength={30} value={profile.username} onChange={(event) => setProfile({ ...profile, username: event.target.value.replace(/^@/, "") })} className="min-w-0 flex-1 bg-transparent py-2 text-right outline-none" /></span>
            </label>
            <div className="grid gap-2 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <span><strong className="block text-sm">Email</strong><small className="mt-1 block text-slate-500">The email address linked to your Google sign-in</small></span>
              <span className="break-all text-sm text-slate-700 sm:text-right">{profile.email}</span>
            </div>
            <div className="grid gap-2 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <span><strong className="block text-sm">Plan</strong><small className="mt-1 block text-slate-500">The plan for your current workspace</small></span>
              <span className="text-sm sm:text-right">Free</span>
            </div>
            <div className="grid gap-2 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <span><strong className="block text-sm">Age</strong><small className="mt-1 block text-slate-500">Account protection setting</small></span>
              <span className="text-sm sm:text-right">18 or older</span>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button type="button" onClick={save} disabled={saving} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">{saving ? "Saving…" : "Save changes"}</button>
            <Link href="/dashboard/profile" className="text-sm text-indigo-600 hover:underline">Profile visibility</Link>
            {saved && <span role="status" className="text-sm text-emerald-700">Account details saved.</span>}
          </div>
          {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        </section>
      )}
    </div>
  );
}

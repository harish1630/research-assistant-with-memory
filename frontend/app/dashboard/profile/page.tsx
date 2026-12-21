"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Profile = { name: string; username: string; isPublic: boolean; email: string };

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile>({ name: "", username: "", isPublic: false, email: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void fetch("/api/profile", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load your profile.");
        setProfile(data.profile as Profile);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load your profile."))
      .finally(() => setLoading(false));
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save your profile.");
      setProfile(data.profile as Profile);
      setMessage("Profile saved to your account.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  };

  const copyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/u/${encodeURIComponent(profile.username)}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the profile link. Copy it from the address field instead.");
    }
  };

  const initials = profile.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "R";

  return (
    <div className="mx-auto max-w-2xl overflow-hidden rounded-[2rem] bg-[#303030] text-white shadow-xl">
      <div className="bg-[radial-gradient(ellipse_at_top,_#183f65,_#303030_48%)] px-6 pb-7 pt-12 sm:px-12 sm:pt-16">
        <div className="mx-auto grid size-28 place-items-center rounded-full bg-orange-600 text-4xl font-medium">{initials}</div>
        <p className="mt-8 text-center text-sm text-white/50">YOUR ACCOUNT</p>
        <h1 className="mt-2 text-center text-2xl font-semibold">Set up your profile</h1>
        <p className="mt-2 text-center text-white/60">Choose how your profile appears in your workspace</p>

        {loading ? <p className="mt-8 text-center text-sm text-white/60">Loading profile…</p> : (
          <div className="mt-8 space-y-4">
            <label className="flex items-center justify-between gap-4 rounded-full bg-white/5 px-5 py-4">
              <span className="text-white/70">Name</span>
              <input aria-label="Profile name" maxLength={80} value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} className="min-w-0 bg-transparent text-right outline-none placeholder:text-white/40" placeholder="Your name" />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-full bg-white/5 px-5 py-4">
              <span className="text-white/70">Username</span>
              <span className="flex min-w-0 items-center text-white/70"><span aria-hidden="true">@</span><input aria-label="Username" maxLength={30} value={profile.username} onChange={(event) => setProfile({ ...profile, username: event.target.value.replace(/^@/, "") })} className="w-full min-w-0 bg-transparent text-right outline-none placeholder:text-white/40" placeholder="your_handle" /></span>
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-full border border-white/15 px-5 py-4">
              <span>Make profile public</span>
              <input type="checkbox" checked={profile.isPublic} onChange={(event) => setProfile({ ...profile, isPublic: event.target.checked })} className="size-5 accent-orange-500" />
            </label>
            <p className="py-3 text-center text-sm text-white/50">{profile.isPublic ? "Your name and username can be viewed publicly. Your research data stays private." : "Only you can see your profile."}</p>
            {profile.isPublic && <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/20 p-3 sm:flex-row"><code className="min-w-0 flex-1 break-all self-center text-xs text-white/70">/u/{profile.username}</code><button type="button" onClick={copyPublicLink} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium hover:bg-white/10">{copied ? "Copied" : "Copy profile link"}</button></div>}
            {error && <p role="alert" className="rounded-xl bg-red-950/70 p-3 text-sm text-red-200">{error}</p>}
            {message && <p role="status" className="text-center text-sm text-emerald-300">{message}</p>}
            <button type="button" onClick={saveProfile} disabled={saving} className="w-full rounded-full bg-white py-4 font-semibold text-neutral-900 hover:bg-white/90 disabled:opacity-60">{saving ? "Saving…" : "Finish"}</button>
            <Link href="/dashboard/settings" className="block text-center text-sm text-white/60 hover:text-white">Account settings</Link>
          </div>
        )}
      </div>
    </div>
  );
}

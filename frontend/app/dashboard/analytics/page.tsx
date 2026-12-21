"use client";

import { useEffect, useMemo, useState } from "react";
import { useProjectWorkspace } from "@/lib/projects";

type SessionMetric = { started_at: string; active_seconds: number };
type AnalyticsSettings = {
  reminder_enabled: boolean;
  reminder_days: number[];
  reminder_time: string;
  timezone: string;
  weekly_goal_days: number;
};
type AnalyticsData = {
  stats: {
    totalActiveSeconds: number;
    sessions: SessionMetric[];
    questionCount: number;
    sourceCount: number;
    ratedCount: number;
    helpfulCount: number;
  };
  settings: AnalyticsSettings | null;
};

const WEEKDAYS = [
  { value: 1, label: "Mon" }, { value: 2, label: "Tue" }, { value: 3, label: "Wed" },
  { value: 4, label: "Thu" }, { value: 5, label: "Fri" }, { value: 6, label: "Sat" }, { value: 7, label: "Sun" },
];

function defaultSettings(): AnalyticsSettings {
  return {
    reminder_enabled: false,
    reminder_days: [1, 3, 5],
    reminder_time: "18:00",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    weekly_goal_days: 3,
  };
}

function localDateKey(value: string | Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function scheduleIsDue(settings: AnalyticsSettings, activeDays: Set<string>) {
  if (!settings.reminder_enabled) return false;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: settings.timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const weekdayNumbers: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const day = weekdayNumbers[values.weekday ?? ""];
  const nowMinutes = Number(values.hour) * 60 + Number(values.minute);
  const [hour, minute] = settings.reminder_time.slice(0, 5).split(":").map(Number);
  const todayKey = localDateKey(new Date(), settings.timezone);
  return settings.reminder_days.includes(day) && nowMinutes >= hour * 60 + minute && !activeDays.has(todayKey);
}

export default function AnalyticsPage() {
  const { activeProject } = useProjectWorkspace();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [settings, setSettings] = useState<AnalyticsSettings>(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!activeProject?.id) return;
    let current = true;
    fetch(`/api/analytics?project_id=${encodeURIComponent(activeProject.id)}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load analytics.");
        if (!current) return;
        setLoadedProjectId(activeProject.id);
        setData(result as AnalyticsData);
        const incoming = result.settings as AnalyticsSettings | null;
        setSettings(incoming ? { ...incoming, reminder_time: incoming.reminder_time.slice(0, 5) } : defaultSettings());
      })
      .catch((reason: unknown) => {
        if (current) {
          setLoadedProjectId(activeProject.id);
          setError(reason instanceof Error ? reason.message : "Could not load analytics.");
        }
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [activeProject?.id]);

  const currentData = loadedProjectId === activeProject?.id ? data : null;
  const isLoading = loading || Boolean(activeProject && loadedProjectId !== activeProject.id);
  const timezone = settings.timezone || "UTC";
  const activeDaySet = useMemo(() => new Set((currentData?.stats.sessions ?? []).map((session) => localDateKey(session.started_at, timezone))), [currentData?.stats.sessions, timezone]);
  const activeDaysThisWeek = useMemo(() => {
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - 6);
    const startKey = localDateKey(weekStart, timezone);
    const todayKey = localDateKey(now, timezone);
    return [...activeDaySet].filter((day) => day >= startKey && day <= todayKey).length;
  }, [activeDaySet, timezone]);
  const weekBars = useMemo(() => {
    const now = new Date();
    const dates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(now);
      date.setDate(now.getDate() - (6 - index));
      return date;
    });
    return dates.map((date) => {
      const key = localDateKey(date, timezone);
      const seconds = (currentData?.stats.sessions ?? []).reduce((total, session) => total + (localDateKey(session.started_at, timezone) === key ? session.active_seconds : 0), 0);
      return { label: new Intl.DateTimeFormat(undefined, { timeZone: timezone, weekday: "short" }).format(date), minutes: Math.round(seconds / 60) };
    });
  }, [currentData?.stats.sessions, timezone]);
  const usefulPercent = currentData?.stats.ratedCount ? Math.round((currentData.stats.helpfulCount / currentData.stats.ratedCount) * 100) : null;
  const reminderDue = scheduleIsDue(settings, activeDaySet);
  const maxMinutes = Math.max(1, ...weekBars.map((bar) => bar.minutes));

  const saveSettings = async () => {
    if (!activeProject?.id) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/analytics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project_id: activeProject.id, ...settings }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save reminder settings.");
      setSettings({ ...result.settings, reminder_time: result.settings.reminder_time.slice(0, 5) } as AnalyticsSettings);
      setMessage("Analytics and reminder settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save reminder settings.");
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (day: number) => {
    setSettings((current) => ({
      ...current,
      reminder_days: current.reminder_days.includes(day)
        ? current.reminder_days.filter((value) => value !== day)
        : [...current.reminder_days, day].sort((a, b) => a - b),
    }));
  };

  return (
    <div className="mx-auto max-w-5xl">
      <p className="text-sm text-slate-500">Workspace / {activeProject?.name ?? "Project"} / Analytics</p>
      <h1 className="mt-2 text-3xl font-bold">Research analytics</h1>
      <p className="mt-2 text-slate-600">Activity and answer ratings for this project. Time is estimated from visible, recently active app sessions.</p>

      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}
      {reminderDue && <p role="status" className="mt-5 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">Your scheduled research reminder is due. Spend a few minutes moving this project forward.</p>}

      {isLoading ? <p className="mt-8 text-slate-500">Loading project analytics…</p> : currentData && (
        <>
          <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Project activity totals">
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Active research time</p><p className="mt-2 text-3xl font-semibold">{Math.floor(currentData.stats.totalActiveSeconds / 3600)}h {Math.floor((currentData.stats.totalActiveSeconds % 3600) / 60)}m</p><p className="mt-1 text-xs text-slate-400">Approximate, based on active app use</p></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Active days</p><p className="mt-2 text-3xl font-semibold">{activeDaySet.size}</p><p className="mt-1 text-xs text-slate-400">{activeDaysThisWeek} in the last 7 days</p></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Questions asked</p><p className="mt-2 text-3xl font-semibold">{currentData.stats.questionCount}</p><p className="mt-1 text-xs text-slate-400">Saved in this project</p></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Saved sources</p><p className="mt-2 text-3xl font-semibold">{currentData.stats.sourceCount}</p><p className="mt-1 text-xs text-slate-400">Distinct source URLs</p></article>
          </section>

          <section className="mt-6 grid gap-6 lg:grid-cols-2">
            <article className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold">Weekly research time</h2>
              <p className="mt-1 text-sm text-slate-500">Estimated active minutes by day</p>
              <div className="mt-6 flex h-40 items-end justify-between gap-3" aria-label="Active minutes during the last seven days">
                {weekBars.map((bar, index) => <div key={`${bar.label}-${index}`} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><span className="text-xs text-slate-500">{bar.minutes}m</span><div className="w-full max-w-10 rounded-t-md bg-indigo-500" style={{ height: `${Math.max(bar.minutes > 0 ? 8 : 2, (bar.minutes / maxMinutes) * 100)}%` }} /><span className="text-xs text-slate-500">{bar.label}</span></div>)}
              </div>
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold">Answer usefulness</h2>
              <p className="mt-1 text-sm text-slate-500">Based on your thumbs-up and thumbs-down ratings</p>
              {usefulPercent === null ? <p className="mt-8 rounded-xl bg-slate-50 p-5 text-sm text-slate-600">No ratings yet. Rate answers in your dashboard or research history to build this metric.</p> : <div className="mt-8"><p className="text-4xl font-semibold">{usefulPercent}%</p><p className="mt-2 text-sm text-slate-500">{currentData.stats.helpfulCount} helpful out of {currentData.stats.ratedCount} rated answers</p><div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${usefulPercent}%` }} /></div></div>}
            </article>
          </section>

          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-semibold">Weekly goal and reminders</h2>
            <p className="mt-1 text-sm text-slate-500">See a reminder on this page after its scheduled time when you open the project.</p>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <label className="block text-sm font-medium">Active days goal <span className="font-normal text-slate-500">({activeDaysThisWeek} of {settings.weekly_goal_days} this week)</span><select value={settings.weekly_goal_days} onChange={(event) => setSettings({ ...settings, weekly_goal_days: Number(event.target.value) })} className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2"><option value={1}>1 day</option><option value={2}>2 days</option><option value={3}>3 days</option><option value={4}>4 days</option><option value={5}>5 days</option><option value={6}>6 days</option><option value={7}>7 days</option></select></label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium">Enable in-app reminder<input type="checkbox" checked={settings.reminder_enabled} onChange={(event) => setSettings({ ...settings, reminder_enabled: event.target.checked })} className="size-5 accent-indigo-600" /></label>
              <label className="block text-sm font-medium">Reminder time<select aria-label="Reminder time" value={settings.reminder_time.slice(0, 5)} onChange={(event) => setSettings({ ...settings, reminder_time: event.target.value })} className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2">{Array.from({ length: 48 }, (_, index) => { const hour = Math.floor(index / 2); const minute = index % 2 ? "30" : "00"; const value = `${String(hour).padStart(2, "0")}:${minute}`; return <option key={value} value={value}>{value}</option>; })}</select><span className="mt-1 block text-xs text-slate-500">{settings.timezone}</span></label>
              <fieldset className="text-sm"><legend className="font-medium">Reminder days</legend><div className="mt-2 flex flex-wrap gap-2">{WEEKDAYS.map((day) => <label key={day.value} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2"><input type="checkbox" checked={settings.reminder_days.includes(day.value)} onChange={() => toggleDay(day.value)} className="accent-indigo-600" />{day.label}</label>)}</div></fieldset>
            </div>
            <button type="button" onClick={saveSettings} disabled={saving || !activeProject} className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">{saving ? "Saving…" : "Save analytics settings"}</button>
          </section>
        </>
      )}
    </div>
  );
}

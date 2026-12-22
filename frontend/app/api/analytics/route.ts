import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody } from "@/lib/request-security";

function projectIdFrom(request: Request) {
  return new URL(request.url).searchParams.get("project_id") ?? "";
}

async function ownedProject(auth: NonNullable<Awaited<ReturnType<typeof getVerifiedSession>>>, projectId: string) {
  const { data, error } = await auth.supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  return error ? null : data;
}

export async function GET(request: Request) {
  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Please sign in to view analytics." }, { status: 401 });

  const projectId = projectIdFrom(request);
  if (!projectId) return Response.json({ error: "Select a project first." }, { status: 400 });
  const project = await ownedProject(auth, projectId);
  if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

  const [sessionsResult, questionsResult, feedbackResult, sourcesResult, settingsResult] = await Promise.all([
    auth.supabase
      .from("project_activity_sessions")
      .select("started_at, active_seconds")
      .eq("user_id", auth.user.id)
      .eq("project_id", project.id)
      .order("started_at", { ascending: false }),
    auth.supabase
      .from("chat_history")
      .select("id", { count: "exact", head: true })
      .eq("user_id", auth.user.id)
      .eq("project_id", project.id),
    auth.supabase
      .from("answer_feedback")
      .select("is_helpful")
      .eq("user_id", auth.user.id)
      .eq("project_id", project.id),
    auth.supabase
      .from("document_chunks")
      .select("url")
      .eq("user_id", auth.user.id)
      .eq("project_id", project.id),
    auth.supabase
      .from("project_analytics_settings")
      .select("reminder_enabled, reminder_days, reminder_time, timezone, weekly_goal_days")
      .eq("user_id", auth.user.id)
      .eq("project_id", project.id)
      .maybeSingle(),
  ]);

  const errors = [sessionsResult.error, questionsResult.error, feedbackResult.error, sourcesResult.error, settingsResult.error].filter(Boolean);
  if (errors.length > 0) {
    const error = errors[0];
    return Response.json({
      error: error?.message ?? "Analytics storage is not set up yet. Run backend/database/analytics.sql in Supabase SQL Editor.",
      migration: "backend/database/analytics.sql",
    }, { status: 500 });
  }

  const feedback = feedbackResult.data ?? [];
  const sourceUrls = new Set((sourcesResult.data ?? []).map((row) => row.url).filter(Boolean));
  return Response.json({
    stats: {
      totalActiveSeconds: (sessionsResult.data ?? []).reduce((total, row) => total + row.active_seconds, 0),
      sessions: sessionsResult.data ?? [],
      questionCount: questionsResult.count ?? 0,
      sourceCount: sourceUrls.size,
      ratedCount: feedback.length,
      helpfulCount: feedback.filter((row) => row.is_helpful).length,
    },
    settings: settingsResult.data ?? null,
  });
}

export async function PATCH(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin analytics updates are not allowed." }, { status: 403 });
  }

  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Please sign in to change analytics settings." }, { status: 401 });

  const body = await readJsonBody(request, 8 * 1024);
  if (body === null) return Response.json({ error: "Request must be valid JSON under 8 KB." }, { status: 400 });
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid analytics settings." }, { status: 400 });
  }
  const values = body as Record<string, unknown>;
  const projectId = typeof values.project_id === "string" ? values.project_id : "";
  const project = await ownedProject(auth, projectId);
  if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

  const days = values.reminder_days;
  if (!Array.isArray(days) || days.some((day) => !Number.isInteger(day) || (day as number) < 1 || (day as number) > 7)) {
    return Response.json({ error: "Choose valid reminder days (Monday is 1 and Sunday is 7)." }, { status: 400 });
  }
  const time = typeof values.reminder_time === "string" ? values.reminder_time : "";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return Response.json({ error: "Reminder time must use 24-hour HH:MM format." }, { status: 400 });
  }
  const goal = values.weekly_goal_days;
  if (!Number.isInteger(goal) || (goal as number) < 1 || (goal as number) > 7) {
    return Response.json({ error: "Weekly goal must be between 1 and 7 active days." }, { status: 400 });
  }
  if (typeof values.reminder_enabled !== "boolean") {
    return Response.json({ error: "Reminder enabled must be true or false." }, { status: 400 });
  }
  const timezone = typeof values.timezone === "string" ? values.timezone : "";
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); }
  catch { return Response.json({ error: "Choose a valid time zone." }, { status: 400 }); }

  const { data, error } = await auth.supabase
    .from("project_analytics_settings")
    .upsert({
      user_id: auth.user.id,
      project_id: project.id,
      reminder_enabled: values.reminder_enabled,
      reminder_days: [...new Set(days as number[])].sort((a, b) => a - b),
      reminder_time: time,
      timezone,
      weekly_goal_days: goal,
      updated_at: new Date().toISOString(),
    }, { onConflict: "project_id" })
    .select("reminder_enabled, reminder_days, reminder_time, timezone, weekly_goal_days")
    .single();
  if (error || !data) return Response.json({ error: error?.message ?? "Could not save analytics settings." }, { status: 500 });
  return Response.json({ settings: data });
}

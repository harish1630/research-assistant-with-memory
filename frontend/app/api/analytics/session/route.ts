import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody, sameOriginRequest } from "@/lib/request-security";

type SessionBody = { project_id?: unknown; session_id?: unknown };

async function parseBody(request: Request): Promise<SessionBody | null> {
  const value = await readJsonBody(request, 2 * 1024);
  return value && typeof value === "object" && !Array.isArray(value) ? value as SessionBody : null;
}

async function verifyProject(auth: NonNullable<Awaited<ReturnType<typeof getVerifiedSession>>>, projectId: unknown) {
  if (typeof projectId !== "string") return null;
  const { data } = await auth.supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  return data;
}

export async function POST(request: Request) {
  if (!sameOriginRequest(request)) return Response.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Sign in required." }, { status: 401 });
  const body = await parseBody(request);
  if (!body) return Response.json({ error: "Invalid session request." }, { status: 400 });
  const project = await verifyProject(auth, body.project_id);
  if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

  const { data, error } = await auth.supabase
    .from("project_activity_sessions")
    .insert({ user_id: auth.user.id, project_id: project.id })
    .select("id")
    .single();
  if (error || !data) return Response.json({ error: error?.message ?? "Could not start activity session." }, { status: 500 });
  return Response.json({ sessionId: data.id }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!sameOriginRequest(request)) return Response.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Sign in required." }, { status: 401 });
  const body = await parseBody(request);
  if (!body || typeof body.session_id !== "string") return Response.json({ error: "Invalid session request." }, { status: 400 });
  const project = await verifyProject(auth, body.project_id);
  if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

  const { data: session, error: readError } = await auth.supabase
    .from("project_activity_sessions")
    .select("last_active_at, active_seconds")
    .eq("id", body.session_id)
    .eq("user_id", auth.user.id)
    .eq("project_id", project.id)
    .maybeSingle();
  if (readError || !session) return Response.json({ error: "Activity session not found." }, { status: 404 });

  const lastActivity = Date.parse(session.last_active_at);
  const elapsed = Math.floor((Date.now() - lastActivity) / 1000);
  const activeDelta = Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= 60 ? Math.min(45, elapsed) : 0;
  const { error } = await auth.supabase
    .from("project_activity_sessions")
    .update({ active_seconds: session.active_seconds + activeDelta, last_active_at: new Date().toISOString() })
    .eq("id", body.session_id)
    .eq("user_id", auth.user.id)
    .eq("project_id", project.id)
    .eq("last_active_at", session.last_active_at);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!sameOriginRequest(request)) return Response.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Sign in required." }, { status: 401 });
  const body = await parseBody(request);
  if (!body || typeof body.session_id !== "string") return Response.json({ error: "Invalid session request." }, { status: 400 });
  const project = await verifyProject(auth, body.project_id);
  if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

  const { error } = await auth.supabase
    .from("project_activity_sessions")
    .update({ ended_at: new Date().toISOString() })
    .eq("id", body.session_id)
    .eq("user_id", auth.user.id)
    .eq("project_id", project.id)
    .is("ended_at", null);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return new Response(null, { status: 204 });
}

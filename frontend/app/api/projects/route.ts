import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody } from "@/lib/request-security";

export async function GET() {
  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Please sign in to view projects." }, { status: 401 });

  const { data, error } = await auth.supabase
    .from("projects")
    .select("id, name, created_at, system_message")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: true });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({
    userId: auth.user.id,
    projects: (data ?? []).map((project) => ({
      id: project.id,
      name: project.name,
      createdAt: project.created_at,
      systemMessage: project.system_message ?? "",
    })),
  });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin project creation is not allowed." }, { status: 403 });
  }

  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Please sign in to create a project." }, { status: 401 });

  const body = await readJsonBody(request, 8 * 1024);
  if (body === null) return Response.json({ error: "Request must be valid JSON under 8 KB." }, { status: 400 });
  const name = body && typeof body === "object" && "name" in body && typeof body.name === "string"
    ? body.name.trim()
    : "";
  if (name.length < 1 || name.length > 80) {
    return Response.json({ error: "Project name must be between 1 and 80 characters." }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("projects")
    .insert({ user_id: auth.user.id, name })
    .select("id, name, created_at, system_message")
    .single();
  if (error || !data) return Response.json({ error: error?.message ?? "Project creation failed." }, { status: 500 });

  return Response.json({
    project: { id: data.id, name: data.name, createdAt: data.created_at, systemMessage: data.system_message ?? "" },
  }, { status: 201 });
}

export async function PATCH(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin project updates are not allowed." }, { status: 403 });
  }

  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Please sign in to update a project." }, { status: 401 });

  const body = await readJsonBody(request, 8 * 1024);
  if (body === null) return Response.json({ error: "Request must be valid JSON under 8 KB." }, { status: 400 });
  if (!body || typeof body !== "object") return Response.json({ error: "Invalid project update." }, { status: 400 });
  const { projectId, systemMessage } = body as Record<string, unknown>;
  if (typeof projectId !== "string" || typeof systemMessage !== "string" || systemMessage.length > 4000) {
    return Response.json({ error: "A project ID and system message of at most 4000 characters are required." }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("projects")
    .update({ system_message: systemMessage.trim() })
    .eq("id", projectId)
    .eq("user_id", auth.user.id)
    .select("id, name, created_at, system_message")
    .maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data) return Response.json({ error: "Project not found." }, { status: 404 });
  return Response.json({ project: { id: data.id, name: data.name, createdAt: data.created_at, systemMessage: data.system_message ?? "" } });
}

import { getVerifiedSession } from "@/lib/supabase/server";

export async function GET() {
  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Please sign in to view projects." }, { status: 401 });

  const { data, error } = await auth.supabase
    .from("projects")
    .select("id, name, created_at")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: true });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({
    userId: auth.user.id,
    projects: (data ?? []).map((project) => ({
      id: project.id,
      name: project.name,
      createdAt: project.created_at,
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const name = body && typeof body === "object" && "name" in body && typeof body.name === "string"
    ? body.name.trim()
    : "";
  if (name.length < 1 || name.length > 80) {
    return Response.json({ error: "Project name must be between 1 and 80 characters." }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("projects")
    .insert({ user_id: auth.user.id, name })
    .select("id, name, created_at")
    .single();
  if (error || !data) return Response.json({ error: error?.message ?? "Project creation failed." }, { status: 500 });

  return Response.json({
    project: { id: data.id, name: data.name, createdAt: data.created_at },
  }, { status: 201 });
}

import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody } from "@/lib/request-security";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin feedback updates are not allowed." }, { status: 403 });
  }

  const auth = await getVerifiedSession();
  if (!auth) return Response.json({ error: "Please sign in to rate this answer." }, { status: 401 });

  const body = await readJsonBody(request, 2 * 1024);
  if (body === null) return Response.json({ error: "Feedback request must be valid JSON under 2 KB." }, { status: 400 });
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid feedback request." }, { status: 400 });
  }
  const values = body as Record<string, unknown>;
  if (typeof values.project_id !== "string" || typeof values.is_helpful !== "boolean") {
    return Response.json({ error: "Choose helpful or not helpful." }, { status: 400 });
  }

  const { id } = await params;
  const { data: turn } = await auth.supabase
    .from("chat_history")
    .select("id, project_id")
    .eq("id", id)
    .eq("project_id", values.project_id)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (!turn) return Response.json({ error: "That answer is unavailable." }, { status: 404 });

  const { error } = await auth.supabase
    .from("answer_feedback")
    .upsert({
      history_id: turn.id,
      project_id: turn.project_id,
      user_id: auth.user.id,
      is_helpful: values.is_helpful,
      created_at: new Date().toISOString(),
    }, { onConflict: "history_id" });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ historyId: turn.id, isHelpful: values.is_helpful });
}

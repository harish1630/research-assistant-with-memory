import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return Response.json({ error: "Please sign in to view chat history." }, { status: 401 });
    }

    const projectId = new URL(request.url).searchParams.get("project_id");
    if (!projectId) return Response.json({ error: "Select a project first." }, { status: 400 });
    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

    const { data, error } = await supabase
      .from("chat_history")
      .select("id, question, answer, sources, created_at")
      .eq("project_id", project.id)
      .eq("user_id", authData.user.id)
      .order("created_at", { ascending: false });

    if (error) {
      if (["42P01", "PGRST205"].includes(error.code ?? "")) {
        return Response.json(
          {
            error:
              "Chat history is not set up yet. Run backend/database/chat_history.sql in your Supabase SQL Editor, then try again.",
          },
          { status: 500 }
        );
      }
      if (error.code === "42501") {
        return Response.json(
          {
            error:
              "Permission denied for public.chat_history. Run backend/database/chat_history.sql (or grant SELECT, INSERT to authenticated) in your Supabase SQL Editor.",
          },
          { status: 500 }
        );
      }
      return Response.json(
        { error: error.message || "Failed to load chat history." },
        { status: 500 }
      );
    }

    const { data: ratings, error: ratingError } = await supabase
      .from("answer_feedback")
      .select("history_id, is_helpful")
      .eq("user_id", authData.user.id)
      .eq("project_id", project.id);
    const feedbackByTurn = new Map((ratingError ? [] : ratings ?? []).map((rating) => [rating.history_id, rating.is_helpful]));

    return Response.json({
      history: data.map((turn) => ({
        id: turn.id,
        question: turn.question,
        answer: turn.answer,
        sources: turn.sources,
        createdAt: turn.created_at,
        helpful: feedbackByTurn.has(turn.id) ? feedbackByTurn.get(turn.id) : null,
      })),
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
          ? error.message
          : "Failed to load chat history.";
    return Response.json({ error: message }, { status: 500 });
  }
}

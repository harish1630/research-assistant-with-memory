import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return Response.json({ error: "Please sign in to view chat history." }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("chat_history")
      .select("id, question, answer, sources, created_at")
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

    return Response.json({
      history: data.map((turn) => ({
        id: turn.id,
        question: turn.question,
        answer: turn.answer,
        sources: turn.sources,
        createdAt: turn.created_at,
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

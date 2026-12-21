import { proxyToBackend } from "@/lib/backend-process";
import { createClient } from "@/lib/supabase/server";

function isMissingChatHistoryTable(code?: string): boolean {
  return ["42P01", "PGRST205"].includes(code ?? "");
}

function chatHistorySetupResponse() {
  return Response.json(
    {
      error:
        "Chat history is not set up yet. Run backend/database/chat_history.sql in your Supabase SQL Editor, then try again.",
    },
    { status: 500 }
  );
}

function chatHistoryPermissionResponse() {
  return Response.json(
    {
      error:
        "Permission denied for public.chat_history. Run backend/database/chat_history.sql (or grant SELECT, INSERT to authenticated) in your Supabase SQL Editor.",
    },
    { status: 500 }
  );
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return Response.json(
        { error: "Please sign in to ask a question." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }

    const requestBody = body as { question?: unknown; match_count?: unknown };
    if (typeof requestBody.question !== "string" || !requestBody.question.trim()) {
      return Response.json(
        { error: "Please enter a question." },
        { status: 400 }
      );
    }

    const { data: recentTurns, error: historyError } = await supabase
      .from("chat_history")
      .select("question, answer")
      .order("created_at", { ascending: false })
      .limit(6);

    if (historyError) {
      if (isMissingChatHistoryTable(historyError.code)) {
        return chatHistorySetupResponse();
      }
      if (historyError.code === "42501") {
        return chatHistoryPermissionResponse();
      }
      return Response.json(
        { error: historyError.message || "Failed to load chat history." },
        { status: 500 }
      );
    }

    const upstream = await proxyToBackend("/chat", {
      method: "POST",
      body: JSON.stringify({
        ...requestBody,
        stream: true,
        conversation_history: (recentTurns ?? []).reverse(),
      }),
      signal: request.signal,
    });
    if (!upstream.ok) {
      const data: unknown = await upstream.json();
      return Response.json(data, { status: upstream.status });
    }

    if (!upstream.body) {
      return Response.json(
        { error: "The assistant returned an empty response stream." },
        { status: 502 }
      );
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";

    const responseStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };

        const handleLine = async (line: string) => {
          if (!line.trim()) return true;
          let event: Record<string, unknown>;
          try {
            const parsed: unknown = JSON.parse(line);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("Invalid event");
            }
            event = parsed as Record<string, unknown>;
          } catch {
            send({ type: "error", error: "The assistant returned an invalid stream event." });
            return false;
          }

          if (event.type === "delta") {
            send(event);
            return true;
          }
          if (event.type === "error") {
            send(event);
            return false;
          }
          if (event.type !== "done") {
            return true;
          }

          if (
            typeof event.question !== "string" ||
            typeof event.answer !== "string" ||
            !Array.isArray(event.sources)
          ) {
            send({ type: "error", error: "The assistant returned an incomplete response." });
            return false;
          }

          const { data: savedTurn, error: saveError } = await supabase
            .from("chat_history")
            .insert({
              user_id: authData.user.id,
              question: event.question,
              answer: event.answer,
              sources: event.sources,
            })
            .select("id, created_at")
            .single();

          if (saveError) {
            console.error("Failed to save chat history:", saveError);
            const error = isMissingChatHistoryTable(saveError.code)
              ? "Chat history is not set up yet. Run backend/database/chat_history.sql in your Supabase SQL Editor, then try again."
              : saveError.code === "42501"
                ? "Permission denied for public.chat_history. Run backend/database/chat_history.sql (or grant SELECT, INSERT to authenticated) in your Supabase SQL Editor."
                : "The answer was generated, but could not be saved to chat history. Check your Supabase configuration and try again.";
            send({ type: "error", error });
            return false;
          }

          send({
            type: "done",
            question: event.question,
            answer: event.answer,
            sources: event.sources,
            id: savedTurn.id,
            createdAt: savedTurn.created_at,
          });
          return true;
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            buffer += decoder.decode(value, { stream: !done });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (!(await handleLine(line))) {
                await reader.cancel();
                controller.close();
                return;
              }
            }
            if (done) break;
          }
          if (buffer.trim()) await handleLine(buffer);
          controller.close();
        } catch (error) {
          send({
            type: "error",
            error: error instanceof Error ? error.message : "Chat stream failed.",
          });
          controller.close();
        }
      },
      async cancel() {
        await reader.cancel();
      },
    });

    return new Response(responseStream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
          ? error.message
          : "Failed to process and save question.";
    return Response.json({ error: message }, { status: 500 });
  }
}

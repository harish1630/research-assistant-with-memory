import { proxyToBackend } from "@/lib/backend-process";
import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody, sameOriginRequest } from "@/lib/request-security";

function isMissingChatHistoryTable(code?: string): boolean {
  return ["42P01", "PGRST205"].includes(code ?? "");
}

export async function POST(request: Request) {
  try {
    if (!sameOriginRequest(request)) return Response.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
    const auth = await getVerifiedSession();
    if (!auth) {
      return Response.json(
        { error: "Please sign in to ask a question." },
        { status: 401 }
      );
    }

    const body = await readJsonBody(request, 24 * 1024);
    if (body === null) return Response.json({ error: "Request must be valid JSON under 24 KB." }, { status: 400 });

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }

    const requestBody = body as { question?: unknown; project_id?: unknown; match_count?: unknown };
    if (typeof requestBody.question !== "string" || !requestBody.question.trim()) {
      return Response.json(
        { error: "Please enter a question." },
        { status: 400 }
      );
    }
    if (requestBody.question.length > 12000) return Response.json({ error: "Questions must be 12,000 characters or fewer." }, { status: 400 });
    if (typeof requestBody.project_id !== "string") {
      return Response.json({ error: "Select a project first." }, { status: 400 });
    }
    const { data: project } = await auth.supabase
      .from("projects")
      .select("id")
      .eq("id", requestBody.project_id)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

    const upstream = await proxyToBackend("/chat", {
      method: "POST",
      body: JSON.stringify({
        ...requestBody,
        stream: true,
      }),
      headers: { Authorization: `Bearer ${auth.accessToken}` },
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

          const { data: savedTurn, error: saveError } = await auth.supabase
            .from("chat_history")
            .insert({
              user_id: auth.user.id,
              project_id: project.id,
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

export interface SourceItem {
  url: string;
  title: string;
  chunk_count: number;
  preview: string;
}

export interface SourcesResponse {
  sources: SourceItem[];
  total_sources: number;
  total_chunks: number;
}

export interface HealthResponse {
  status: "ok" | "offline" | "error";
  supabase: boolean;
  error?: string;
}

export interface IngestResponse {
  status: string;
  url: string;
  title: string;
  chunks_stored: number;
}

export interface CitedSource {
  title: string;
  url: string;
  snippet: string;
}

export interface ChatResponse {
  question: string;
  answer: string;
  sources: CitedSource[];
}

export interface ChatTurn {
  id: string;
  question: string;
  answer: string;
  sources: CitedSource[];
  createdAt: string;
  helpful?: boolean | null;
}

export interface ChatHistoryResponse {
  history: ChatTurn[];
}

export interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  turns: ChatTurn[];
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) {
      return data.error;
    }
  } catch {
    // ignore JSON parse failure
  }
  return fallback;
}

export async function checkHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health", { cache: "no-store" });
  const data = (await res.json()) as HealthResponse;
  return data;
}

export async function fetchSources(projectId: string): Promise<SourcesResponse> {
  const res = await fetch(`/api/sources?project_id=${encodeURIComponent(projectId)}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to load sources."));
  }
  return (await res.json()) as SourcesResponse;
}

export async function ingestSource(url: string, projectId: string): Promise<{
  ok: boolean;
  duplicate?: boolean;
  data?: IngestResponse;
  error?: string;
}> {
  const res = await fetch("/api/sources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, project_id: projectId }),
  });

  if (res.status === 409) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      url?: string;
      title?: string;
      chunks_stored?: number;
    };
    return {
      ok: false,
      duplicate: true,
      error: body.error || "This URL has already been added!",
      data: body.url
        ? {
            status: "duplicate",
            url: body.url,
            title: body.title || body.url,
            chunks_stored: body.chunks_stored ?? 0,
          }
        : undefined,
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      error: await parseErrorMessage(res, "Failed to add source."),
    };
  }

  const data = (await res.json()) as IngestResponse;
  return { ok: true, data };
}

export async function askQuestion(
  question: string,
  projectId: string,
  matchCount = 5,
  onDelta?: (text: string) => void
): Promise<ChatTurn> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let receivedEvent = false;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, project_id: projectId, match_count: matchCount, stream: true }),
      });

      if (!res.ok) {
        throw new Error(await parseErrorMessage(res, "Question processing failed."));
      }
      if (!res.body) throw new Error("The chat stream is unavailable.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completedTurn: ChatTurn | undefined;

      const handleLine = (line: string) => {
        if (!line.trim()) return;
        const event = JSON.parse(line) as {
          type?: string;
          text?: string;
          error?: string;
          id?: string;
          createdAt?: string;
          question?: string;
          answer?: string;
          sources?: CitedSource[];
        };
        receivedEvent = true;
        if (event.type === "delta" && typeof event.text === "string") {
          onDelta?.(event.text);
        } else if (event.type === "error") {
          throw new Error(event.error || "Question processing failed.");
        } else if (
          event.type === "done" &&
          typeof event.id === "string" &&
          typeof event.createdAt === "string" &&
          typeof event.question === "string" &&
          typeof event.answer === "string" &&
          Array.isArray(event.sources)
        ) {
          completedTurn = {
            id: event.id,
            createdAt: event.createdAt,
            question: event.question,
            answer: event.answer,
            sources: event.sources,
          };
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) handleLine(line);
        if (done) break;
      }
      if (buffer.trim()) handleLine(buffer);
      if (!completedTurn) throw new Error("The chat stream ended before the answer was saved.");
      return completedTurn;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("Question processing failed.");
      // Retry once only before any stream event arrives, so partial answers are never duplicated.
      if (receivedEvent || attempt > 0) throw lastError;
    }
  }

  throw lastError ?? new Error("Question processing failed.");
}

export async function fetchHistory(projectId: string): Promise<ChatHistoryResponse> {
  const res = await fetch(`/api/history?project_id=${encodeURIComponent(projectId)}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to load chat history."));
  }
  return (await res.json()) as ChatHistoryResponse;
}

export async function saveAnswerFeedback(turnId: string, projectId: string, isHelpful: boolean): Promise<void> {
  const res = await fetch(`/api/history/${encodeURIComponent(turnId)}/feedback`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project_id: projectId, is_helpful: isHelpful }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, "Could not save answer feedback."));
}

export async function downloadSessionPdf(projectId: string): Promise<void> {
  const res = await fetch("/api/export/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project_id: projectId }),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "PDF export failed."));
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = "research_assistant_session.pdf";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

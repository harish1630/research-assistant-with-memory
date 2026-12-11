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
  question: string;
  answer: string;
  sources: CitedSource[];
  createdAt: string;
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

export async function fetchSources(): Promise<SourcesResponse> {
  const res = await fetch("/api/sources", { cache: "no-store" });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to load sources."));
  }
  return (await res.json()) as SourcesResponse;
}

export async function ingestSource(url: string): Promise<{
  ok: boolean;
  duplicate?: boolean;
  data?: IngestResponse;
  error?: string;
}> {
  const res = await fetch("/api/sources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  if (res.status === 409) {
    return {
      ok: false,
      duplicate: true,
      error: await parseErrorMessage(res, "This URL has already been added!"),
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
  matchCount = 5
): Promise<ChatResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, match_count: matchCount }),
  });

  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, "Question processing failed.")
    );
  }

  return (await res.json()) as ChatResponse;
}

export async function downloadSessionPdf(
  turns: Array<{ question: string; answer: string }>
): Promise<void> {
  const res = await fetch("/api/export/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ qa_history: turns }),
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

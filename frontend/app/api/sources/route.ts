import { proxyToBackend } from "@/lib/backend-process";
import { createClient } from "@/lib/supabase/server";

async function isAuthenticated(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  return !error && Boolean(data.user);
}

export async function GET() {
  try {
    if (!(await isAuthenticated())) {
      return Response.json(
        { error: "Please sign in to view research sources." },
        { status: 401 }
      );
    }

    const upstream = await proxyToBackend("/sources", { method: "GET" });
    const data = await upstream.json();
    return Response.json(data, { status: upstream.status });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load sources.";
    return Response.json({ error: message }, { status: 502 });
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return Response.json(
        { error: "Please sign in to add research sources." },
        { status: 401 }
      );
    }

    const body = await request.text();
    // Local development uses the Cloudflare-backed Python bridge directly.
    // Ignore a production n8n/Make webhook here to avoid its external AI stack.
    const makeWebhookUrl =
      process.env.NODE_ENV === "development"
        ? undefined
        : process.env.MAKE_INGEST_WEBHOOK_URL;
    const upstream = makeWebhookUrl
      ? await fetch(makeWebhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(process.env.MAKE_WEBHOOK_API_KEY
              ? { "x-make-apikey": process.env.MAKE_WEBHOOK_API_KEY }
              : {}),
          },
          body,
          cache: "no-store",
          signal: AbortSignal.timeout(600_000),
        })
      : await proxyToBackend("/sources", { method: "POST", body });
    const data = await upstream.json();
    return Response.json(data, { status: upstream.status });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to ingest source.";
    return Response.json({ error: message }, { status: 502 });
  }
}

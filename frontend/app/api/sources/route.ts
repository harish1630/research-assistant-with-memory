import { proxyToBackend } from "@/lib/backend-process";
import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody, sameOriginRequest } from "@/lib/request-security";

export async function GET(request: Request) {
  try {
    const auth = await getVerifiedSession();
    if (!auth) {
      return Response.json(
        { error: "Please sign in to view research sources." },
        { status: 401 }
      );
    }

    const projectId = new URL(request.url).searchParams.get("project_id");
    if (!projectId) return Response.json({ error: "Select a project first." }, { status: 400 });
    const upstream = await proxyToBackend(`/sources?project_id=${encodeURIComponent(projectId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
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
    if (!sameOriginRequest(request)) return Response.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
    const auth = await getVerifiedSession();
    if (!auth) {
      return Response.json(
        { error: "Please sign in to add research sources." },
        { status: 401 }
      );
    }

    const body = await readJsonBody(request, 8 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Request must be valid JSON under 8 KB." }, { status: 400 });
    }
    const values = body as Record<string, unknown>;
    if (typeof values.url !== "string" || values.url.length > 2048 || typeof values.project_id !== "string") {
      return Response.json({ error: "Provide a valid URL and project." }, { status: 400 });
    }
    const upstream = await proxyToBackend("/sources", {
      method: "POST",
      body: JSON.stringify(values),
      headers: { Authorization: `Bearer ${auth.accessToken}` },
      signal: request.signal,
    });
    const data = await upstream.json();
    return Response.json(data, { status: upstream.status });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to ingest source.";
    return Response.json({ error: message }, { status: 502 });
  }
}

import { proxyToBackend } from "@/lib/backend-process";
import { getVerifiedSession } from "@/lib/supabase/server";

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
    const auth = await getVerifiedSession();
    if (!auth) {
      return Response.json(
        { error: "Please sign in to add research sources." },
        { status: 401 }
      );
    }

    const body = await request.text();
    const upstream = await proxyToBackend("/sources", {
      method: "POST",
      body,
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

import { proxyToBackend } from "@/lib/backend-process";

export async function GET() {
  try {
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
    const body = await request.text();
    const upstream = await proxyToBackend("/sources", {
      method: "POST",
      body,
    });
    const data = await upstream.json();
    return Response.json(data, { status: upstream.status });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to ingest source.";
    return Response.json({ error: message }, { status: 502 });
  }
}

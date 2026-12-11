import { proxyToBackend } from "@/lib/backend-process";

export async function POST(request: Request) {
  try {
    const body = await request.text();
    const upstream = await proxyToBackend("/chat", {
      method: "POST",
      body,
    });
    const data = await upstream.json();
    return Response.json(data, { status: upstream.status });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to process question.";
    return Response.json({ error: message }, { status: 502 });
  }
}

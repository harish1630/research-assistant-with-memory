import { proxyToBackend } from "@/lib/backend-process";

export async function GET() {
  try {
    const upstream = await proxyToBackend("/health", { method: "GET" });
    const data = await upstream.json();
    return Response.json(data, { status: upstream.status });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Backend health check failed.";
    return Response.json(
      { status: "offline", supabase: false, error: message },
      { status: 503 }
    );
  }
}

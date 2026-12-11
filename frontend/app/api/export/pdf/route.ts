import { proxyToBackend } from "@/lib/backend-process";

export async function POST(request: Request) {
  try {
    const body = await request.text();
    const upstream = await proxyToBackend("/export/pdf", {
      method: "POST",
      body,
    });

    if (!upstream.ok) {
      const errorBody = await upstream.text();
      return new Response(errorBody, {
        status: upstream.status,
        headers: {
          "Content-Type":
            upstream.headers.get("Content-Type") || "application/json",
        },
      });
    }

    const pdfBuffer = await upstream.arrayBuffer();
    return new Response(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          upstream.headers.get("Content-Disposition") ||
          'attachment; filename="research_assistant_session.pdf"',
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to export PDF.";
    return Response.json({ error: message }, { status: 502 });
  }
}

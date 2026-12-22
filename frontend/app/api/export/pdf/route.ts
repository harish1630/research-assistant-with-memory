import { proxyToBackend } from "@/lib/backend-process";
import { getVerifiedSession } from "@/lib/supabase/server";
import { readJsonBody, sameOriginRequest } from "@/lib/request-security";

export async function POST(request: Request) {
  try {
    if (!sameOriginRequest(request)) return Response.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
    const auth = await getVerifiedSession();
    if (!auth) {
      return Response.json(
        { error: "Please sign in to export research history." },
        { status: 401 }
      );
    }

    const body = await readJsonBody(request, 4 * 1024);
    if (!body) return Response.json({ error: "Request must be valid JSON under 4 KB." }, { status: 400 });
    const projectId = body && typeof body === "object" && "project_id" in body && typeof body.project_id === "string"
      ? body.project_id
      : "";
    if (!projectId) return Response.json({ error: "Select a project first." }, { status: 400 });
    const { data: project } = await auth.supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (!project) return Response.json({ error: "That project is unavailable." }, { status: 404 });

    const upstream = await proxyToBackend("/export/pdf", {
      method: "POST",
      body: JSON.stringify({ project_id: project.id }),
      headers: { Authorization: `Bearer ${auth.accessToken}` },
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

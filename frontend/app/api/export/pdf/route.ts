import { proxyToBackend } from "@/lib/backend-process";
import { getVerifiedSession } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const auth = await getVerifiedSession();
    if (!auth) {
      return Response.json(
        { error: "Please sign in to export research history." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON body." }, { status: 400 });
    }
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

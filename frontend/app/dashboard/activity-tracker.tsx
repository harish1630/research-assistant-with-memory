"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useProjectWorkspace } from "@/lib/projects";

const IDLE_LIMIT_MS = 5 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;

export default function ActivityTracker() {
  const pathname = usePathname();
  const { activeProject } = useProjectWorkspace();
  const projectId = activeProject?.id;
  const trackResearch = pathname === "/dashboard" || pathname.startsWith("/dashboard/sources") || pathname.startsWith("/dashboard/history");

  useEffect(() => {
    if (!trackResearch || !projectId) return;
    let disposed = false;
    let sessionId: string | null = null;
    let lastInteractionAt = Date.now();
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    let creating = false;

    const closeSession = async () => {
      const id = sessionId;
      sessionId = null;
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
      if (id) {
        await fetch("/api/analytics/session", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project_id: projectId, session_id: id }),
          keepalive: true,
        }).catch(() => undefined);
      }
    };

    const startSession = async () => {
      if (disposed || creating || sessionId || document.visibilityState !== "visible") return;
      creating = true;
      try {
        const response = await fetch("/api/analytics/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project_id: projectId }),
        });
        if (!response.ok) return;
        const data = await response.json() as { sessionId?: string };
        if (!data.sessionId) return;
        if (disposed || document.visibilityState !== "visible") {
          await fetch("/api/analytics/session", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_id: projectId, session_id: data.sessionId }),
            keepalive: true,
          }).catch(() => undefined);
          return;
        }
        sessionId = data.sessionId;
        heartbeat = setInterval(() => {
          if (!sessionId || document.visibilityState !== "visible" || Date.now() - lastInteractionAt > IDLE_LIMIT_MS) return;
          void fetch("/api/analytics/session", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_id: projectId, session_id: sessionId }),
          }).catch(() => undefined);
        }, HEARTBEAT_MS);
      } finally {
        creating = false;
      }
    };

    const onActivity = () => {
      const now = Date.now();
      const hadLongIdle = now - lastInteractionAt > IDLE_LIMIT_MS;
      lastInteractionAt = now;
      if (document.visibilityState !== "visible") return;
      if (hadLongIdle && sessionId) void closeSession().then(startSession);
      else void startSession();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void closeSession();
      else {
        lastInteractionAt = Date.now();
        void startSession();
      }
    };

    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity);
    window.addEventListener("scroll", onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    void startSession();

    return () => {
      disposed = true;
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("scroll", onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      void closeSession();
    };
  }, [projectId, trackResearch]);

  return null;
}

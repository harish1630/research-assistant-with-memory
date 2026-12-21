"use client";

import { useEffect, useState } from "react";
import { downloadSessionPdf, fetchHistory, saveAnswerFeedback, type ChatTurn } from "@/lib/api";
import { useProjectWorkspace } from "@/lib/projects";

export default function HistoryPage() {
  const { activeProject } = useProjectWorkspace();
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!activeProject?.id) return;
    let active = true;
    void fetchHistory(activeProject.id)
      .then((result) => {
        if (!active) return;
        setLoadedProjectId(activeProject.id);
        setHistory(result.history);
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadedProjectId(activeProject.id);
          setError(err instanceof Error ? err.message : "Failed to load chat history.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeProject?.id]);

  const currentHistory = loadedProjectId === activeProject?.id ? history : [];
  const isLoading = loading || Boolean(activeProject && loadedProjectId !== activeProject.id);

  const handleExportPdf = async () => {
    setError("");
    try {
      if (!activeProject?.id) throw new Error("Select a project before exporting.");
      await downloadSessionPdf(activeProject.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF export failed.");
    }
  };

  const handleRating = async (turnId: string, isHelpful: boolean) => {
    if (!activeProject?.id) return;
    setError("");
    try {
      await saveAnswerFeedback(turnId, activeProject.id, isHelpful);
      setHistory((current) => current.map((turn) => turn.id === turnId ? { ...turn, helpful: isHelpful } : turn));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save answer rating.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Workspace / {activeProject?.name ?? "Project"} / Research History</p>
          <h1 className="mt-2 text-3xl font-bold">{activeProject?.name ?? "Project"} history</h1>
          <p className="mt-2 text-slate-500">
            Your previous questions, answers, and cited sources.
          </p>
        </div>
        {currentHistory.length > 0 && (
          <button
            onClick={handleExportPdf}
            className="rounded-xl border border-indigo-600 px-4 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
          >
            Download PDF
          </button>
        )}
      </header>

      {error && (
        <div role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading ? (
        <p className="mt-8 text-sm text-slate-500">Loading chat history...</p>
      ) : currentHistory.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-7">
          <p className="text-slate-600">No saved questions yet.</p>
          <a href="/dashboard" className="mt-3 inline-block text-sm font-medium text-indigo-600">
            Ask your first question
          </a>
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          {currentHistory.map((turn) => (
            <article key={turn.id} className="rounded-2xl border border-slate-200 bg-white p-7">
              <time
                dateTime={turn.createdAt}
                className="text-xs text-slate-500"
              >
                {new Date(turn.createdAt).toLocaleString()}
              </time>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">You</p>
              <h2 className="mt-1 font-semibold">{turn.question}</h2>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-indigo-600">ANALYZER</p>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                {turn.answer}
              </p>
              {turn.sources.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className="text-sm font-semibold">Sources</p>
                  {turn.sources.map((source) => (
                    <a
                      key={source.url}
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 block break-all text-sm text-indigo-600"
                    >
                      {source.title}
                    </a>
                  ))}
                </div>
              )}
              <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                <span>Was this helpful?</span>
                <button type="button" aria-label="Mark answer helpful" aria-pressed={turn.helpful === true} onClick={() => void handleRating(turn.id, true)} className={`rounded-md px-2 py-1 ${turn.helpful === true ? "bg-emerald-100 text-emerald-800" : "hover:bg-slate-100"}`}>👍</button>
                <button type="button" aria-label="Mark answer not helpful" aria-pressed={turn.helpful === false} onClick={() => void handleRating(turn.id, false)} className={`rounded-md px-2 py-1 ${turn.helpful === false ? "bg-rose-100 text-rose-800" : "hover:bg-slate-100"}`}>👎</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

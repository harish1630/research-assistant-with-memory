"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  askQuestion,
  fetchHistory,
  fetchSources,
  saveAnswerFeedback,
  type ChatTurn,
} from "@/lib/api";
import { useProjectWorkspace } from "@/lib/projects";

const quickActions = [
  { label: "Summarize this project", icon: "✦", prompt: "Summarize the main findings across my saved sources. Cite the sources for each finding." },
  { label: "Find key themes", icon: "⌘", prompt: "Identify the most important themes across my saved sources and explain how they relate. Cite supporting sources." },
  { label: "Spot evidence gaps", icon: "◌", prompt: "Based on my saved sources, identify important unanswered questions or gaps in the evidence. Cite the sources you used." },
];

export default function Dashboard() {
  const { activeProject, loading: projectsLoading, error: projectError } = useProjectWorkspace();
  const activeProjectIdRef = useRef<string | null>(null);
  const [question, setQuestion] = useState("");
  const [historyCount, setHistoryCount] = useState(0);
  const [sourceCount, setSourceCount] = useState(0);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [partialAnswer, setPartialAnswer] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    activeProjectIdRef.current = activeProject?.id ?? null;
  }, [activeProject?.id]);

  useEffect(() => {
    if (!activeProject?.id) return;
    let active = true;
    void Promise.all([fetchSources(activeProject.id), fetchHistory(activeProject.id)])
      .then(([sourceData, historyData]) => {
        if (!active) return;
        setLoadedProjectId(activeProject.id);
        setSourceCount(sourceData.sources.length);
        setHistoryCount(historyData.history.length);
        setHistory(historyData.history);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load workspace.");
      });
    return () => { active = false; };
  }, [activeProject?.id]);

  const currentHistory = loadedProjectId === activeProject?.id ? history : [];
  const currentSourceCount = loadedProjectId === activeProject?.id ? sourceCount : 0;
  const currentHistoryCount = loadedProjectId === activeProject?.id ? historyCount : 0;

  const handleAskQuestion = async (overrideQuestion?: string) => {
    const projectId = activeProject?.id;
    const submittedQuestion = overrideQuestion ?? question.trim();
    if (!projectId || !submittedQuestion) return;
    setLoading(true);
    setPartialAnswer("");
    setError("");

    try {
      const turn = await askQuestion(submittedQuestion, projectId, 5, (text) => {
        if (activeProjectIdRef.current === projectId) {
          setPartialAnswer((previous) => previous + text);
        }
      });
      if (activeProjectIdRef.current !== projectId) return;
      setHistory((previous) => [turn, ...previous]);
      setHistoryCount((count) => count + 1);
      setQuestion("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Question processing failed.");
    } finally {
      setLoading(false);
      setPartialAnswer("");
    }
  };

  const handleRating = async (turnId: string, isHelpful: boolean) => {
    const projectId = activeProject?.id;
    if (!projectId) return;
    try {
      await saveAnswerFeedback(turnId, projectId, isHelpful);
      setHistory((current) => current.map((turn) => turn.id === turnId ? { ...turn, helpful: isHelpful } : turn));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save answer rating.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <p className="text-sm text-slate-500">Workspace / {activeProject?.name ?? "Project"}</p>
        <h1 className="mt-2 text-3xl font-bold">{activeProject?.name ?? "Research project"}</h1>
        <p className="mt-2 text-slate-500">
          Your research and conversations, saved in one place.
        </p>
      </header>

      {(error || projectError) && (
        <div role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error || projectError}
        </div>
      )}

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-sm font-medium text-slate-500">Knowledge Sources</p>
          <p className="mt-3 text-3xl font-bold">{projectsLoading || (activeProject && loadedProjectId !== activeProject.id) ? "…" : currentSourceCount}</p>
          <p className="mt-2 text-sm text-slate-400">Saved research sources.</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-sm font-medium text-slate-500">Research Questions</p>
          <p className="mt-3 text-3xl font-bold">{projectsLoading || (activeProject && loadedProjectId !== activeProject.id) ? "…" : currentHistoryCount}</p>
          <p className="mt-2 text-sm text-slate-400">Saved conversations.</p>
        </div>
      </div>

      <section className="ai-actions-panel mt-8 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">AI triggers</p>
            <h2 className="mt-2 text-xl font-semibold">Start with a research action</h2>
            <p className="mt-1 text-sm text-slate-500">Each action searches this project’s saved sources and streams a cited answer.</p>
          </div>
          {currentSourceCount === 0 && <Link href="/dashboard/sources" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">Add a source first</Link>}
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {quickActions.map((action, index) => (
            <button
              key={action.label}
              type="button"
              disabled={!currentSourceCount || loading || projectsLoading}
              onClick={() => void handleAskQuestion(action.prompt)}
              className="ai-trigger group flex min-h-24 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-left disabled:cursor-not-allowed disabled:opacity-50"
              style={{ animationDelay: `${index * 80}ms` }}
            >
              <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-lg text-indigo-600 transition group-hover:rotate-6">{action.icon}</span>
              <span className="text-sm font-semibold">{action.label}<small className="mt-1 block font-normal text-slate-500">Ask AI with your sources</small></span>
              <span aria-hidden="true" className="ml-auto text-slate-400 transition group-hover:translate-x-1">→</span>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-xl font-semibold">Research chat</h2>
            <p className="mt-1 text-sm text-slate-500">
              Recent saved questions help the assistant keep context.
            </p>
          </div>
          <Link
            href="/dashboard/history"
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            View saved chats
          </Link>
        </div>

        <div
          aria-live="polite"
          className="max-h-[55vh] min-h-56 space-y-6 overflow-y-auto p-6"
        >
          {currentHistory.length === 0 && !loading && loadedProjectId === activeProject?.id && (
            <p className="py-12 text-center text-sm text-slate-500">
              Ask your first question to start a saved research chat.
            </p>
          )}
          {[...currentHistory].reverse().map((turn) => (
            <article key={turn.id} className="space-y-4">
              <div className="ml-auto max-w-[85%] rounded-2xl bg-indigo-50 px-4 py-3">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">You</p>
                <p className="whitespace-pre-wrap text-sm text-slate-800">
                  {turn.question}
                </p>
              </div>
              <div className="max-w-[90%]">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-600">ANALYZER</p>
                <p className="whitespace-pre-wrap text-sm leading-7 text-slate-700">
                  {turn.answer}
                </p>
                {turn.sources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {turn.sources.map((source) => (
                      <a
                        key={source.url}
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="max-w-full truncate rounded-full border border-slate-200 px-3 py-1 text-xs text-indigo-600 hover:bg-indigo-50"
                        title={source.title}
                      >
                        {source.title}
                      </a>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                  <span>Helpful?</span>
                  <button type="button" aria-label="Mark answer helpful" aria-pressed={turn.helpful === true} onClick={() => void handleRating(turn.id, true)} className={`rounded-md px-2 py-1 ${turn.helpful === true ? "bg-emerald-100 text-emerald-800" : "hover:bg-slate-100"}`}>👍</button>
                  <button type="button" aria-label="Mark answer not helpful" aria-pressed={turn.helpful === false} onClick={() => void handleRating(turn.id, false)} className={`rounded-md px-2 py-1 ${turn.helpful === false ? "bg-rose-100 text-rose-800" : "hover:bg-slate-100"}`}>👎</button>
                </div>
              </div>
            </article>
          ))}
          {loading && (
            <div role="status" className="space-y-2 text-sm text-slate-500">
              <p>{partialAnswer ? "Writing answer..." : "Searching your sources and recent chats..."}</p>
              {partialAnswer && (
                <p className="whitespace-pre-wrap leading-7 text-slate-700">{partialAnswer}</p>
              )}
            </div>
          )}
        </div>

        <form
          className="border-t border-slate-100 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (question.trim() && !loading) {
              void handleAskQuestion();
            }
          }}
        >
          <label htmlFor="research-question" className="sr-only">
            Ask a question about your research
          </label>
          <div className="flex items-end gap-3 rounded-2xl border border-slate-300 p-2 focus-within:border-indigo-500">
            <textarea
              id="research-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Message your research assistant..."
              rows={2}
              disabled={loading || projectsLoading || !activeProject}
              className="min-h-12 flex-1 resize-y border-0 bg-transparent p-2 text-sm outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!question.trim() || loading || projectsLoading || !activeProject}
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? "Thinking..." : "Send"}
            </button>
          </div>
          <p className="mt-2 text-center text-xs text-slate-400">
            Answers use your saved research sources and cite supporting links.
          </p>
        </form>
      </section>
    </div>
  );
}

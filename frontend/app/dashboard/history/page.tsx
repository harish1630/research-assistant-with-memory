"use client";

import { useEffect, useState } from "react";
import { downloadSessionPdf, fetchHistory, type ChatTurn } from "@/lib/api";

export default function HistoryPage() {
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetchHistory()
      .then((result) => setHistory(result.history))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load chat history.");
      })
      .finally(() => setLoading(false));
  }, []);

  const handleExportPdf = async () => {
    setError("");
    try {
      await downloadSessionPdf(history);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF export failed.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Workspace / Research History</p>
          <h1 className="mt-2 text-3xl font-bold">Research History</h1>
          <p className="mt-2 text-slate-500">
            Your previous questions, answers, and cited sources.
          </p>
        </div>
        {history.length > 0 && (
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

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading chat history...</p>
      ) : history.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-7">
          <p className="text-slate-600">No saved questions yet.</p>
          <a href="/dashboard" className="mt-3 inline-block text-sm font-medium text-indigo-600">
            Ask your first question
          </a>
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          {history.map((turn) => (
            <article key={turn.id} className="rounded-2xl border border-slate-200 bg-white p-7">
              <time
                dateTime={turn.createdAt}
                className="text-xs text-slate-500"
              >
                {new Date(turn.createdAt).toLocaleString()}
              </time>
              <h2 className="mt-3 font-semibold">Q: {turn.question}</h2>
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
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

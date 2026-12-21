"use client";

import { useEffect, useRef, useState } from "react";
import { fetchSources, ingestSource, type SourceItem } from "@/lib/api";
import { useProjectWorkspace } from "@/lib/projects";

export default function SourcesPage() {
  const { activeProject } = useProjectWorkspace();
  const activeProjectIdRef = useRef<string | null>(null);
  const [url, setUrl] = useState("");
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    activeProjectIdRef.current = activeProject?.id ?? null;
  }, [activeProject?.id]);

  const loadSources = async (projectId: string) => {
    try {
      const result = await fetchSources(projectId);
      if (activeProjectIdRef.current !== projectId) return;
      setSources((current) => {
        const refreshedUrls = new Set(result.sources.map((source) => source.url));
        const recentlyAdded = current.filter((source) => !refreshedUrls.has(source.url));
        return [...recentlyAdded, ...result.sources];
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sources.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!activeProject?.id) return;
    let active = true;
    fetchSources(activeProject.id)
      .then((result) => {
        if (active) {
          setLoadedProjectId(activeProject.id);
          setSources(result.sources);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadedProjectId(activeProject.id);
          setError(err instanceof Error ? err.message : "Failed to load sources.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeProject?.id]);

  const currentSources = loadedProjectId === activeProject?.id ? sources : [];
  const isLoading = loading || Boolean(activeProject && loadedProjectId !== activeProject.id);

  const handleAddSource = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (!activeProject?.id) throw new Error("Select a project before adding a source.");
      const result = await ingestSource(url.trim(), activeProject.id);
      if (result.duplicate && result.data) {
        if (activeProjectIdRef.current !== activeProject.id) return;
        const existing: SourceItem = {
          url: result.data.url,
          title: result.data.title || result.data.url,
          chunk_count: result.data.chunks_stored ?? 0,
          preview: "Already saved in your research sources.",
        };
        setSources((current) => [
          existing,
          ...current.filter((item) => item.url !== existing.url),
        ]);
        setMessage(
          `Already saved: ${existing.title}. ${existing.chunk_count} ` +
            `${existing.chunk_count === 1 ? "chunk" : "chunks"} stored.`
        );
        setUrl("");
        await loadSources(activeProject.id);
        return;
      }
      if (!result.ok) {
        throw new Error(result.error || "Failed to add source.");
      }
      const added = result.data;
      if (!added || typeof added.chunks_stored !== "number") {
        throw new Error("The backend did not confirm how many chunks were stored.");
      }
      if (activeProjectIdRef.current !== activeProject.id) return;
      const source: SourceItem = {
        url: added.url,
        title: added.title || added.url,
        chunk_count: added.chunks_stored,
        preview: "Just added. Refreshing source details...",
      };
      setSources((current) => [
        source,
        ...current.filter((item) => item.url !== source.url),
      ]);
      setMessage(
        `Source added: ${source.title}. ${added.chunks_stored} ` +
          `${added.chunks_stored === 1 ? "chunk" : "chunks"} stored and ready for questions.`
      );
      setUrl("");
      await loadSources(activeProject.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Source ingestion failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <p className="text-sm text-slate-500">Workspace / {activeProject?.name ?? "Project"} / Sources</p>
        <h1 className="mt-2 text-3xl font-bold">{activeProject?.name ?? "Project"} sources</h1>
        <p className="mt-2 text-slate-500">
          Manage the websites your assistant uses to answer questions.
        </p>
      </header>

      {error && (
        <div role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="mt-6 rounded-xl bg-green-50 p-4 text-sm text-green-700">
          {message}
        </div>
      )}

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-7">
        <h2 className="text-xl font-semibold">Add Research Source</h2>
        <p className="mt-2 text-sm text-slate-500">
          Add a website URL to your research knowledge base.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com/article"
            aria-label="Research source URL"
            className="flex-1 rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500"
          />
          <button
            disabled={!url.trim() || saving || !activeProject}
            onClick={handleAddSource}
            className="rounded-xl bg-indigo-600 px-6 py-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? "Processing..." : "Add Source"}
          </button>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-7">
        <h2 className="text-xl font-semibold">Saved Sources</h2>
        {isLoading ? (
          <p className="mt-4 text-sm text-slate-500">Loading sources...</p>
        ) : currentSources.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No sources added yet.</p>
        ) : (
          <div className="mt-5 space-y-4">
            {currentSources.map((source) => (
              <article key={source.url} className="rounded-xl border border-slate-200 p-4">
                <h3 className="font-semibold">{source.title}</h3>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block break-all text-sm text-indigo-600"
                >
                  {source.url}
                </a>
                <p className="mt-2 text-sm text-slate-500">{source.chunk_count} chunks</p>
                <p className="mt-2 text-sm text-slate-600">{source.preview}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

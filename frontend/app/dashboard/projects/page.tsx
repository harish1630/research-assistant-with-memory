"use client";

import Link from "next/link";
import { useState } from "react";
import { useProjectWorkspace } from "@/lib/projects";

export default function ProjectsPage() {
  const { projects, activeProject, loading, error: loadError, selectProject, createProject, updateSystemMessage } = useProjectWorkspace();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingInstructions, setSavingInstructions] = useState<string | null>(null);
  const [savedInstructions, setSavedInstructions] = useState<string | null>(null);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await createProject(name.trim());
      setName("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the project.");
    } finally {
      setSaving(false);
    }
  };

  const saveInstructions = async (projectId: string, currentMessage: string) => {
    setSavingInstructions(projectId);
    setError("");
    setSavedInstructions(null);
    try {
      await updateSystemMessage(projectId, drafts[projectId] ?? currentMessage);
      setSavedInstructions(projectId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save project instructions.");
    } finally {
      setSavingInstructions(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <p className="text-sm text-slate-500">Workspace / Projects</p>
      <h1 className="mt-2 text-3xl font-bold">Research projects</h1>
      <p className="mt-2 text-slate-600">Keep sources, answers, and history in separate project spaces.</p>

      {(error || loadError) && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error || loadError}</p>}

      <form onSubmit={handleCreate} className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
        <label htmlFor="project-name" className="block text-sm font-semibold">Create a project</label>
        <p className="mt-1 text-sm text-slate-500">Each project gets its own saved sources and research chat.</p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input id="project-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required placeholder="For example, Climate policy review" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500" />
          <button type="submit" disabled={!name.trim() || saving || loading} className="rounded-xl bg-indigo-600 px-5 py-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{saving ? "Creating…" : "Create project"}</button>
        </div>
      </form>

      <section className="mt-8" aria-labelledby="projects-heading">
        <h2 id="projects-heading" className="text-lg font-semibold">Your projects</h2>
        {loading ? <p className="mt-4 text-sm text-slate-500">Loading projects…</p> : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {projects.map((project) => {
              const selected = activeProject?.id === project.id;
              return (
                <article key={project.id} className={`rounded-2xl border bg-white p-5 ${selected ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200"}`}>
                  <h3 className="truncate font-semibold">{project.name}</h3>
                  <p className="mt-2 text-sm text-slate-500">Created {new Date(project.createdAt).toLocaleDateString()}</p>
                  <button type="button" onClick={() => selectProject(project.id)} disabled={selected} className="mt-4 rounded-lg border border-indigo-600 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:border-slate-200 disabled:text-slate-500">{selected ? "Current project" : "Open project"}</button>
                  {selected && <Link href="/dashboard" className="ml-3 text-sm text-indigo-600 hover:underline">Go to research</Link>}
                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <label htmlFor={`system-message-${project.id}`} className="block text-sm font-semibold">System message</label>
                    <p className="mt-1 text-xs text-slate-500">Guide ANALYZER’s role and answer style for this project. Source citation rules still apply.</p>
                    <textarea id={`system-message-${project.id}`} value={drafts[project.id] ?? project.systemMessage ?? ""} onChange={(event) => { setDrafts((current) => ({ ...current, [project.id]: event.target.value })); setSavedInstructions(null); }} maxLength={4000} rows={4} placeholder="Example: Explain findings in plain language and highlight policy implications." className="mt-3 w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500" />
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">{(drafts[project.id] ?? project.systemMessage ?? "").length}/4000 characters{savedInstructions === project.id ? " · Saved" : ""}</span>
                      <button type="button" onClick={() => void saveInstructions(project.id, project.systemMessage ?? "")} disabled={savingInstructions === project.id} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{savingInstructions === project.id ? "Saving…" : "Save message"}</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

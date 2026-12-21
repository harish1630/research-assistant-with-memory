"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Project = { id: string; name: string; createdAt: string; systemMessage: string };

type ProjectContextValue = {
  projects: Project[];
  activeProject: Project | null;
  loading: boolean;
  error: string;
  selectProject: (projectId: string) => void;
  createProject: (name: string) => Promise<Project>;
  updateSystemMessage: (projectId: string, systemMessage: string) => Promise<void>;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectWorkspaceProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch("/api/projects", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load projects.");
        if (!active) return;

        let loadedProjects = data.projects as Project[];
        const accountId = data.userId as string;
        if (loadedProjects.length === 0) {
          const createResponse = await fetch("/api/projects", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "My first project" }),
          });
          const created = await createResponse.json();
          if (!createResponse.ok) throw new Error(created.error ?? "Could not create your first project.");
          loadedProjects = [created.project as Project];
        }

        if (!active) return;
        const remembered = window.localStorage.getItem(`research-project-${accountId}`);
        const selected = loadedProjects.find((project) => project.id === remembered) ?? loadedProjects[0];
        setUserId(accountId);
        setProjects(loadedProjects);
        setActiveProjectId(selected.id);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load projects.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const selectProject = (projectId: string) => {
    if (!projects.some((project) => project.id === projectId)) return;
    setActiveProjectId(projectId);
    if (userId) window.localStorage.setItem(`research-project-${userId}`, projectId);
  };

  const createProject = async (name: string) => {
    const response = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Could not create project.");
    const project = data.project as Project;
    setProjects((current) => [...current, project]);
    setActiveProjectId(project.id);
    if (userId) window.localStorage.setItem(`research-project-${userId}`, project.id);
    return project;
  };

  const updateSystemMessage = async (projectId: string, systemMessage: string) => {
    const response = await fetch("/api/projects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, systemMessage }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Could not save project instructions.");
    setProjects((current) => current.map((project) => project.id === projectId ? data.project as Project : project));
  };

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;
  const value = { projects, activeProject, loading, error, selectProject, createProject, updateSystemMessage };
  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProjectWorkspace() {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProjectWorkspace must be used inside ProjectWorkspaceProvider.");
  return value;
}

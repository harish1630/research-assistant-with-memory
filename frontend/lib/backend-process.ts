import { ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";

declare global {
  var __researchBackendStartPromise: Promise<void> | undefined;
  var __researchBackendChild: ChildProcess | undefined;
}

export function getBackendBaseUrl(): string {
  if (
    process.env.NODE_ENV === "development" &&
    process.env.ALLOW_REMOTE_BACKEND_IN_DEV !== "true"
  ) {
    return DEFAULT_BACKEND_URL;
  }
  return (process.env.BACKEND_API_URL || DEFAULT_BACKEND_URL).replace(/\/$/, "");
}

function resolveDirectories(): { frontendDir: string; projectRoot: string; backendDir: string } {
  const cwd = process.cwd();
  if (fs.existsSync(/*turbopackIgnore: true*/ path.join(cwd, "backend", "server", "bridge.py"))) {
    return {
      frontendDir: path.join(cwd, "frontend"),
      projectRoot: cwd,
      backendDir: path.join(cwd, "backend"),
    };
  }

  const nestedFrontend = path.join(cwd, "frontend");
  const nestedBackend = path.join(cwd, "backend");
  if (fs.existsSync(/*turbopackIgnore: true*/ path.join(nestedBackend, "server", "bridge.py"))) {
    return {
      frontendDir: nestedFrontend,
      projectRoot: cwd,
      backendDir: nestedBackend,
    };
  }

  return {
    frontendDir: cwd,
    projectRoot: path.resolve(cwd, ".."),
    backendDir: path.resolve(cwd, "..", "backend"),
  };
}

function resolvePythonExecutable(projectRoot: string): string {
  if (process.env.PYTHON_EXECUTABLE) {
    return process.env.PYTHON_EXECUTABLE;
  }

  if (process.platform === "win32") {
    // Prefer pythonw.exe so Windows never allocates or activates a console/Terminal window.
    const winPythonw = path.join(projectRoot, "venv", "Scripts", "pythonw.exe");
    if (fs.existsSync(/*turbopackIgnore: true*/ winPythonw)) {
      return winPythonw;
    }

    const winPython = path.join(projectRoot, "venv", "Scripts", "python.exe");
    if (fs.existsSync(/*turbopackIgnore: true*/ winPython)) {
      return winPython;
    }

    return "pythonw";
  }

  const unixVenv = path.join(projectRoot, "venv", "bin", "python");
  if (fs.existsSync(/*turbopackIgnore: true*/ unixVenv)) {
    return unixVenv;
  }

  return "python3";
}

function readBridgeLogTail(logFile: string): string {
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ logFile)) {
      return "";
    }
    const content = fs.readFileSync(/*turbopackIgnore: true*/ logFile, "utf-8");
    const lines = content.trim().split(/\r?\n/);
    return lines.slice(-8).join(" | ");
  } catch {
    return "";
  }
}

async function isHealthy(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: "GET",
      headers: { Connection: "close" },
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function isLocalBackend(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  } catch {
    return false;
  }
}

function formatFetchError(error: unknown, endpointPath: string): string {
  if (!(error instanceof Error)) {
    return `Backend request to ${endpointPath} failed.`;
  }

  const cause = error.cause as
    | { code?: string; message?: string }
    | undefined;
  const details = [cause?.code, cause?.message]
    .filter(Boolean)
    .join(": ");

  return details
    ? `${error.message} (${details})`
    : error.message;
}

function isTransientSocketError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = error.cause as { code?: string } | undefined;
  const code = cause?.code || "";
  return (
    error.message === "fetch failed" ||
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "UND_ERR_SOCKET"
  );
}

function getTimeoutForRequest(endpointPath: string, method?: string): number {
  if (endpointPath === "/sources" && method?.toUpperCase() === "POST") {
    return 600_000;
  }
  if (endpointPath === "/chat" || endpointPath === "/export/pdf") {
    return 180_000;
  }
  return 30_000;
}

export async function ensureBackendRunning(): Promise<void> {
  const baseUrl = getBackendBaseUrl();
  if (await isHealthy(baseUrl)) {
    return;
  }

  if (!isLocalBackend(baseUrl)) {
    throw new Error(`Backend at ${baseUrl} is unreachable.`);
  }

  if (!globalThis.__researchBackendStartPromise) {
    globalThis.__researchBackendStartPromise = (async () => {
      if (await isHealthy(baseUrl)) {
        return;
      }

      const { frontendDir, projectRoot, backendDir } = resolveDirectories();
      const pythonExe = resolvePythonExecutable(projectRoot);
      const bridgeScript = path.join(backendDir, "server", "bridge.py");
      const nextDir = path.join(frontendDir, ".next");
      const logFile = fs.existsSync(/*turbopackIgnore: true*/ nextDir)
        ? path.join(nextDir, "bridge.log")
        : path.join(frontendDir, "bridge.log");

      if (!fs.existsSync(/*turbopackIgnore: true*/ bridgeScript)) {
        throw new Error(`Backend bridge script not found at ${bridgeScript}`);
      }

      const parsed = new URL(baseUrl);
      const port = parsed.port || "8000";

      let spawnError: Error | null = null;
      let exitCode: number | null = null;

      const child = spawn(/*turbopackIgnore: true*/ pythonExe, [bridgeScript], {
        cwd: projectRoot,
        env: {
          ...process.env,
          BACKEND_HOST: parsed.hostname,
          BACKEND_PORT: port,
          BRIDGE_LOG_FILE: logFile,
        },
        detached: false,
        stdio: "ignore",
        windowsHide: true,
      });

      globalThis.__researchBackendChild = child;

      child.once("error", (err) => {
        spawnError = err;
      });
      child.once("exit", (code) => {
        exitCode = code;
        if (globalThis.__researchBackendChild === child) {
          globalThis.__researchBackendChild = undefined;
        }
      });

      process.once("exit", () => {
        try {
          child.kill();
        } catch {
          // ignore cleanup errors
        }
      });

      child.unref();

      for (let attempt = 0; attempt < 60; attempt += 1) {
        if (spawnError) {
          throw new Error(
            `Failed to launch Python bridge (${pythonExe}): ${(spawnError as Error).message}`
          );
        }
        if (exitCode !== null) {
          const logTail = readBridgeLogTail(logFile);
          throw new Error(
            `Python bridge exited early with code ${exitCode}.${
              logTail ? ` Log: ${logTail}` : ""
            }`
          );
        }

        await new Promise((resolve) => setTimeout(resolve, 500));
        if (await isHealthy(baseUrl)) {
          return;
        }
      }

      const logTail = readBridgeLogTail(logFile);
      throw new Error(
        `Timed out waiting for the local Python backend bridge to start.${
          logTail ? ` Log: ${logTail}` : ""
        }`
      );
    })().finally(() => {
      globalThis.__researchBackendStartPromise = undefined;
    });
  }

  return globalThis.__researchBackendStartPromise;
}

export async function proxyToBackend(
  endpointPath: string,
  init: RequestInit = {}
): Promise<Response> {
  await ensureBackendRunning();
  const baseUrl = getBackendBaseUrl();

  const headers = new Headers(init.headers);
  headers.set("Connection", "close");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const timeoutMs = getTimeoutForRequest(endpointPath, init.method);

  const send = () =>
    fetch(`${baseUrl}${endpointPath}`, {
      ...init,
      headers,
      cache: "no-store",
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });

  try {
    const response = await send();
    if (
      endpointPath === "/chat" &&
      [502, 503, 504].includes(response.status)
    ) {
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, 350));
      return await send();
    }
    return response;
  } catch (error) {
    if (isTransientSocketError(error)) {
      await ensureBackendRunning();
      try {
        return await send();
      } catch (retryError) {
        throw new Error(formatFetchError(retryError, endpointPath));
      }
    }
    throw new Error(formatFetchError(error, endpointPath));
  }
}

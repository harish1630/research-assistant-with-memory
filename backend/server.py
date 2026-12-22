import importlib
import os
from pathlib import Path
import signal
import subprocess
import sys

import uvicorn


BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent
FRONTEND_DIR = ROOT_DIR / "frontend"

# This file is named server.py next to the backend/server/ directory, so
# expose backend/server/ as __path__ so `uvicorn server.bridge:app --app-dir backend` works.
__path__ = [str(BACKEND_DIR / "server")]

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def start_frontend():
    command = (
        ["cmd", "/c", "npm", "run", "dev"]
        if os.name == "nt"
        else ["npm", "run", "dev"]
    )
    options = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" else {"start_new_session": True}
    return subprocess.Popen(command, cwd=FRONTEND_DIR, **options)


def stop_frontend(process):
    if process.poll() is not None:
        return

    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/PID", str(process.pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        os.killpg(process.pid, signal.SIGTERM)

    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


def main():
    bridge = importlib.import_module("server.bridge")
    port = int(os.getenv("PORT", os.getenv("BACKEND_PORT", "8000")))
    frontend = start_frontend()
    print(f"Backend: http://127.0.0.1:{port}/health", flush=True)
    print("Frontend: http://localhost:3000", flush=True)
    print("Frontend health: http://localhost:3000/api/health", flush=True)
    try:
        uvicorn.run(
            bridge.app,
            host="0.0.0.0",
            port=port,
            timeout_keep_alive=65,
            use_colors=False,
        )
    finally:
        stop_frontend(frontend)


if __name__ == "__main__":
    main()

import importlib.util
import os
from pathlib import Path
import signal
import subprocess
import sys

import uvicorn


BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent
FRONTEND_DIR = ROOT_DIR / "frontend"
BRIDGE_PATH = BACKEND_DIR / "server" / "bridge.py"

# This file is also named server.py, so importing ``server.bridge`` would
# resolve to this launcher instead of the ``server`` package directory.
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

spec = importlib.util.spec_from_file_location("research_backend_bridge", BRIDGE_PATH)
if spec is None or spec.loader is None:
    raise RuntimeError(f"Could not load backend bridge from {BRIDGE_PATH}")

bridge = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = bridge
spec.loader.exec_module(bridge)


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

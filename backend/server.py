import importlib.util
import os
from pathlib import Path
import sys

import uvicorn


BACKEND_DIR = Path(__file__).resolve().parent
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


def main():
    port = int(os.getenv("PORT", os.getenv("BACKEND_PORT", "8000")))
    uvicorn.run(
        bridge.app,
        host="0.0.0.0",
        port=port,
        timeout_keep_alive=65,
        use_colors=False,
    )


if __name__ == "__main__":
    main()

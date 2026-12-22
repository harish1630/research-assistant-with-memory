"""Shortcut for starting the backend and frontend together."""

from pathlib import Path
import runpy


if __name__ == "__main__":
    backend_launcher = Path(__file__).resolve().parent / "backend" / "server.py"
    runpy.run_path(str(backend_launcher), run_name="__main__")

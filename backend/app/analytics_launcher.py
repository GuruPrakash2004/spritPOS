"""Starts the Analytical Dashboard service (backend/analytics, 127.0.0.1:8767) together with the backend, so a shop needs one thing to start.

On startup, when backend/analytics has its own virtual environment (.venv, made by `uv sync`) and config/settings.toml, a small supervisor
thread runs `python -m app` there and starts it again if it exits. If something already answers GET /health on its port (started by hand, by
install-service.ps1 or as a service) nothing is started. The service is stopped when the backend stops. Its output goes to
backend/analytics/data/autostart.log. It runs as the same Windows user as the backend.
ANALYTICS_AUTOSTART=0 turns this off (e.g. when the module runs as its own service); ANALYTICS_DIR / ANALYTICS_PYTHON point elsewhere.
The module is not started when it is not set up here (no venv or no settings): the Analytical Dashboard menu then says so, as before.
"""
import logging
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

import httpx

logger = logging.getLogger("vlqms.analytics")

DEFAULT_PORT = 8767
MAX_QUICK_FAILURES = 5   # exits within QUICK seconds of starting, in a row, before it is left alone
QUICK = 15

_stop = threading.Event()
_proc: subprocess.Popen | None = None
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def folder() -> Path:
    """Folder."""
    return Path(os.environ.get("ANALYTICS_DIR") or Path(__file__).resolve().parent.parent / "analytics")


def python_exe() -> Path:
    """Python exe."""
    if os.environ.get("ANALYTICS_PYTHON"):
        return Path(os.environ["ANALYTICS_PYTHON"])
    venv = folder() / ".venv"
    return venv / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")


def port() -> int:
    """The port in the module's settings.toml (`port = 8767`), else the default."""
    try:
        m = re.search(r"^\s*port\s*=\s*(\d+)", (folder() / "config" / "settings.toml").read_text(encoding="utf-8"), re.M)
    except OSError:
        return DEFAULT_PORT
    return int(m.group(1)) if m else DEFAULT_PORT


def should_start() -> bool:
    """Should start."""
    if os.environ.get("ANALYTICS_AUTOSTART", "1") == "0":
        return False
    return python_exe().exists() and (folder() / "config" / "settings.toml").exists()


def _answering(p: int) -> bool:
    """Whether the module already answers there (any HTTP answer counts; only a refused connection does not)."""
    try:
        httpx.get(f"http://127.0.0.1:{p}/analytics/health", timeout=2.0)
        return True
    except httpx.HTTPError:
        return False


def _supervise(p: int) -> None:
    """Supervise."""
    global _proc
    failures = 0
    log_path = folder() / "data" / "autostart.log"
    while not _stop.is_set():
        started = time.monotonic()
        try:
            log_path.parent.mkdir(parents=True, exist_ok=True)
            with open(log_path, "ab") as log:
                _proc = subprocess.Popen([str(python_exe()), "-m", "app"], cwd=str(folder()), creationflags=_NO_WINDOW,
                                         stdin=subprocess.DEVNULL, stdout=log, stderr=log)
                logger.info("Analytical Dashboard service started on port %s", p)
                _proc.wait()
        except OSError as exc:
            logger.warning("Analytical Dashboard service could not start: %s", exc)
        if _stop.is_set():
            return
        failures = failures + 1 if time.monotonic() - started < QUICK else 0
        if failures >= MAX_QUICK_FAILURES:
            logger.warning("Analytical Dashboard service keeps stopping at once; not starting it again (see %s)", log_path)
            return
        logger.info("Analytical Dashboard service exited; restarting")
        _stop.wait(5)


def start() -> bool:
    """Start the module with the backend. Returns True when this call started a supervisor. Never raises."""
    try:
        if not should_start():
            return False
        p = port()
        if _answering(p):
            logger.info("Analytical Dashboard service already running on port %s", p)
            return False
        _stop.clear()
        threading.Thread(target=_supervise, args=(p,), name="analytics-service", daemon=True).start()
        return True
    except Exception:   # noqa: BLE001 - the dashboard must never keep the backend from starting
        logger.exception("Analytical Dashboard service could not be started")
        return False


def stop() -> None:
    """Stop."""
    global _proc
    _stop.set()
    proc, _proc = _proc, None
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()

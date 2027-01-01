"""Starts the Crystal Reports bridge together with the backend (Windows, bridge on this PC), so a server needs one service.

On startup, on Windows with the built tools/rptbridge/bin/RptBridge.exe, a small supervisor thread runs the bridge on
127.0.0.1:8765 (or the port of RPT_BRIDGE_URL when one is set) with the key RPT_BRIDGE_KEY, or one made up at start, and
starts it again whenever it exits (it exits by itself when a report hangs, see tools/rptbridge/Program.cs). If a bridge
already answers on that port and accepts our key (started by hand or as a service) nothing is started; one that refuses
a made-up key is a leftover of an earlier run and is replaced (never when RPT_BRIDGE_KEY is set: that one is not ours to
kill). The bridge is stopped when the backend stops, and runs as the same Windows user as the backend: for a direct print
to a network printer, run the backend service as a user who has that printer added.
RPT_BRIDGE_AUTOSTART=0 turns this off (e.g. when the bridge runs as its own Windows service on this PC).
"""
import logging
import os
import subprocess
import sys
import threading
import time
from urllib.parse import urlparse

import httpx

from ..reports import rpt_barcode, rpt_bridge, rpt_dsr, rpt_stock, rpt_zeroitems
from .. import store

logger = logging.getLogger("vlqms.bridge")
EXE = rpt_bridge.EXE

_stop = threading.Event()
_proc: subprocess.Popen | None = None
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _answering(base: str) -> bool:
    """Whether something already listens there (any HTTP answer counts; only a refused connection does not)."""
    try:
        httpx.get(base, timeout=2.0)
        return True
    except httpx.HTTPError:
        return False


def _key_accepted(base: str) -> bool | None:
    """Whether the bridge answering there accepts our key (GET /health): True, False (wrong key), None (no answer)."""
    try:
        r = httpx.get(base + "/health", headers={"X-Bridge-Key": rpt_bridge.key()}, timeout=2.0)
    except httpx.HTTPError:
        return None
    return r.status_code != 401


def _ready(base: str) -> bool | None:
    """Whether the bridge there accepts our key AND has finished its start-up (GET /health "ready"): True, False (starting or wrong key),
    None (no answer). A bridge built before the ready flag existed has none and counts as ready."""
    try:
        r = httpx.get(base + "/health", headers={"X-Bridge-Key": rpt_bridge.key()}, timeout=2.0)
    except httpx.HTTPError:
        return None
    if r.status_code != 200:
        return False
    try:
        return bool(r.json().get("ready", True))
    except ValueError:
        return True


def _port() -> int | None:
    """Port."""
    u = urlparse(rpt_bridge.url())
    if (u.hostname or "") not in rpt_bridge.LOOPBACK:
        return None
    return u.port or 8765


def _kill_stale(port: int) -> bool:
    """Stop leftover RptBridge.exe processes (a bridge of an earlier backend run holds the port with a key this run
    doesn't know). Returns True once the port is free."""
    subprocess.run(["taskkill", "/IM", EXE.name, "/F"], capture_output=True, creationflags=_NO_WINDOW)
    for _ in range(10):
        if not _answering(f"http://127.0.0.1:{port}"):
            return True
        time.sleep(0.3)
    return False


def should_start() -> int | None:
    """The port to start the bridge on, or None when it should not be started from here."""
    if sys.platform != "win32" or os.environ.get("RPT_BRIDGE_AUTOSTART", "1") == "0":
        return None
    if not EXE.exists():
        return None
    return _port()


KEEP_REPORTS = 12   # how many reports the bridge keeps open (KeepReports in tools/rptbridge/Program.cs)


def _warm_engine(base: str) -> None:
    """Phase 1, as soon as the bridge listens and BEFORE the database data is loaded: load one small .rpt (no database logon) so
    Crystal's runtime start-up (~10 s, the cost of the first load in a process) is paid while the backend loads its data, not
    by the first print. The bridge's /warm with files and no logon just loads and disposes the report."""
    # A report that is known to load cleanly, never "the smallest file": some formats (RptItemSalesDay.rpt here) hang a bare load
    # and the bridge's watchdog then kills the whole bridge after 55 s.
    on_disk = {f.lower(): f for f in rpt_bridge.rpt_files()}
    known = next((on_disk[n.lower()] for n in (*rpt_dsr.FILES, *rpt_stock.FILES, "FMTSINV.rpt") if n.lower() in on_disk), None)
    if not known:
        return
    started = time.perf_counter()
    httpx.post(base + "/warm", json={"folder": str(rpt_bridge.folder()), "files": [known]},
               headers={"X-Bridge-Key": rpt_bridge.key()}, timeout=170)
    logger.info("Crystal Reports engine started in %.1f s (before the first print needs it)", time.perf_counter() - started)


def _warm_files() -> list[str]:
    """The reports to keep open, most needed first, at most what the bridge keeps: the shop's Doc Designer print options, then the
    Daily Summary and Stock Balance formats, the sales invoice and physical stock formats. Names as they are on disk."""
    on_disk = {f.lower(): f for f in rpt_bridge.rpt_files()}
    wanted = [str(o.get("CrptFileName") or "").strip() for o in store.UTL_OPTIONS]
    wanted = [w if w.lower().endswith(".rpt") else w + ".rpt" for w in wanted if w]
    wanted += [*rpt_barcode.formats(), *rpt_dsr.FILES, *rpt_stock.FILES, "FMTSINV.rpt", "fmtPSE.rpt", *rpt_zeroitems.FILES]
    files: list[str] = []
    for w in wanted:
        real = on_disk.get(w.lower())
        if real and real not in files:
            files.append(real)
    return files[:KEEP_REPORTS]


def _warm_up(port: int) -> None:
    """Crystal's first report load in a new process takes ~10 s and each report's first open ~1 s (load + database logon). Two steps
    right after the bridge starts: (1) start Crystal's engine at once, in parallel with the data load; (2) once the Doc Designer's
    options are in, open the reports this shop prints and KEEP them, so the first real print is as fast as the rest (the desktop
    keeps its Crystal runtime and reports loaded the same way)."""
    base = f"http://127.0.0.1:{port}"
    for _ in range(40):   # wait for the listener
        if _key_accepted(base) is not None or _stop.wait(0.5):
            break
    for _ in range(300):   # then for the bridge's own start-up (Windows' first printer call can take a minute): its requests wait for it anyway
        if _ready(base) is not False or _stop.wait(1):
            break
    try:
        _warm_engine(base)
    except Exception as exc:   # noqa: BLE001 - warm-up is only a speed-up
        logger.info("Crystal Reports engine warm-up skipped: %s", exc)
    for _ in range(60):   # the designer's options arrive with the data load
        if store.UTL_OPTIONS or _stop.wait(1):
            break
    try:
        files = _warm_files()
        if not files:
            return
        job = {"folder": str(rpt_bridge.folder()), "table_prefix": rpt_bridge.table_prefix(),
               "logon": rpt_bridge._logon(), "parameters": rpt_bridge.company_parameters(),
               "label_values": rpt_bridge.label_values(), "address_lines": rpt_bridge.address_lines(),
               "layout_printer": rpt_bridge.layout_printer()}   # the kept reports are already on the preview's layout printer
        # ONE report per /warm call. The bridge runs one request at a time and kills itself when a request passes 55 s, so a single call
        # for a dozen reports (each 1-4 s on a busy database, after the ~10 s engine start) could run past that, kill the bridge, and
        # the restart would try the same again: a bridge that never answers. Per report, a slow or hung format costs only itself.
        kept, failures = 0, 0
        for name in files:
            if _stop.is_set():
                return
            try:
                r = httpx.post(base + "/warm", json={**job, "files": [name]}, headers={"X-Bridge-Key": rpt_bridge.key()}, timeout=70)
                kept += int(r.json().get("kept") or 0)
                failures = 0
            except Exception as exc:   # noqa: BLE001 - this report is just not kept; the rest still are
                failures += 1
                logger.info("Crystal Reports bridge could not keep %s ready: %s", name, exc.__class__.__name__)
                if failures >= 3 or not wait_ready(60):   # the bridge restarted (or keeps failing): leave the rest to the first real print
                    break
        logger.info("Crystal Reports bridge warmed up: %s of %s report(s) kept", kept, len(files))
    except Exception as exc:   # noqa: BLE001 - warm-up is only a speed-up
        logger.info("Crystal Reports bridge warm-up skipped: %s", exc)


def _supervise(port: int) -> None:
    """Supervise."""
    global _proc
    env = {**os.environ, "RPT_BRIDGE_KEY": rpt_bridge.key()}
    while not _stop.is_set():
        try:
            _proc = subprocess.Popen([str(EXE), str(port)], cwd=str(EXE.parent), env=env, creationflags=_NO_WINDOW,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            logger.info("Crystal Reports bridge started on port %s", port)
            threading.Thread(target=_warm_up, args=(port,), name="rpt-bridge-warm", daemon=True).start()
            _proc.wait()
        except OSError as exc:
            logger.warning("Crystal Reports bridge could not start: %s", exc)
        if not _stop.wait(3):   # it exited (a hung report); start it again
            logger.info("Crystal Reports bridge exited; restarting")


def start() -> None:
    """Start."""
    port = should_start()
    if port is None:
        return
    base = f"http://127.0.0.1:{port}"
    if _answering(base):
        if _key_accepted(base) is not False:
            logger.info("Crystal Reports bridge already running on port %s", port)
            threading.Thread(target=_warm_up, args=(port,), name="rpt-bridge-warm", daemon=True).start()   # a kept report is just reused
            return
        if os.environ.get("RPT_BRIDGE_KEY", "").strip():   # run by hand with the key from .env: not ours to kill
            logger.warning("A bridge on port %s refuses RPT_BRIDGE_KEY: prints will fail until the keys match", port)
            return
        logger.info("A bridge from an earlier run holds port %s with another key; replacing it", port)
        if not _kill_stale(port):
            logger.warning("Could not stop the old bridge on port %s: prints will fail until it is closed", port)
            return
    _stop.clear()
    threading.Thread(target=_supervise, args=(port,), name="rpt-bridge", daemon=True).start()


def wait_ready(seconds: float = 60) -> bool:
    """Wait until the bridge this backend runs accepts our key again (it is restarting after a hung report or a restart request).
    False at once when the bridge is not ours to wait for (started by hand, a service, the built-in print), or on timeout."""
    port = _port()
    if port is None or _proc is None or _stop.is_set():
        return False
    base = f"http://127.0.0.1:{port}"
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if _proc is not None and _proc.poll() is None and _ready(base) is True:
            return True
        if _stop.wait(0.5):
            return False
    return False


_restart_lock = threading.Lock()
_last_restart = 0.0


def _take_over() -> bool:
    """A bridge left running by an earlier backend run (a restart or --reload reuses it) has no process handle here, so it could never be
    restarted and would keep running out of memory. When it is ours (no RPT_BRIDGE_KEY in .env and it accepts the key we made), stop
    it and start one this backend supervises. False for a bridge run by hand or as a service."""
    port = should_start()
    if port is None or os.environ.get("RPT_BRIDGE_KEY", "").strip():
        return False
    if _key_accepted(f"http://127.0.0.1:{port}") is not True or not _kill_stale(port):
        return False
    _stop.clear()
    threading.Thread(target=_supervise, args=(port,), name="rpt-bridge", daemon=True).start()
    return True


def restart(reason: str = "") -> bool:
    """Stop the bridge this backend started and wait until the supervisor has a fresh one answering (Crystal's engine can run out of its own
    memory after many reports: "Memory full. Not enough memory for operation"; a new process starts clean). Returns True when a bridge
    that accepts our key is answering again, False when the bridge is not ours to restart (started by hand, a service, or the built-in
    service) or did not come back. A bridge reused from an earlier backend run is ours too (_take_over). Safe to call from several requests at once: a restart made in the last 15 s is reused."""
    global _last_restart
    port = _port()
    if port is None or _stop.is_set():
        return False
    base = f"http://127.0.0.1:{port}"
    with _restart_lock:
        if time.monotonic() - _last_restart > 15:
            logger.warning("Restarting the Crystal Reports bridge%s", f" ({reason})" if reason else "")
            if _proc is None:
                if not _take_over():
                    logger.warning("The Crystal Reports bridge was not started by this backend: close RptBridge.exe (or restart its service)")
                    return False
                _last_restart = time.monotonic()
            elif _proc.poll() is None:
                _last_restart = time.monotonic()
                _proc.terminate()
                try:
                    _proc.wait(5)
                except subprocess.TimeoutExpired:
                    _proc.kill()
        elif _proc is None:
            return False
        deadline = time.monotonic() + 60
        time.sleep(0.5)
        while time.monotonic() < deadline:   # the supervisor starts the next one after 3 s
            if _key_accepted(base) is True and _proc is not None and _proc.poll() is None:
                return True
            time.sleep(0.5)
    logger.warning("The Crystal Reports bridge did not come back within 60 s")
    return False


def stop() -> None:
    """Stop."""
    _stop.set()
    if os.environ.get("RPT_BRIDGE_KEEP_ALIVE") == "1":
        return   # leave the bridge running: the next backend start recognises it by its saved key and reuses it (no slow start-up again)
    if _proc and _proc.poll() is None:
        _proc.terminate()
        try:
            _proc.wait(5)
        except subprocess.TimeoutExpired:
            _proc.kill()

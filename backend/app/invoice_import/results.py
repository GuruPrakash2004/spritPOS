"""Purchase Bill → Import PDF: the last readings are kept so a bill can be reopened without paying the AI again.

Stored in backend/data/invoice_results_<database>.json (no database table), newest first, at most KEEP of them.
Only what the review screen needs is kept (the parsed bill); nothing here is a document of the shop.
"""
import json
import os
import re
import threading
import uuid
from datetime import datetime
from pathlib import Path

from .. import db

KEEP = 10
_lock = threading.Lock()


def _path() -> Path:
    """The results file of the connected database."""
    base = Path(os.getenv("HELD_BILLS_DIR") or Path(__file__).resolve().parent.parent / "data")
    return base / f"invoice_results_{re.sub(r'[^A-Za-z0-9_.-]', '_', db.DB_NAME or 'shop')}.json"


def _load() -> list[dict]:
    """All saved readings, newest first ([] when none or the file is unreadable)."""
    try:
        data = json.loads(_path().read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def save(file_name: str, parsed: dict, cost: float = 0.0) -> str:
    """Keep a reading and return its id; the oldest beyond KEEP are dropped."""
    entry = {"id": uuid.uuid4().hex[:12], "saved": datetime.now().isoformat(timespec="seconds"), "file_name": file_name, "cost": cost, "parsed": parsed}
    with _lock:
        rows = [entry] + _load()
        path = _path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(rows[:KEEP], ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, path)
    return entry["id"]


def listing() -> list[dict]:
    """A short line for each saved reading (no lines): id, when, file, supplier, invoice no., value, line count."""
    out = []
    for r in _load():
        h = (r.get("parsed") or {}).get("header") or {}
        out.append({"id": r["id"], "saved": r.get("saved", ""), "file_name": r.get("file_name", ""),
                    "supplier": (h.get("supplier") or {}).get("name") or h.get("supplier_name_on_bill") or "",
                    "invoice_no": h.get("supplier_inv_no", ""), "value": h.get("supplier_inv_value", 0),
                    "lines": len((r.get("parsed") or {}).get("lines") or [])})
    return out


def get(result_id: str) -> dict | None:
    """One saved reading, as /parse returned it (with its file name and cost), or None."""
    for r in _load():
        if r["id"] == result_id:
            return {**r["parsed"], "file_name": r.get("file_name", ""), "cost": r.get("cost", 0), "result_id": r["id"]}
    return None

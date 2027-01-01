"""Held sales bills in direct mode.

The desktop keeps a held bill's lines in an XML file on its own PC and only a name row (UtlHoldBill) in the database, so no desktop table can
hold a web bill's lines. Direct mode therefore saves them as JSON through app/kept.py (dbo.Web_AppSetting, or
backend/data/held_bills_<database>.json when that table can't be made), so held bills survive a restart. They are rewritten only when one is
added, released or discarded, and read back at start-up.
"""
import hashlib
import json
import logging
import os
import re
from pathlib import Path

from .. import db, kept, store

logger = logging.getLogger("vlqms.held")
_last = ""   # hash of what the file holds now


def _path() -> Path:
    """Path."""
    base = Path(os.getenv("HELD_BILLS_DIR") or Path(__file__).resolve().parents[2] / "data")
    name = re.sub(r"[^A-Za-z0-9_.-]", "_", db.DB_NAME or "shop")
    return base / f"held_bills_{name}.json"


def _held() -> dict:
    """Held."""
    return {no: d for no, d in store.DOCS["sales_invoice"].items() if d.get("status") == "HOLD"}


def dump_if_changed() -> bool:
    """Write the held bills to the file when they differ from what it holds. Returns True when it wrote. Never raises: a bill is already saved."""
    global _last
    try:
        text = json.dumps(_held(), sort_keys=True, default=str)
        digest = hashlib.sha256(text.encode()).hexdigest()
        if digest == _last:
            return False
        kept.write("held_bills", _path(), text)
        _last = digest
        return True
    except Exception:   # noqa: BLE001
        logger.exception("Held bills could not be saved")
        return False


def restore() -> int:
    """Read the file back into memory at start-up; returns how many held bills were restored. The HOLD number series continues after the highest."""
    global _last
    try:
        text = kept.read("held_bills", _path())
        if text is None:
            _last = hashlib.sha256(json.dumps({}, sort_keys=True).encode()).hexdigest()
            return 0
        held = json.loads(text)
    except Exception:   # noqa: BLE001
        logger.exception("Saved held bills could not be read")
        return 0
    n = 0
    for no, doc in held.items():
        if no not in store.DOCS["sales_invoice"]:
            store.DOCS["sales_invoice"][no] = doc
            n += 1
        try:
            seq = int(no.rsplit("-", 1)[1])
            store._seq["hold"].value = max(store._seq["hold"].value, seq + 1)
        except (IndexError, ValueError):
            pass
    _last = hashlib.sha256(json.dumps(_held(), sort_keys=True, default=str).encode()).hexdigest()
    logger.info("Restored %d held bill(s)", n)
    return n

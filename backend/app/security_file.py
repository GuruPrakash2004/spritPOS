"""Admin Master -> Login Settings and the additional ADMIN password in direct mode.

The desktop database has no table for them, so app/kept.py saves them (dbo.Web_AppSetting; the password only as its hash),
or in backend/data/security_<database>.json when the table can't be made.
"""
import json
import os
import re
from pathlib import Path

from . import db, kept, store


def _path() -> Path:
    """This database's file."""
    base = Path(os.getenv("SECURITY_DIR") or Path(__file__).resolve().parents[1] / "data")
    name = re.sub(r"[^A-Za-z0-9_.-]", "_", db.DB_NAME or "shop")
    return base / f"security_{name}.json"


def write() -> None:
    """Keep the current settings. Raises when they can't be saved, so the request says "not saved"."""
    kept.write("security", _path(), json.dumps(store.SECURITY, sort_keys=True))


def restore() -> None:
    """Load the settings at start-up, saving an empty set when there is none. Damaged text stops the load: starting
    without it would quietly drop the additional ADMIN password."""
    text = kept.read("security", _path())
    if text is None:
        write()
        return
    store.SECURITY.update(json.loads(text))

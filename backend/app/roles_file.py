"""Admin Master -> roles, their Add/Edit/Delete rights and field rights in direct mode.

The desktop database has no table for these, so app/kept.py saves them (dbo.Web_AppSetting), or in
backend/data/roles_<database>.json when the table can't be made. Only what was changed is kept, so roles
the app ships with still pick up new screens after an update. A user's role chosen in Admin Master is kept too: the
desktop's MstUser can only hold a role that MstROLE has.
"""
import json
import os
import re
from pathlib import Path

from . import db, kept, store

TABLES = ("ROLES", "ROLE_RIGHTS")   # row changes that belong in this file, not in the database


def _path() -> Path:
    """This database's file."""
    base = Path(os.getenv("SECURITY_DIR") or Path(__file__).resolve().parents[1] / "data")
    name = re.sub(r"[^A-Za-z0-9_.-]", "_", db.DB_NAME or "shop")
    return base / f"roles_{name}.json"


def _read() -> dict:
    """What is saved (empty sections when there is nothing)."""
    data = json.loads(kept.read("roles", _path()) or "{}")
    return {key: data.get(key, {}) for key in ("roles", "role_rights", "field_rights", "user_roles")}


def pending() -> str | None:
    """The file's new content when this run's changes differ from it, else None."""
    old = _read()
    new = json.loads(json.dumps(old))
    for table, key in (("ROLES", "roles"), ("ROLE_RIGHTS", "role_rights")):
        for name in store.EDITS.get(table, ()):
            new[key][name] = getattr(store, table).get(name)   # None: deleted or renamed away
    new["field_rights"] = store.FIELD_RIGHTS
    for code in store.EDITS.get("USERS", ()):
        user = store.USERS.get(code)
        if user and user.get("role_set_in_web"):
            new["user_roles"][code] = user["role"]
        else:
            new["user_roles"].pop(code, None)
    text = json.dumps(new, sort_keys=True)
    return None if text == json.dumps(old, sort_keys=True) else text


def write(text: str) -> None:
    """Save it. Raises when it can't, so the request says "not saved"."""
    kept.write("roles", _path(), text)


def restore() -> None:
    """Lay what is saved over the freshly loaded roles and users. Damaged text stops the load: starting without it
    would quietly give roles their old access back."""
    if kept.read("roles", _path()) is None:
        write(json.dumps(_read()))
        return
    data = _read()
    for table, key in (("ROLES", "roles"), ("ROLE_RIGHTS", "role_rights")):
        target = getattr(store, table)
        for name, value in data[key].items():
            if value is None:
                target.pop(name, None)
            else:
                target[name] = value
    store.FIELD_RIGHTS.clear()
    store.FIELD_RIGHTS.update(data["field_rights"])
    for code, role in data["user_roles"].items():
        if code in store.USERS and role in store.ROLES:
            store.USERS[code].update(role=role, role_set_in_web=True)

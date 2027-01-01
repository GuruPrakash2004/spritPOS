"""Admin Master (Security) → Show password: an Administrator reads a user's current password, for a user who has forgotten it.

Only the desktop's MstUser.LoginPwd can be read back (its reversible cipher, app/legacy_crypto.py). The web's own PBKDF2
hashes can't be reversed: where the hash is all there is, the Administrator sets a new password instead. The caller
confirms with the admin password, and every look is written to the audit log (never the password itself).
"""
import base64
import binascii

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import admin_audit, db, legacy_crypto, security, store
from .auth import require_admin

router = APIRouter(prefix="/admin", tags=["Admin Master"])


class RevealPasswordIn(BaseModel):
    """Whose password, and the caller's admin password (encrypted for "admin")."""
    user: str = Field(min_length=1, max_length=20)
    admin_password: str = Field("", max_length=1000)


def _stored_password(u: dict) -> str | None:
    """The user's current password as the desktop keeps it, or None when it can't be read back."""
    if db.configured() and not db.use_web_tables():   # MstUser is the only place the password is kept
        rows = db.fetchall("SELECT LoginPwd FROM MstUser WHERE UserCode = ?", (u["user"],))
        stored = (rows[0].get("LoginPwd") or "").strip() if rows else ""
    else:   # a web hash is what signs the user in; a desktop value reloaded beside it may be out of date
        stored = "" if u.get("password_hash") else u.get("legacy_password") or ""
    if not stored:
        return None
    plain = legacy_crypto.decrypt(stored)
    if plain is None:   # the older plain base64 form
        try:
            plain = base64.b64decode(stored, validate=True).decode("ascii")
        except (binascii.Error, ValueError):
            return None
    return plain if plain.isprintable() else None


@router.post("/reveal-password")
def reveal_password(body: RevealPasswordIn, current_admin: dict = Depends(require_admin)):
    """Return a user's current password to an Administrator who confirms with the admin password."""
    security.check_admin_password(current_admin, body.admin_password)
    u = store.USERS.get(body.user.strip().upper())
    if not u:
        raise HTTPException(404, f"User '{body.user}' not found")
    password = _stored_password(u)
    if password is None:
        raise HTTPException(422, "This password can't be read back. Set a new one in New password and save the user.")
    admin_audit.record("Admin Master (Security)", "Password viewed", u["user"], "", "password shown to an Administrator")
    return {"user": u["user"], "password": password}

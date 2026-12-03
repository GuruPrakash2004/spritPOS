"""Menu links to the "migration and dashboard" module (Transfer Data to Google Sheets, Analytical Dashboard, its Settings).

The module is a separate small service (backend/analytics/, port 8767) behind the same address at /analytics. This app signs the
user in to it with a one-time link: an HS256 token with the user's code, name and role, valid 2 minutes, used once (the module checks it).
The link secret is the module's secrets/link-secret: its file path is ANALYTICS_LINK_SECRET_FILE in .env (or the value itself in MD_LINK_SECRET).
It is read here only to sign, never sent to the browser. Nothing is written to the shop's database.
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query

from .auth import can_use, get_current_user
from ..store import ADMIN_ROLE

router = APIRouter(prefix="/analytics", tags=["Analytics"])

BASE_PATH = os.environ.get("ANALYTICS_BASE_PATH", "/analytics")
PAGES = {   # page -> (module the role needs, path inside the module)
    "transfer": (None, "/transfer"),   # Administrator only (Global Settings → Google Sheets)
    "dashboard": ("Analytical Dashboard", "/"),
    "settings": (None, "/settings"),   # Administrator only
}


def _b64(data: bytes) -> str:
    """B64."""
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _secret() -> bytes:
    """Secret."""
    path = os.environ.get("ANALYTICS_LINK_SECRET_FILE", "").strip()
    value = os.environ.get("MD_LINK_SECRET", "").strip()
    if path:
        try:
            value = Path(path).read_text(encoding="utf-8").strip()
        except OSError:
            value = ""
    if not value:
        raise HTTPException(503, "The analytics module is not set up on this server (ANALYTICS_LINK_SECRET_FILE is not set in .env).")
    return value.encode()


def module_link(user: dict, page: str, embed: bool = False) -> str:
    """Module link."""
    payload = {"sub": str(user.get("user") or ""), "name": str(user.get("name") or user.get("user") or ""),
               "roles": [str(user.get("role") or "").upper()], "exp": int(time.time()) + 120, "jti": secrets.token_hex(16)}
    head = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = _b64(json.dumps(payload).encode())
    sig = _b64(hmac.new(_secret(), f"{head}.{body}".encode(), hashlib.sha256).digest())
    return f"{BASE_PATH}/auth?t={head}.{body}.{sig}&next={quote(BASE_PATH + PAGES[page][1] + ('?embed=1' if embed else ''), safe='')}"


@router.get("/link")
def analytics_link(page: str = Query("dashboard", pattern="^(transfer|dashboard|settings)$"), embed: bool = False, user: dict = Depends(get_current_user)):
    """The signed address to open the module's page. 403 when the role may not use that screen."""
    module = PAGES[page][0]
    if module is None:
        if user.get("role") != ADMIN_ROLE:
            raise HTTPException(403, "Only an Administrator may transfer data or change the analytics settings.")
    elif not can_use(user, module):
        raise HTTPException(403, f"Your role ({user.get('role')}) is not allowed to use {module}")
    return {"url": module_link(user, page, embed)}

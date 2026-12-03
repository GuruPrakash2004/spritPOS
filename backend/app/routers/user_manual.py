"""User manuals shown in Global Settings > User Manual.

The PDFs are kept on the server in backend/user_manuals/ (nothing in the database). A manual is a PDF dropped into that folder: the list is
read from the folder, the id is the file name made URL-safe, and a file is only ever found in that list, never from a path the caller sends.
Any signed-in user can read them (the Global Settings screen itself is Administrator-only). An Administrator can add a manual, replace one
(upload with the same file name) or delete one from that screen: the PDF arrives as base64 JSON (no multipart dependency), 20 MB at most, and is checked to be a PDF.
"""
import base64
import binascii
import os
import re
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .. import admin_audit
from .auth import get_current_user, require_admin

router = APIRouter(prefix="/user-manual", tags=["User Manual"])

MANUAL_DIR = Path(__file__).resolve().parents[2] / "user_manuals"
MAX_BYTES = 20 * 1024 * 1024


def _slug(stem: str) -> str:
    """Slug."""
    return re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-")


def _manuals() -> dict[str, Path]:
    """Manuals."""
    if not MANUAL_DIR.is_dir():
        return {}
    return {_slug(p.stem): p for p in sorted(MANUAL_DIR.glob("*.pdf")) if p.is_file()}


@router.get("")
def list_manuals(user: dict = Depends(get_current_user)):
    """List manuals."""
    return [{"id": mid, "title": p.stem, "file_name": p.name, "size": p.stat().st_size, "updated": int(p.stat().st_mtime)} for mid, p in _manuals().items()]


@router.get("/{manual_id}/file")
def get_manual(manual_id: str, download: bool = False, user: dict = Depends(get_current_user)):
    """Get manual."""
    path = _manuals().get(manual_id)
    if not path:
        raise HTTPException(404, "Manual not found")
    return FileResponse(path, media_type="application/pdf", filename=path.name, content_disposition_type="attachment" if download else "inline")


class ManualUpload(BaseModel):
    file_name: str = Field(min_length=1, max_length=120)
    data: str = Field(description="The PDF, base64 encoded")


@router.post("")
def upload_manual(body: ManualUpload, admin: dict = Depends(require_admin)):
    """Add a manual, or replace the one with the same file name. Administrator only."""
    stem = re.sub(r"[^\w .()&+-]+", "", Path(body.file_name.replace("\\", "/")).stem, flags=re.UNICODE).strip(" .")
    if not stem:
        raise HTTPException(422, "Give the file a name made of letters or numbers.")
    try:
        content = base64.b64decode(body.data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "File data is not valid base64")
    if not body.file_name.lower().endswith(".pdf") or not content.startswith(b"%PDF"):
        raise HTTPException(422, "Only a PDF file can be added as a manual.")
    if len(content) > MAX_BYTES:
        raise HTTPException(413, f"The PDF is too large (limit {MAX_BYTES // (1024 * 1024)} MB).")
    MANUAL_DIR.mkdir(parents=True, exist_ok=True)
    target = MANUAL_DIR / f"{stem}.pdf"
    replaced = target.is_file()
    tmp = target.with_suffix(".pdf.tmp")
    tmp.write_bytes(content)
    os.replace(tmp, target)   # the old file stays readable until the new one is complete
    admin_audit.record("Global Settings", "Edited" if replaced else "Added", "User Manual", "", f"{target.name} ({len(content) // 1024} KB)")
    return {"id": _slug(stem), "title": stem, "file_name": target.name, "size": len(content), "replaced": replaced}


@router.delete("/{manual_id}")
def delete_manual(manual_id: str, admin: dict = Depends(require_admin)):
    """Delete a manual's PDF from the server (permanent). Administrator only; found by id from the folder's list, never by a path."""
    path = _manuals().get(manual_id)
    if not path:
        raise HTTPException(404, "Manual not found")
    size = path.stat().st_size
    path.unlink()
    admin_audit.record("Global Settings", "Deleted", "User Manual", f"{path.name} ({size // 1024} KB)", "")
    return {"deleted": path.stem}

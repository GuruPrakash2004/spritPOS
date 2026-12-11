"""/utilities/ai-key: the AI API key (OpenRouter) for Purchase Bill → Import PDF, set in Global Settings → Other Settings → AI.

Administrator only. The key arrives encrypted by the browser (purpose "ai-key"), is stored sealed in backend/.env as
OPENROUTER_API_KEY_ENC and used at once (no restart). It is never sent back: the screen only learns whether one is saved
and where it comes from. The model name is a plain setting (OPENROUTER_MODEL).
"""
import os

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import admin_audit, envfile, secure_fields
from ..invoice_import import reader as ai_invoice
from .auth import require_admin

router = APIRouter(prefix="/utilities/ai-key", tags=["AI key"])


class AiKeyIn(BaseModel):
    key: str = Field("", max_length=2000, description="The API key, encrypted (purpose ai-key)")
    keep_key: bool = Field(False, description="Blank key keeps the saved one (otherwise a blank key removes it)")
    model: str = Field("", max_length=200, description="Model id; blank uses the default")
    usd_inr: float | None = Field(None, gt=0, le=10000, description="Rupees per US dollar, to show the AI balance in rupees; omit to leave it as it is")


def _info() -> dict:
    """What the screen shows: whether a key is set, whether it was saved here or by hand in .env, and the model."""
    saved = bool(os.environ.get("OPENROUTER_API_KEY_ENC", "").strip())
    return {"configured": ai_invoice.configured(), "source": "settings" if saved else ("env" if ai_invoice.configured() else ""),
            "model": ai_invoice.model(), "default_model": ai_invoice.DEFAULT_MODEL, "usd_inr": ai_invoice.inr_rate()}


@router.get("")
def get_ai_key(user: dict = Depends(require_admin)):
    """Whether an AI key is set (never the key itself)."""
    return _info()


@router.post("/test")
def test_ai_key(body: AiKeyIn, user: dict = Depends(require_admin)):
    """Check the key typed in the box (the saved one when it is blank) with OpenRouter; nothing is saved or spent."""
    key = (secure_fields.decrypt(body.key, "ai-key", "AI API key") or "").strip() if body.key else ai_invoice.api_key()
    if not key:
        raise HTTPException(422, "Enter an API key to test")
    ok, message = ai_invoice.check_key(key)
    return {"ok": ok, "message": message}


@router.post("")
def save_ai_key(body: AiKeyIn, user: dict = Depends(require_admin)):
    """Save (or, when blank, remove) the key and the model; they take effect at once."""
    key = secure_fields.decrypt(body.key, "ai-key", "AI API key") if body.key else ""
    model = body.model.strip()
    if "\n" in model or "\r" in model:
        raise HTTPException(422, "The model can't contain a line break")
    keep = not key and body.keep_key
    values = {"OPENROUTER_MODEL": model}
    if body.usd_inr is not None:
        values["USD_INR_RATE"] = f"{body.usd_inr:g}"
    if key:
        values["OPENROUTER_API_KEY_ENC"] = secure_fields.seal(key.strip())
    elif not keep:
        values["OPENROUTER_API_KEY_ENC"] = ""
    envfile.update(values, remove=("OPENROUTER_API_KEY", "Open_Router_API_KEY") if key else ())
    for k, v in values.items():
        if v:
            os.environ[k] = v
        else:
            os.environ.pop(k, None)
    if key:
        os.environ.pop("OPENROUTER_API_KEY", None)
        os.environ.pop("Open_Router_API_KEY", None)
    admin_audit.write_now(user.get("name") or user.get("username") or "SERVER PC", "AI API key", "Edited", "AI", "",
                          "key " + ("changed" if key else "kept" if keep else "removed") + (", model changed" if model else ""))
    return _info()

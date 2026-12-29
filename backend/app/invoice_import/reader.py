"""Read a supplier's purchase bill PDF with an AI model on OpenRouter (Purchase Bill → Import PDF).

The PDF's own text is sent when it has a text layer (KSBCL and most computer-made bills): cheaper and exact. A scanned or photographed bill has
no text, so its pages are sent as PNG images to a vision model instead. The model returns the bill as JSON (header + lines); this module checks
and tidies it (totals, rate per bottle). Matching the lines to our items is done by app/invoice_import/matching.py, not by the model.

Settings (backend/.env): OPENROUTER_API_KEY (or the older name Open_Router_API_KEY), OPENROUTER_MODEL (a vision-capable model id).
The key is never logged or returned. Nothing here writes anything: the bill is only filled into the screen.
"""
import base64
import json
import logging
import os
import re
import threading

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field, ValidationError, field_validator

from .. import secure_fields
from . import ksbcl as ksbcl_rows

logger = logging.getLogger("vlqms.invoice_import")

URL = "https://openrouter.ai/api/v1/chat/completions"
KEY_URL = "https://openrouter.ai/api/v1/key"
_spent = threading.local()   # what the reads of the current thread cost (USD, as OpenRouter reports it)
DEFAULT_MODEL = "anthropic/claude-haiku-5.5"
MAX_PAGES = 10
TEXT_PER_PAGE = 200   # fewer characters than this per page on average: treat the PDF as a scan
TIMEOUT = 90
PICK_TIMEOUT = 30   # the optional second call must not stretch a /parse past what a proxy or browser will wait for


def api_key() -> str:
    """The OpenRouter key: the sealed one saved in Global Settings → Other Settings → AI, else a hand-written one in .env."""
    sealed = os.environ.get("OPENROUTER_API_KEY_ENC", "").strip()
    if sealed:
        try:
            return secure_fields.unseal(sealed).strip()
        except Exception:
            return ""
    return (os.environ.get("OPENROUTER_API_KEY") or os.environ.get("Open_Router_API_KEY") or "").strip()


def check_key(key: str) -> tuple[bool, str]:
    """Ask OpenRouter whether this key is accepted (its key-info call: no model is run, no credit is used)."""
    try:
        res = httpx.get(KEY_URL, timeout=15, headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError as exc:
        logger.warning("OpenRouter key check failed: %s", type(exc).__name__)
        return False, "Could not reach OpenRouter. Check the internet connection and try again."
    if res.status_code in (401, 403):
        return False, "OpenRouter refused this key."
    if res.status_code >= 400:
        return False, f"OpenRouter answered with an error ({res.status_code})."
    return True, "The key works."


DEFAULT_INR_RATE = 88.0


def inr_rate() -> float:
    """Rupees per US dollar used to show the AI account in rupees (OpenRouter bills in dollars): USD_INR_RATE in .env, set in Global Settings → AI."""
    try:
        r = float(os.environ.get("USD_INR_RATE", "") or DEFAULT_INR_RATE)
    except ValueError:
        return DEFAULT_INR_RATE
    return r if r > 0 else DEFAULT_INR_RATE


def reset_cost() -> None:
    """Start counting the cost of the AI calls made by this thread."""
    _spent.value = 0.0


def cost() -> float:
    """What this thread's AI calls have cost since reset_cost() (USD); 0 when the provider reports none."""
    return round(getattr(_spent, "value", 0.0), 6)


def balance() -> dict:
    """The key's remaining spend at OpenRouter: {configured, remaining and limit (USD, None = no limit), usage, error, rate (INR per USD)}. Never raises."""
    key = api_key()
    if not key:
        return {"configured": False, "remaining": None, "usage": None, "error": "", "rate": inr_rate()}
    try:
        res = httpx.get(KEY_URL, timeout=10, headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError:
        return {"configured": True, "remaining": None, "usage": None, "error": "Could not reach OpenRouter", "rate": inr_rate()}
    if res.status_code >= 400:
        return {"configured": True, "remaining": None, "usage": None, "rate": inr_rate(),
                "error": "OpenRouter refused the key" if res.status_code in (401, 403) else f"OpenRouter answered {res.status_code}"}
    try:
        data = res.json().get("data") or {}
    except ValueError:
        data = {}
    return {"configured": True, "remaining": data.get("limit_remaining"), "usage": data.get("usage"), "limit": data.get("limit"), "error": "", "rate": inr_rate()}


def model() -> str:
    """Model."""
    return (os.environ.get("OPENROUTER_MODEL") or DEFAULT_MODEL).strip()


def configured() -> bool:
    """Configured."""
    return bool(api_key())


# ---------- what the model must return ----------

def _num(v) -> float:
    """Num."""
    if v is None or v == "":
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r"[^0-9.\-]", "", str(v))
    try:
        return float(s) if s not in ("", "-", ".") else 0.0
    except ValueError:
        return 0.0


class BillLine(BaseModel):
    sl_no: float = 0
    description: str = ""
    brand: str = ""
    pack_ml: float = 0
    cases: float = 0
    bottles: float = 0
    total_bottles: float = 0
    bottles_per_case: float = 0
    rate_per_bottle: float = 0
    rate_per_case: float = 0
    amount: float = 0
    aroed_per_bottle: float = 0
    hsn: str = ""

    @field_validator("sl_no", "aroed_per_bottle", "pack_ml", "cases", "bottles", "total_bottles", "bottles_per_case", "rate_per_bottle", "rate_per_case", "amount", mode="before")
    @classmethod
    def _n(cls, v):
        """N."""
        return _num(v)

    @field_validator("description", "brand", "hsn", mode="before")
    @classmethod
    def _s(cls, v):
        """S."""
        return "" if v is None else str(v).strip()


class BillHeader(BaseModel):
    supplier_name: str = ""
    supplier_gstin: str = ""
    invoice_no: str = ""
    invoice_date: str = ""
    invoice_value: float = 0
    taxable: float = 0
    cgst: float = 0
    sgst: float = 0
    igst: float = 0
    tcs: float = 0
    cess: float = 0
    lines: list[BillLine] = Field(default_factory=list)

    @field_validator("invoice_value", "taxable", "cgst", "sgst", "igst", "tcs", "cess", mode="before")
    @classmethod
    def _n(cls, v):
        """N."""
        return _num(v)

    @field_validator("supplier_name", "supplier_gstin", "invoice_no", "invoice_date", mode="before")
    @classmethod
    def _s(cls, v):
        """S."""
        return "" if v is None else str(v).strip()


PROMPT = """You read purchase bills / tax invoices of a liquor retail shop in India (mostly KSBCL - Karnataka State Beverages Corporation
Ltd - invoices, but any supplier's bill can come). Return ONLY one JSON object, no prose, in this exact shape:
{
 "supplier_name": "", "supplier_gstin": "", "invoice_no": "", "invoice_date": "YYYY-MM-DD", "invoice_value": 0, "taxable": 0,
 "cgst": 0, "sgst": 0, "igst": 0, "tcs": 0, "cess": 0,
 "lines": [{"sl_no": 0, "description": "", "brand": "", "pack_ml": 0, "cases": 0, "bottles": 0, "total_bottles": 0, "bottles_per_case": 0,
            "rate_per_bottle": 0, "rate_per_case": 0, "amount": 0, "aroed_per_bottle": 0, "hsn": ""}]
}
Rules:
- One entry in "lines" per product line of the bill, in the bill's order. Skip totals, tax rows, deposits, freight and blank rows.
- "description": the product text exactly as printed (brand, variant, pack), e.g. "OLD MONK XXX RUM 750 ML".
- "pack_ml": bottle size in ml (750, 375, 180, 650, 500, 330, 1000, 2000 ...). Convert litres to ml (1 L -> 1000).
- Liquor bills give quantity as cases (CB / Cases / Cs) plus loose bottles (Btls / Loose). Put them in "cases" and "bottles".
  "total_bottles" = cases * bottles_per_case + bottles, when the bill shows it or you can work it out; "bottles_per_case" if printed.
- Rates: "rate_per_bottle" if the bill gives a per-bottle rate, "rate_per_case" if it gives a per-case rate. "amount": the line value.
- "invoice_value": the bill's grand total (net payable). "taxable": the total before tax (taxable value / sub total) when printed.
  "cgst", "sgst", "igst": the tax totals printed on the bill (0 when the bill shows none). "tcs": TCS amount if any. "cess": cess amount if any. 0 when absent.
- KSBCL invoices have the columns: Sl No | Item Name | Size(ml) | Rate for CB | CBs | Btls | Amount(Rs.) | AROED Per Btls. Read each column from its
  own place on the row: "CBs" is the number of CASES (cartons), "Btls" is the number of LOOSE BOTTLES, "Rate for CB" is the price of ONE CASE
  (not of a bottle), "Amount" is the line total. Do not swap CBs and Btls: a row "... 37035.46 0 1 3086.29" is 0 cases and 1 bottle.
  The item name ends with e.g. "750MLx12Btls(0170)": 12 is the bottles per case ("bottles_per_case"); the number in brackets is a brand code, not a quantity.
  Put the column values in "rate_per_case", "cases", "bottles", "amount", "aroed_per_bottle", and the row's serial number in "sl_no".
- Dates as YYYY-MM-DD (Indian bills write DD-MM-YYYY or DD/MM/YYYY).
- Numbers as plain numbers without commas or currency symbols. Use 0 or "" when a value is not on the bill. Never invent values."""


# ---------- PDF → what is sent ----------

def layout_rows(page) -> list[str]:
    """The page's text as visual rows, rebuilt from the word positions: words on the same line joined left to right, a wide gap written as " | ".
    A table then reads row by row with its cells in order (the plain text order of such PDFs lists column after column)."""
    words = sorted(page.get_text("words"), key=lambda w: (w[1] + w[3]) / 2)
    rows: list[list[tuple]] = []
    ref = None
    for w in words:
        yc, tol = (w[1] + w[3]) / 2, max(2.5, (w[3] - w[1]) * 0.5)
        if ref is None or yc - ref > tol:
            rows.append([])
            ref = yc
        rows[-1].append(w)
    out = []
    for row in rows:
        row.sort(key=lambda w: w[0])
        text = row[0][4]
        for prev, w in zip(row, row[1:]):
            text += (" | " if w[0] - prev[2] > 7 else " ") + w[4]
        out.append(text)
    return out


def _pdf_parts(pdf: bytes) -> tuple[str, list[str], list[str]]:
    """(text, page images as data URIs, text rows). Text (laid out in rows) when the PDF has a real text layer, page images otherwise."""
    import fitz   # PyMuPDF; imported here so the module loads without it
    try:
        doc = fitz.open(stream=pdf, filetype="pdf")
    except Exception:   # noqa: BLE001
        raise HTTPException(422, "This file could not be opened as a PDF")
    try:
        if doc.needs_pass:
            raise HTTPException(422, "This PDF is password protected: save it without a password and try again")
        pages = [doc[i] for i in range(min(doc.page_count, MAX_PAGES))]
        if not pages:
            raise HTTPException(422, "The PDF has no pages")
        texts = [p.get_text("text") for p in pages]
        if sum(len(t.strip()) for t in texts) >= TEXT_PER_PAGE * len(pages):
            rows = [layout_rows(p) for p in pages]
            text = "\n\n".join(f"--- Page {i + 1} ---\n" + "\n".join(r) for i, r in enumerate(rows))
            return text, [], [line for r in rows for line in r]
        images = []
        for p in pages:
            png = p.get_pixmap(dpi=150).tobytes("png")
            images.append("data:image/png;base64," + base64.b64encode(png).decode())
        return "", images, []
    finally:
        doc.close()


def inspect(pdf: bytes) -> dict:
    """What a PDF is before it is read: {pages, read_pages (at most MAX_PAGES), scan (no text layer: read as images)}."""
    import fitz
    try:
        doc = fitz.open(stream=pdf, filetype="pdf")
    except Exception:   # noqa: BLE001
        raise HTTPException(422, "This file could not be opened as a PDF")
    try:
        if doc.needs_pass:
            raise HTTPException(422, "This PDF is password protected: save it without a password and try again")
        n = min(doc.page_count, MAX_PAGES)
        chars = sum(len(doc[i].get_text("text").strip()) for i in range(n))
        return {"pages": doc.page_count, "read_pages": n, "scan": chars < TEXT_PER_PAGE * max(n, 1)}
    finally:
        doc.close()


def _ask(messages: list[dict], json_mode: bool = True, timeout: float = TIMEOUT) -> str:
    """Ask."""
    key = api_key()
    if not key:
        raise HTTPException(503, "AI import is not set up: enter the AI API key in Global Settings → Other Settings → AI")
    body = {"model": model(), "messages": messages, "temperature": 0, "usage": {"include": True}}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    try:
        res = httpx.post(URL, json=body, timeout=timeout,
                         headers={"Authorization": f"Bearer {key}", "X-Title": "vLQMS Purchase Import"})
    except httpx.HTTPError as exc:
        logger.warning("OpenRouter call failed: %s", type(exc).__name__)
        raise HTTPException(502, "Could not reach the AI service (OpenRouter). Check the internet connection and try again")
    if res.status_code in (401, 403):
        raise HTTPException(502, "The AI service refused the API key (OpenRouter). Check the AI API key in Global Settings → Other Settings → AI")
    if res.status_code == 402:
        raise HTTPException(502, "The OpenRouter account has no credit left")
    if res.status_code == 429:
        raise HTTPException(503, "The AI service is busy (rate limit). Try again in a minute")
    if res.status_code >= 400:
        logger.warning("OpenRouter answered %s: %s", res.status_code, res.text[:300])
        raise HTTPException(502, f"The AI service answered with an error ({res.status_code})")
    try:
        data = res.json()
        _spent.value = getattr(_spent, "value", 0.0) + float((data.get("usage") or {}).get("cost") or 0)
        return data["choices"][0]["message"]["content"] or ""
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        raise HTTPException(502, "The AI service sent an answer that could not be read")


def _json_from(text: str) -> dict:
    """The JSON object in the model's answer (some models wrap it in ``` fences or add a sentence)."""
    text = text.strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if m:
        text = m.group(1).strip()
    if not text.startswith("{"):
        start, end = text.find("{"), text.rfind("}")
        text = text[start:end + 1] if start >= 0 and end > start else text
    try:
        data = json.loads(text)
    except ValueError:
        raise HTTPException(502, "The AI could not read this bill (its answer was not valid JSON). Try again, or enter the bill by hand")
    if not isinstance(data, dict):
        raise HTTPException(502, "The AI could not read this bill. Try again, or enter the bill by hand")
    return data


BPC_IN_NAME = re.compile(r"x\s*(\d+)\s*btls?", re.I)   # "750MLx12Btls(0170)": 12 bottles to a case


def _tidy(bill: BillHeader) -> BillHeader:
    """Fix and complete the model's reading of each line. The bottle count is worked out from the amounts when the bill gives a rate per case:
    amount / (rate per case / bottles per case) is exact, whereas models often swap the Cases and Bottles columns."""
    for i, ln in enumerate(bill.lines, 1):
        ln.sl_no = ln.sl_no or i
        if not ln.bottles_per_case:
            m = BPC_IN_NAME.search(ln.description)
            ln.bottles_per_case = float(m.group(1)) if m else 0
        bpc = ln.bottles_per_case
        if bpc and ln.rate_per_case and ln.amount:
            exact = ln.amount * bpc / ln.rate_per_case
            if exact >= 0.95 and abs(exact - round(exact)) < 0.05:
                total = int(round(exact))
                ln.total_bottles, ln.cases, ln.bottles = total, total // int(bpc), total % int(bpc)
                ln.rate_per_bottle = round(ln.amount / total, 4)
                continue
        if not ln.total_bottles:
            ln.total_bottles = ln.cases * bpc + ln.bottles if bpc else (ln.bottles if not ln.cases else 0)
        if not ln.rate_per_bottle:
            if ln.amount and ln.total_bottles:
                ln.rate_per_bottle = round(ln.amount / ln.total_bottles, 4)
            elif ln.rate_per_case and bpc:
                ln.rate_per_bottle = round(ln.rate_per_case / bpc, 4)
    bill.lines = [ln for ln in bill.lines if ln.description or ln.total_bottles or ln.cases or ln.bottles]
    return bill


def extract(pdf: bytes) -> BillHeader:
    """Read the bill. Raises HTTPException with a message for the user on any failure."""
    text, images, rows = _pdf_parts(pdf)
    if text:
        content: list | str = f"{PROMPT}\n\nThe bill's text (from the PDF):\n\n{text[:60000]}"
    else:
        content = [{"type": "text", "text": PROMPT + "\n\nThe bill's pages are attached as images."}]
        content += [{"type": "image_url", "image_url": {"url": u}} for u in images]
    answer = _ask([{"role": "user", "content": content}])
    try:
        bill = BillHeader.model_validate(_json_from(answer))
    except ValidationError:
        raise HTTPException(502, "The AI's answer did not have the expected shape. Try again, or enter the bill by hand")
    exact = ksbcl_rows.parse(rows) if rows else None   # a KSBCL table read by position and checked against its amounts beats the model's reading
    if exact:
        bill.lines = [BillLine.model_validate(r) for r in exact]
    if not bill.lines:
        raise HTTPException(422, "No item lines were found on this bill")
    return _tidy(bill)


def pick(lines: list[dict]) -> dict[int, str | None]:
    """Ask the model to choose, for each unsure line, one of its candidate items (or none). {line index: item code or None}.
    Each entry of `lines`: {index, description, pack_ml, candidates: [{code, name, pack}]}. Never raises: on any failure nothing is chosen."""
    if not lines or not configured():
        return {}
    prompt = ("Match each purchase bill line to one of its candidate products of a liquor shop. Pack size must agree. "
              "Answer ONLY JSON: {\"picks\": [{\"index\": <line index>, \"code\": \"<candidate code or empty if none fits>\"}]}\n\n"
              + json.dumps(lines, ensure_ascii=False))
    try:
        data = _json_from(_ask([{"role": "user", "content": prompt}], timeout=PICK_TIMEOUT))
    except HTTPException:
        return {}
    out: dict[int, str | None] = {}
    valid = {ln["index"]: {c["code"] for c in ln["candidates"]} for ln in lines}
    for p in data.get("picks") or []:
        try:
            i, code = int(p.get("index")), str(p.get("code") or "")
        except (TypeError, ValueError, AttributeError):
            continue
        if i in valid:
            out[i] = code if code in valid[i] else None
    return out

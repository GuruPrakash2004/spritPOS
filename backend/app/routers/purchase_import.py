"""Purchase Bill → Import PDF: read a supplier's bill PDF with AI (OpenRouter) and propose a filled Purchase Bill.

/parse changes nothing: it returns the header and lines, each line with its best-matching item and a few other candidates, for the screen to
show for checking. The user presses Save on the Purchase Bill screen, which is the normal save (stock moves there, through store.move_stock).
/mappings remembers the items the user picked (backend/data/invoice_item_map_<database>.json; no database table).
"""
import base64
import binascii
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from .. import store
from ..invoice_import import reader as ai_invoice
from ..invoice_import import results as import_results
from ..invoice_import import matching as invoice_match
from .auth import has_right, require_module

router = APIRouter(prefix="/purchase-import", tags=["Purchase Import"])
MAX_BYTES = 8 * 1024 * 1024
MODULE = "Purchase Bill"


class PdfIn(BaseModel):
    file_name: str = Field(min_length=1, max_length=200)
    data: str = Field(description="The PDF, base64 encoded")


class MapIn(BaseModel):
    supplier: str = Field("", max_length=50)
    description: str = Field(min_length=1, max_length=300)
    item_code: str = Field(min_length=1, max_length=50)


def _need_add(user: dict) -> None:
    """The caller must hold the Add right on Purchase Bill (403 otherwise)."""
    if not has_right(user, "add", MODULE):
        raise HTTPException(403, f"Your role ({user.get('role')}) is not allowed to add in {MODULE}")


def _parse(pdf: bytes, file_name: str = "") -> dict:
    """Read the PDF, match it to the masters, keep the reading (import_results) and return it with its page count and cost."""
    ai_invoice.reset_cost()
    info = ai_invoice.inspect(pdf)
    bill = ai_invoice.extract(pdf)
    sup = invoice_match.match_supplier(bill.supplier_name, bill.supplier_gstin)
    mapping = invoice_match._load()
    lines = []
    for ln in bill.lines:
        m = invoice_match.match_line(sup["code"], ln, mapping)
        lines.append({"sl_no": int(ln.sl_no), "description": ln.description, "pack_ml": ln.pack_ml, "cases": ln.cases, "bottles": ln.bottles,
                      "bottles_per_case": ln.bottles_per_case, "rate_per_case": ln.rate_per_case, "aroed": ln.aroed_per_bottle,
                      "qty": round(ln.total_bottles), "rate": ln.rate_per_bottle, "amount": ln.amount, "match": m})
    # the model may settle the lines that stay unsure: it only chooses among the candidates and the user still confirms
    unsure = [{"index": i, "description": l["description"], "pack_ml": l["pack_ml"],
               "candidates": [{"code": c["code"], "name": c["name"], "pack": c["pack"]} for c in l["match"]["candidates"]]}
              for i, l in enumerate(lines) if l["match"]["status"] == "suggest"]
    if unsure:
        for i, code in ai_invoice.pick(unsure).items():
            m = lines[i]["match"]
            if code and code != m["item_code"]:
                m["item_code"] = code
                m["how"] = "ai"
                m["candidates"].sort(key=lambda c: c["code"] != code)
    warnings = []
    if not sup["code"]:
        warnings.append(f"Supplier '{bill.supplier_name}' was not found in Supplier Master: choose it on the bill.")
    dup = invoice_match.duplicate_of(sup["code"], bill.invoice_no)
    if dup:
        warnings.append(f"A purchase bill for supplier invoice {bill.invoice_no} is already saved ({dup}).")
    if not bill.invoice_value:
        warnings.append("The invoice total was not found on the bill.")
    out = _answer(sup, bill, lines, warnings)
    out.update(pages=info["read_pages"], scan=info["scan"], cost=ai_invoice.cost(), file_name=file_name)
    out["result_id"] = import_results.save(file_name, {k: out[k] for k in ("header", "lines", "warnings", "model", "pages", "scan")}, out["cost"])
    return out


def _answer(sup: dict, bill, lines: list[dict], warnings: list[str]) -> dict:
    """The reading as the review screen takes it."""
    return {"header": {"supplier": sup, "supplier_name_on_bill": bill.supplier_name, "supplier_gstin_on_bill": bill.supplier_gstin,
                       "supplier_inv_no": bill.invoice_no, "supplier_inv_date": bill.invoice_date, "supplier_inv_value": bill.invoice_value,
                       "taxable": bill.taxable, "cgst": bill.cgst, "sgst": bill.sgst, "igst": bill.igst, "tcs": bill.tcs, "cess": bill.cess},
            "lines": lines, "warnings": warnings, "model": ai_invoice.model()}


@router.post("/parse")
async def parse(body: PdfIn, user: dict = Depends(require_module(MODULE))):
    """Read one uploaded PDF with the AI and return the bill's lines, matched to items, plus page count, cost and the saved result id."""
    _need_add(user)
    pdf = _read_pdf(body)
    if not ai_invoice.configured():
        raise HTTPException(503, "AI import is not set up: enter the AI API key in Global Settings → Other Settings → AI")
    return await run_in_threadpool(_parse, pdf, body.file_name)


@router.post("/mappings")
async def save_mappings(rows: list[MapIn], user: dict = Depends(require_module(MODULE))):
    """Remember which item the user chose for each invoice line, so the next import matches it straight away."""
    _need_add(user)
    if len(rows) > 500:
        raise HTTPException(422, "Too many rows")
    n = await run_in_threadpool(invoice_match.remember, [(r.supplier, r.description, r.item_code) for r in rows])
    return {"saved": n}


def _read_pdf(body: PdfIn) -> bytes:
    """The PDF's bytes after the same checks /parse makes (type, base64, empty, size)."""
    if Path(body.file_name).suffix.lower() != ".pdf":
        raise HTTPException(422, "Choose a PDF file")
    try:
        pdf = base64.b64decode(body.data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "File data is not valid base64")
    if not pdf:
        raise HTTPException(422, "The file is empty")
    if len(pdf) > MAX_BYTES:
        raise HTTPException(413, f"The PDF is larger than {MAX_BYTES // (1024 * 1024)} MB")
    return pdf


@router.post("/inspect")
async def inspect(body: PdfIn, user: dict = Depends(require_module(MODULE))):
    """Page count of a PDF and whether it is a scan; uses no AI and costs nothing."""
    _need_add(user)
    return await run_in_threadpool(ai_invoice.inspect, _read_pdf(body))


@router.get("/balance")
async def balance(user: dict = Depends(require_module(MODULE))):
    """The AI key's remaining spend ({configured, remaining (None = no limit), usage, error}) for the importer's balance chip."""
    return await run_in_threadpool(ai_invoice.balance)


@router.get("/results")
async def results(user: dict = Depends(require_module(MODULE))):
    """The last readings kept for reopening without paying the AI again."""
    return await run_in_threadpool(import_results.listing)


@router.get("/results/{result_id}")
async def result(result_id: str, user: dict = Depends(require_module(MODULE))):
    """One kept reading, shaped like /parse's answer."""
    got = await run_in_threadpool(import_results.get, result_id)
    if not got:
        raise HTTPException(404, "That reading is no longer kept")
    return got

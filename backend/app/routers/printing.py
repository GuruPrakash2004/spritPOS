"""Printing: the desktop's Crystal .rpt formats, driven by the Doc Designer's print options (app/designer.py).

- GET  /print/options?kind=   the document's print options (UtlOption) and which one is the default
- PUT  /print/preference      remember this user's last-picked option of a document
- POST /print/dsr             the Daily Summary Report of a day through the desktop's RptDSR.rpt (+ GET /print/dsr-formats)
- POST /print/stock-balance   the Stock Balance report of a period through the desktop's RptStkBal*.rpt (+ GET /print/stock-balance-formats)
- POST /print/custom-report   a Customised Report through the Crystal file in its definition (UtlReportsCRHdr.RptFileName)
- GET  /print/bridge          is the Crystal Reports bridge set up and answering
- POST /print/render          the report as a PDF for the preview tab, or sent to the option's printer (direct print)
- POST /print/pages           the report as page pictures for the Print Agent on a counter PC (silent print on that PC's printers)
- POST /print/email           the report as a PDF, e-mailed with the option's subject, text and recipients
- POST /designer/refresh      read the Doc Designer's latest settings again (Administrator)
Nothing here changes the shop's data, so these POSTs are in main.NOT_WRITES.
"""
import base64
import logging
import re
import time
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel

from .. import db, gsettings, sqlstore, store
from ..documents import designer
from ..integrations import mailer
from ..reports import rpt_barcode, rpt_bridge, rpt_custom, rpt_dsr, rpt_print, rpt_stock, rpt_zeroitems
from .auth import get_current_user, has_right, require_admin, require_module

# The documents whose screens in the desktop check the Print right (frmTrnPBM, frmTrnPartyDoc, frmTrnCloseStk): print kind -> module. The sales
# invoice screens do not check it in the exe, so a bill can always be printed by whoever may bill.
PRINT_RIGHT = {"purchase_bill": "Purchase Bill", "purchase_indent": "Purchase Indent", "sales_return": "Sales Return",
               "stock_deduction": "Stock Deduction", "closing_stock": "Closing Stock Entry", "quotation": "Quotation"}


def _check_rewrite_not_running(kind: str) -> None:
    """frmTrnInv.btnPrint_Click 2551: while a stock re-write is going on (UtlMisc.ReWriteINPROGRESS = 'Y') a sales invoice can't be printed."""
    if kind in ("sales_invoice", "purchase_bill") and gsettings.rewrite_in_progress():
        raise HTTPException(409, "re-Writing Stocks.. Try after few mins.")


def _check_print_right(user: dict, kind: str) -> None:
    """Check print right."""
    module = PRINT_RIGHT.get(kind)
    if module and not has_right(user, "print", module):
        raise HTTPException(403, f"Access Denied!! Your rights do not allow printing {module} (Print right in the desktop's rights)")

router = APIRouter(tags=["Printing"])
EMAIL_PER_HOUR = 10   # per user, like Customised Reports → Email
_sent: dict[str, list[float]] = {}
EMAIL = re.compile(r"^[^@\s;,]+@[^@\s;,]+\.[^@\s;,]+$")


class PrintIn(BaseModel):
    kind: str
    doc_no: str
    option: str = ""
    click: str = "N"        # N plain click / Print button, C Ctrl+click, A Ctrl+Alt+click
    rpt: str = ""           # only when the document has no print option: the FMTSINV*.rpt file the user picked
    action: str = ""        # "preview" | "direct": overrides the option's click action (the Print dialog's buttons)
    printer: str = ""       # direct print: this printer instead of the option's own


class EmailIn(PrintIn):
    to: list[str] = []


def _doc_info(kind: str) -> dict:
    """Doc info."""
    sh = designer.SHORT_FORMS.get(kind)
    if not sh:
        raise HTTPException(404, f"'{kind}' has no print format")
    doc = designer.doc_for(sh)
    return {"kind": kind, "short_form": sh, "doc": doc}


@router.get("/print/options")
def print_options(kind: str, user: dict = Depends(get_current_user)):
    """Print options."""
    info = _doc_info(kind)
    doc = info["doc"]
    options, default = [], None
    if doc:
        d = designer.default_option(int(doc["DocID"]))
        default = str(d["OptionName"]).strip() if d else None
        options = [designer.option_summary(o, default) for o in designer.options_for(int(doc["DocID"]))]
    on_disk = {f.lower() for f in rpt_bridge.rpt_files()}
    mine = store.PRINT_PREFS.get(user["user"], {}).get(kind)
    for o in options:   # a format whose .rpt file isn't in the report folder is listed but can't be used
        o["available"] = (o["rpt"] if o["rpt"].lower().endswith(".rpt") else o["rpt"] + ".rpt").lower() in on_disk
        o["preferred"] = o["name"] == mine
    files = [f for f in rpt_bridge.rpt_files() if kind == "sales_invoice" and f.lower().startswith("fmtsinv")]
    if kind in rpt_print.FIXED_RPT:   # one fixed desktop file, no designer option
        files = [f for f in rpt_bridge.rpt_files() if f.lower() == rpt_print.FIXED_RPT[kind].lower()]
    return {
        "kind": kind, "short_form": info["short_form"], "doc_id": int(doc["DocID"]) if doc else None,
        "doc_name": str(doc.get("DocName") or "") if doc else "",
        "designed": bool(options),            # False: the desktop's file mode (FMTSINV*.rpt files)
        "options": options, "default": default, "preferred": mine if any(o["name"] == mine for o in options) else None,
        "files": files,
        "stored_proc": kind == "sales_invoice" and designer.print_from_stored_proc(),
        "bridge_configured": rpt_bridge.configured(),
    }


class PreferenceIn(BaseModel):
    kind: str
    option: str


@router.put("/print/preference")
def set_preference(body: PreferenceIn, user: dict = Depends(get_current_user)):
    """Remember this user's own last-picked print option for a document (it comes before the shared default)."""
    info = _doc_info(body.kind)
    names = [str(o.get("OptionName") or "").strip() for o in designer.options_for(int(info["doc"]["DocID"]))] if info["doc"] else []
    if body.option not in names:
        raise HTTPException(404, f"'{body.option}' is not a print option of this document")
    store.PRINT_PREFS.setdefault(user["user"], {})[body.kind] = body.option
    return {"kind": body.kind, "option": body.option}


class ReportPrintIn(BaseModel):
    on: date
    rpt: str = ""       # one of /print/dsr-formats; empty = RptDSR.rpt
    printer: str = ""   # a printer name: the report goes straight to it (Print) instead of coming back as a PDF (Preview)
    copies: int = 1


@router.get("/print/dsr-formats")
def dsr_formats(user: dict = Depends(get_current_user)):
    """The Daily Summary Report's .rpt formats that are in the report folder."""
    return {"formats": rpt_dsr.formats(), "bridge_configured": rpt_bridge.configured()}


@router.post("/print/dsr")
async def print_dsr(body: ReportPrintIn, user: dict = Depends(get_current_user)):
    """The Daily Summary Report of a day as a PDF, laid out by the desktop's RptDSR.rpt; with `printer` it is printed
    directly on that printer and the reply is JSON."""
    pdf = await run_in_threadpool(rpt_dsr.render, body.on, user, body.rpt, body.printer, body.copies)
    if pdf is None:
        return {"printed": True, "printer": body.printer, "copies": body.copies, "rpt": body.rpt or rpt_dsr.FILES[0]}
    pdf, size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'inline; filename="DSR_{body.on.isoformat()}.pdf"', "X-Page-Size": size})


class StockPrintIn(BaseModel):
    from_date: date
    to_date: date
    group: str | None = None
    groups: str = ""      # the screen's Selected Group / Select Item / Select Package (comma-separated item group codes, item codes, PKGItem names)
    items: str = ""
    packages: str = ""
    rpt: str = ""
    printer: str = ""
    copies: int = 1


@router.get("/print/stock-balance-formats")
def stock_balance_formats(user: dict = Depends(get_current_user)):
    """The Stock Balance .rpt formats that are in the report folder."""
    return {"formats": rpt_stock.formats(), "bridge_configured": rpt_bridge.configured()}


@router.post("/print/stock-balance")
async def print_stock_balance(body: StockPrintIn, user: dict = Depends(get_current_user)):
    """The Stock Balance report of a period as a PDF, laid out by the desktop's RptStkBal*.rpt; with `printer` it is
    printed directly on that printer and the reply is JSON."""
    pdf = await run_in_threadpool(rpt_stock.render, body.from_date, body.to_date, body.group, user, body.rpt, body.printer, body.copies, body.groups, body.items, body.packages)
    if pdf is None:
        return {"printed": True, "printer": body.printer, "copies": body.copies, "rpt": body.rpt or rpt_stock.FILES[0]}
    pdf, size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'inline; filename="StockBalance_{body.from_date.isoformat()}_{body.to_date.isoformat()}.pdf"',
        "X-Page-Size": size})


class ZeroStockPrintIn(BaseModel):
    rpt: str = ""
    printer: str = ""
    copies: int = 1


@router.get("/print/zero-stock-formats")
def zero_stock_formats(user: dict = Depends(get_current_user)):
    """The Print Zero Stock Items format (RptZBItem.rpt) when it is in the report folder."""
    return {"formats": rpt_zeroitems.formats(), "bridge_configured": rpt_bridge.configured(), "option": rpt_zeroitems.option()}


@router.post("/print/zero-stock")
async def print_zero_stock(body: ZeroStockPrintIn, user: dict = Depends(get_current_user)):
    """The active items with zero stock as a PDF laid out by the desktop's RptZBItem.rpt; with `printer` it is printed
    directly on that printer and the reply is JSON."""
    pdf = await run_in_threadpool(rpt_zeroitems.render, body.rpt, body.printer, body.copies)
    if pdf is None:
        return {"printed": True, "printer": body.printer, "copies": body.copies, "rpt": body.rpt or rpt_zeroitems.FILES[0]}
    pdf, size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": 'inline; filename="ZeroStockItems.pdf"', "X-Page-Size": size})


class BarcodeItemIn(BaseModel):
    code: str
    copies: int = 1         # "No of Labels"
    qty: float = 1
    mrp: float = 0
    barcode: str = ""       # blank: the item code, as the desktop loads it


class BarcodePrintIn(BaseModel):
    items: list[BarcodeItemIn]
    rpt: str = ""           # one of /print/barcode-formats; empty = the first
    printer: str = ""
    copies: int = 1


@router.get("/print/barcode-formats")
def barcode_formats(user: dict = Depends(get_current_user)):
    """The label formats (every RPTBC*.rpt) that are in the report folder."""
    return {"formats": rpt_barcode.formats(), "bridge_configured": rpt_bridge.configured()}


@router.post("/print/barcode")
async def print_barcode(body: BarcodePrintIn, user: dict = Depends(get_current_user)):
    """Barcode labels through the desktop's RPTBC*.rpt: a PDF to preview, or (with `printer`) printed directly and JSON back."""
    pdf = await run_in_threadpool(rpt_barcode.render, [i.model_dump() for i in body.items], user, body.rpt, body.printer, body.copies)
    if pdf is None:
        return {"printed": True, "printer": body.printer, "copies": body.copies, "rpt": body.rpt}
    pdf, size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": 'inline; filename="labels.pdf"', "X-Page-Size": size})


class CustomPrintIn(BaseModel):
    name: str
    from_date: date
    to_date: date
    ledger: list[str] = []
    supplier: list[str] = []
    group: list[str] = []
    ff: list[str] = []
    printer: str = ""
    copies: int = 1


@router.post("/print/custom-report")
async def print_custom_report(body: CustomPrintIn, user: dict = Depends(get_current_user)):
    """A Customised Report through the Crystal file in its definition: a PDF to preview, or (with `printer`) printed
    directly and JSON back."""
    from .custom_reports import _check_report_right  # the same right as running the report
    _check_report_right(user, body.name)
    if not has_right(user, "print", "Reports Dashboard"):   # frmRptCustomiseRptView checks the Print right
        raise HTTPException(403, "Access Denied!! Your rights do not allow printing Customised Reports")
    if body.from_date > body.to_date:
        raise HTTPException(422, "From Date cannot be after To Date")
    flt = {"ledger": set(body.ledger), "supplier": set(body.supplier), "group": set(body.group), "ff": set(body.ff)}
    pdf = await run_in_threadpool(rpt_custom.render, body.name, body.from_date, body.to_date, flt, user, body.printer, body.copies)
    if pdf is None:
        return {"printed": True, "printer": body.printer, "copies": body.copies}
    pdf, size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": 'inline; filename="report.pdf"', "X-Page-Size": size})


@router.get("/print/bridge")
async def bridge_status(user: dict = Depends(get_current_user)):
    """Bridge status."""
    return await run_in_threadpool(rpt_bridge.status)


def _job(body: PrintIn) -> dict:
    """Job."""
    job = rpt_print.build(body.kind, body.doc_no, body.option, body.click, body.rpt)
    if body.action in ("preview", "direct"):
        job["action"] = body.action
    if body.printer.strip():
        job["printer"] = body.printer.strip()
    return job


@router.post("/print/render")
async def render(body: PrintIn, user: dict = Depends(get_current_user)):
    """PDF bytes for a preview; for a direct print the report goes to the option's printer and the reply is JSON."""
    _check_print_right(user, body.kind)
    _check_rewrite_not_running(body.kind)
    t0 = time.perf_counter()
    job = await run_in_threadpool(_job, body)
    t1 = time.perf_counter()
    if job["action"] == "direct":
        await run_in_threadpool(rpt_bridge.print_direct, job)
        return {"printed": True, "printer": job["printer"], "copies": job["copies"], "rpt": job["rpt"]}
    if job["action"] == "email":
        raise HTTPException(409, "This print option e-mails the document: use the Email button.")
    pdf = await run_in_threadpool(rpt_bridge.render_pdf, job)
    t2 = time.perf_counter()
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", body.doc_no) + ".pdf"
    pdf, size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
    # Where a preview's time goes: building the job (database lookups), the bridge (Crystal), trimming the PDF.
    logging.getLogger("uvicorn.error").info("print timing %s: job=%dms bridge=%dms trim=%dms total=%dms", job["rpt"],
                                            (t1 - t0) * 1000, (t2 - t1) * 1000, (time.perf_counter() - t2) * 1000,
                                            (time.perf_counter() - t0) * 1000)
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'inline; filename="{name}"', "X-Print-Rpt": job["rpt"], "X-Print-Option": job["option"],
        "X-Page-Size": size})


class BulkPdfIn(BaseModel):
    kind: str
    doc_nos: list[str]
    option: str = ""


BULK_PDF_MAX = 100   # each one is a Crystal run; more than this would hold the request for minutes


@router.post("/print/bulk-pdf")
async def bulk_pdf(body: BulkPdfIn, user: dict = Depends(require_module("PDF Generator"))):
    """The desktop's PDF Generator (frmUtlBulkPDFGenerator): the chosen documents, each laid out by its print option's .rpt file, as one ZIP of PDFs.
    A document that cannot be drawn is named in the zip's `errors.txt` instead of stopping the rest."""
    import io
    import zipfile
    _check_print_right(user, body.kind)
    _doc_info(body.kind)
    nos = list(dict.fromkeys(n.strip() for n in body.doc_nos if n.strip()))
    if not nos:
        raise HTTPException(422, "Select at least one document")
    if len(nos) > BULK_PDF_MAX:
        raise HTTPException(422, f"At most {BULK_PDF_MAX} documents at a time")
    buf, errors = io.BytesIO(), []
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for no in nos:
            try:
                job = await run_in_threadpool(_job, PrintIn(kind=body.kind, doc_no=no, option=body.option, action="preview"))
                pdf = await run_in_threadpool(rpt_bridge.render_pdf, job)
                pdf, _size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
                z.writestr(re.sub(r"[^A-Za-z0-9._-]+", "_", no) + ".pdf", pdf)
            except Exception as e:   # noqa: BLE001 - one bad document must not lose the others
                errors.append(f"{no}: {getattr(e, 'detail', None) or e}")
        if errors:
            z.writestr("errors.txt", "\n".join(errors))
    return Response(buf.getvalue(), media_type="application/zip", headers={
        "Content-Disposition": 'attachment; filename="documents.zip"', "X-Pdf-Count": str(len(nos) - len(errors)), "X-Pdf-Errors": str(len(errors))})


class PagesIn(PrintIn):
    dpi: int = 203          # a thermal receipt printer's resolution; an office printer is fine with it too


def _rasterize(pdf: bytes, dpi: int) -> list[dict]:
    """Rasterize."""
    try:
        import pymupdf
    except ImportError:
        raise HTTPException(501, "Printing on a counter PC needs PyMuPDF on the server (pip install pymupdf).")
    dpi = max(100, min(400, dpi))
    doc = pymupdf.open(stream=pdf, filetype="pdf")
    pages = []
    for page in doc:
        pix = page.get_pixmap(dpi=dpi, alpha=False)
        pages.append({"png": base64.b64encode(pix.tobytes("png")).decode("ascii"),
                      "w": round(page.rect.width, 2), "h": round(page.rect.height, 2)})
    return pages


@router.post("/print/pages")
async def render_pages(body: PagesIn, user: dict = Depends(get_current_user)):
    """The report as page pictures (PNG, the page size in points) for the Print Agent on a counter PC, which prints them
    silently on that PC's own printer. The same layout as the preview (Crystal through the bridge, trimmed to what is drawn)."""
    _check_print_right(user, body.kind)
    body.action, body.printer = "preview", ""
    job = await run_in_threadpool(_job, body)
    pdf = await run_in_threadpool(rpt_bridge.render_pdf, job)
    pdf, _size = await run_in_threadpool(rpt_bridge.preview_pdf, pdf)
    pages = await run_in_threadpool(_rasterize, pdf, body.dpi)
    return {"pages": pages, "copies": job["copies"], "rpt": job["rpt"], "name": body.doc_no}


AGENT_DIR = Path(__file__).resolve().parents[2] / "tools" / "printagent"
ORIGIN = re.compile(r"^https?://[A-Za-z0-9.\-\[\]:]+$")

AGENT_INSTALL = r"""@echo off
rem vLQMS Print Agent: ONE file, double-click it once on this PC (no administrator needed). It puts the agent in
rem %LOCALAPPDATA%\VlqmsPrintAgent for {origin} (added to the addresses already allowed, so another application can share the agent),
rem starts it at every Windows sign-in and starts it now.
setlocal
set DEST=%LOCALAPPDATA%\VlqmsPrintAgent
taskkill /im VlqmsPrintAgent.exe /f >nul 2>&1
if not exist "%DEST%" mkdir "%DEST%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$l = Get-Content -LiteralPath '%~f0' | Where-Object {{ $_ -like '::B64 *' }} | ForEach-Object {{ $_.Substring(6) }}; [IO.File]::WriteAllBytes('%DEST%\VlqmsPrintAgent.exe', [Convert]::FromBase64String(($l -join '')))"
if errorlevel 1 (echo Could not unpack the agent. & pause & exit /b 1)
findstr /x /c:"{origin}" "%DEST%\printagent.txt" >nul 2>&1 || >>"%DEST%\printagent.txt" echo {origin}
reg add HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v VlqmsPrintAgent /t REG_SZ /d "\"%DEST%\VlqmsPrintAgent.exe\"" /f >nul
start "" "%DEST%\VlqmsPrintAgent.exe"
echo Print Agent installed. It starts by itself at every sign-in.
echo Go back to vLQMS and open Print: this PC's printers are listed under "This PC".
timeout /t 5 >nul
exit /b 0
"""


def _agent_exe() -> Path:
    """The built agent; when it isn't there yet and this server is Windows, build it once with the .NET compiler Windows has."""
    exe = AGENT_DIR / "bin" / "VlqmsPrintAgent.exe"
    if exe.exists():
        return exe
    import os
    import subprocess
    import sys
    if sys.platform == "win32":
        for fw in ("Framework64", "Framework"):
            csc = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Microsoft.NET" / fw / "v4.0.30319" / "csc.exe"
            if csc.exists():
                exe.parent.mkdir(parents=True, exist_ok=True)
                done = subprocess.run([str(csc), "/nologo", "/target:winexe", "/optimize+", f"/out:{exe}", "/r:System.Drawing.dll",
                                       "/r:System.Web.Extensions.dll", str(AGENT_DIR / "Program.cs")], capture_output=True, text=True, timeout=120)
                if done.returncode == 0 and exe.exists():
                    return exe
                break
    raise HTTPException(404, "The Print Agent is not built on this server. Run backend/tools/printagent/build.cmd on a Windows PC, "
                             "then copy bin/VlqmsPrintAgent.exe to backend/tools/printagent/bin/ here.")


@router.get("/print/agent")
async def download_agent(origin: str, user: dict = Depends(get_current_user)):
    """The Print Agent as ONE self-installing file for a counter PC, already set to this web address (`origin`, e.g.
    http://192.168.1.10): double-click it once there. It starts by itself at every sign-in from then on."""
    origin = origin.strip().rstrip("/")
    if not ORIGIN.match(origin):
        raise HTTPException(422, "The address must look like http://192.168.1.10 or https://shop.example.com")
    exe = await run_in_threadpool(_agent_exe)
    b64 = base64.b64encode(exe.read_bytes()).decode("ascii")
    payload = "\r\n".join("::B64 " + b64[i:i + 100] for i in range(0, len(b64), 100))
    script = AGENT_INSTALL.format(origin=origin).replace("\n", "\r\n") + payload + "\r\n"
    return Response(script.encode("ascii"), media_type="application/octet-stream",
                    headers={"Content-Disposition": 'attachment; filename="vLQMS-Print-Agent-Setup.cmd"'})


def _mail_text(text: str, sh: str, doc_no: str) -> str:
    """The designer's <<SINVNO>>-style placeholders: the document number (the other tokens stay as written)."""
    return (text or "").replace(f"<<{sh}NO>>", doc_no)


@router.post("/print/email")
async def email(body: EmailIn, user: dict = Depends(get_current_user)):
    """Email."""
    _check_print_right(user, body.kind)
    if not mailer.configured():
        raise HTTPException(409, "Email isn't set up on this server (SMTP_HOST in backend/.env).")
    now = time.time()
    recent = [t for t in _sent.get(user["user"], []) if now - t < 3600]
    if len(recent) >= EMAIL_PER_HOUR:
        raise HTTPException(429, f"At most {EMAIL_PER_HOUR} documents can be e-mailed per hour.")
    _sent[user["user"]] = recent
    info = _doc_info(body.kind)
    doc = info["doc"]
    option = designer.option_named(int(doc["DocID"]), body.option) if doc and body.option else (
        designer.default_option(int(doc["DocID"])) if doc else None)
    to = [t.strip() for t in body.to if t.strip()]
    if option:
        for row in designer.email_recipients(int(doc["DocID"]), int(option.get("OptionOrder") or 0), "T"):
            if str(row.get("FixedEmail") or "").upper() == "Y" and row.get("EmailID"):
                to.append(str(row["EmailID"]).strip())
    bad = [t for t in to if not EMAIL.match(t)]
    if bad or not to:
        raise HTTPException(422, "Enter the e-mail address to send to." if not to else f"Not a valid e-mail address: {bad[0]}")
    job = await run_in_threadpool(_job, body)
    pdf = await run_in_threadpool(rpt_bridge.render_pdf, job)
    sh = info["short_form"]
    subject = _mail_text(str(option.get("EmailSubject") or "") if option else "", sh, body.doc_no) or f"{doc['DocName'] if doc else 'Document'} {body.doc_no}"
    text = "\n".join(x for x in (_mail_text(str(option.get("EmailBody") or ""), sh, body.doc_no) if option else "",
                                 _mail_text(str(option.get("EmailFooter") or ""), sh, body.doc_no) if option else "") if x)
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", body.doc_no) + ".pdf"
    try:
        await run_in_threadpool(mailer.send, list(dict.fromkeys(to)), subject, text or subject, name, pdf,
                                store.COMPANY.get("email", ""), store.COMPANY.get("name", ""), "pdf")
    except Exception as e:
        raise HTTPException(502, f"Could not send the e-mail: {e.__class__.__name__}")
    _sent[user["user"]].append(now)
    return {"sent": True, "to": to}


@router.post("/designer/refresh")
async def refresh_designer(admin: dict = Depends(require_admin)):
    """Read the Doc Designer's tables again."""
    if not sqlstore.enabled():
        raise HTTPException(409, "Not available while the database is offline.")
    try:
        copied = await run_in_threadpool(designer.refresh)
    except Exception as e:
        raise HTTPException(503, f"Could not read the Doc Designer settings: {e}")
    return {"tables": copied}

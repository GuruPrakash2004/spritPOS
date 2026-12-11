"""Printing the desktop's .rpt formats: the print options come from the Doc Designer's tables (store.UTL_*), the job
is built the way frmUtlReportViewer builds it, and Crystal Reports is reached through the bridge (mocked here)."""
import json

import httpx
import pytest
import respx

from app.reports import rpt_bridge, rpt_print
from app import store

BRIDGE = "http://127.0.0.1:8765"


@pytest.fixture
def rpts(tmp_path, monkeypatch):
    """Rpts."""
    for n in ("FMTSINV.rpt", "FMTSINV_GST.rpt", "fmtSINV80.rpt", "fmtPB.rpt"):
        (tmp_path / n).write_bytes(b"rpt")
    monkeypatch.setenv("RPT_FOLDER", str(tmp_path))
    monkeypatch.setenv("RPT_BRIDGE_URL", BRIDGE)
    monkeypatch.setenv("RPT_BRIDGE_KEY", "k")
    monkeypatch.setattr(rpt_print, "document_id", lambda kind, doc_no: 7)
    store.COMPANY.update({"name": "THE LIQUOR HOUSE", "address": "MG Road", "gstin": "29AAAAA0000A1Z5", "phone": "98450"})


def design(options):
    """Design."""
    store.UTL_DOCS[5] = {"DocID": 5, "DocName": "Sales Invoice", "DocShForm": "SINV"}
    store.UTL_OPTIONS.extend({"DocID": 5, "OptionOrder": i + 1, "InActive": "N", **o} for i, o in enumerate(options))


async def test_options_follow_the_designer_and_mark_the_default(client, rpts):
    """Test options follow the designer and mark the default."""
    design([{"OptionName": "Thermal", "CrptFileName": "fmtSINV80", "NoOfCopies": 2, "DefaultPrint": "N", "ClickOperation": "P"},
            {"OptionName": "GST", "CrptFileName": "FMTSINV_GST", "DefaultPrint": "Y", "ClickOperation": "D",
             "CtrlClickOperation": "P", "AfterSaveAction": "PP", "DirectPrinterName": "POS-1"}])
    r = (await client.get("/print/options", params={"kind": "sales_invoice"})).json()
    assert r["designed"] and r["default"] == "GST" and r["doc_id"] == 5
    gst = next(o for o in r["options"] if o["name"] == "GST")
    assert (gst["click"], gst["ctrl_click"], gst["after_save"], gst["printer"]) == ("direct", "preview", "PP", "POS-1")
    assert next(o for o in r["options"] if o["name"] == "Thermal")["copies"] == 2


async def test_the_only_option_is_the_default(client, rpts):
    """Test the only option is the default."""
    design([{"OptionName": "Only", "CrptFileName": "fmtSINV80"}])
    assert (await client.get("/print/options", params={"kind": "sales_invoice"})).json()["default"] == "Only"


async def test_render_builds_the_desktop_job_and_returns_the_pdf(client, rpts):
    """Test render builds the desktop job and returns the pdf."""
    design([{"OptionName": "Std", "CrptFileName": "FMTSINV_GST", "DefaultPrint": "Y", "SelFormula": "{TrnHdrSINV.SINVID} =",
             "FormulasFld": "compname;gstin", "FormulasVal": "MstComp.CompName;MstComp.GSTNO"}])
    with respx.mock(assert_all_called=True) as m:
        route = m.post(BRIDGE + "/render").mock(return_value=httpx.Response(200, content=b"%PDF-1.4 x"))
        r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "26/S-0000001"})
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf" and r.content.startswith(b"%PDF")
    sent = json.loads(route.calls[0].request.content)
    assert route.calls[0].request.headers["X-Bridge-Key"] == "k"
    assert sent["rpt"] == "FMTSINV_GST.rpt" and sent["selection"] == "{TrnHdrSINV.SINVID} = 7"
    # the option maps only two values; the shop's phone, e-mail, address are added under the standard names
    assert sent["parameters"]["compname"] == "THE LIQUOR HOUSE" and sent["parameters"]["gstin"] == "29AAAAA0000A1Z5"
    assert sent["parameters"]["email"] == store.COMPANY["email"] and sent["parameters"]["phno"] == store.COMPANY["phone"]
    assert sent["table_prefix"] == "" and "logon" in sent


async def test_a_document_with_no_print_option_uses_the_desktops_file_mode(client, rpts):
    """Test a document with no print option uses the desktops file mode."""
    with respx.mock() as m:
        route = m.post(BRIDGE + "/render").mock(return_value=httpx.Response(200, content=b"%PDF"))
        r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "26/S-0000001", "rpt": "fmtsinv80"})
    assert r.status_code == 200
    sent = json.loads(route.calls[0].request.content)
    assert sent["rpt"] == "fmtSINV80.rpt" and sent["selection"] == "{TRNHDRSInv.SInvID} = 7"
    assert sent["parameters"]["compname"] == "THE LIQUOR HOUSE" and sent["parameters"]["gstin"] == "29AAAAA0000A1Z5"
    listed = (await client.get("/print/options", params={"kind": "sales_invoice"})).json()
    assert not listed["designed"] and {"FMTSINV.rpt", "FMTSINV_GST.rpt", "fmtSINV80.rpt"} <= set(listed["files"])


async def test_direct_print_goes_to_the_options_printer(client, rpts):
    """Test direct print goes to the options printer."""
    design([{"OptionName": "Std", "CrptFileName": "FMTSINV", "DefaultPrint": "Y", "ClickOperation": "D",
             "DirectPrinterName": "POS-1", "NoOfCopies": 2}])
    with respx.mock() as m:
        route = m.post(BRIDGE + "/print").mock(return_value=httpx.Response(200, json={"printed": True}))
        r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "26/S-0000001"})
    assert r.json() == {"printed": True, "printer": "POS-1", "copies": 2, "rpt": "FMTSINV"}
    assert json.loads(route.calls[0].request.content)["printer"] == "POS-1"


async def test_ctrl_click_uses_the_ctrl_click_operation(client, rpts):
    """Test ctrl click uses the ctrl click operation."""
    design([{"OptionName": "Std", "CrptFileName": "FMTSINV", "DefaultPrint": "Y", "ClickOperation": "D",
             "CtrlClickOperation": "P", "DirectPrinterName": "POS-1"}])
    with respx.mock() as m:
        m.post(BRIDGE + "/render").mock(return_value=httpx.Response(200, content=b"%PDF"))
        r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "x", "click": "C"})
    assert r.headers["content-type"] == "application/pdf"


async def test_missing_rpt_is_a_clear_error_and_no_bridge_url_uses_the_built_in_print(client, rpts, monkeypatch):
    """Test missing rpt is a clear error and no bridge url uses the built in print."""
    design([{"OptionName": "Std", "CrptFileName": "NoSuchFile", "DefaultPrint": "Y"}])
    r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "x"})
    assert r.status_code == 404 and "NoSuchFile.rpt" in r.json()["detail"]
    monkeypatch.delenv("RPT_BRIDGE_URL")
    monkeypatch.setattr(rpt_bridge, "local_bridge", lambda: False)   # no bridge built on this PC: the built-in print answers (mock_bridge.py)
    assert rpt_bridge.using_mock() and (await client.get("/print/bridge")).json()["ok"]


async def test_a_bridge_on_another_pc_is_refused_unless_allowed(client, rpts, monkeypatch):
    """Test a bridge on another pc is refused unless allowed."""
    monkeypatch.setenv("RPT_BRIDGE_URL", "http://10.1.2.3:8765")
    r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "x"})
    assert r.status_code == 503 and "this PC" in r.json()["detail"]


async def test_a_bridge_error_is_reported_not_swallowed(client, rpts):
    """Test a bridge error is reported not swallowed."""
    with respx.mock() as m:
        m.post(BRIDGE + "/render").mock(return_value=httpx.Response(500, json={"error": "Logon failed"}))
        r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "x"})
    assert r.status_code == 502 and "Logon failed" in r.json()["detail"]


async def test_rpt_names_cannot_leave_the_folder(client, rpts):
    """Test rpt names cannot leave the folder."""
    r = await client.post("/print/render", json={"kind": "sales_invoice", "doc_no": "x", "rpt": "../secret"})
    assert r.status_code == 422


async def test_multi_report_option_picks_the_file_by_the_saved_document(rpts, monkeypatch):
    """Test multi report option picks the file by the saved document."""
    design([{"OptionName": "M", "MultiRpt": "Y", "CrptFileName": "x",
             "MultiRptString1": "1åfmtPBå#h.PayTypeå=åCASHå\x00".replace("\x00", "") + "ç"}])
    monkeypatch.setattr(rpt_print.db, "fetchall", lambda sql, params=(): [{"x": 1}])
    assert rpt_print.multi_rpt_name(store.UTL_OPTIONS[0], "SINV", 7) == "fmtPB"


async def test_only_admin_can_refresh_designer_settings(cashier_client):
    """Test only admin can refresh designer settings."""
    assert (await cashier_client.post("/designer/refresh")).status_code == 403


async def test_printing_needs_a_login(anon_client):
    """Test printing needs a login."""
    assert (await anon_client.get("/print/options", params={"kind": "sales_invoice"})).status_code == 401


def test_a_printer_saved_from_a_remote_desktop_session_is_matched_to_the_one_this_pc_has():
    """Test a printer saved from a remote desktop session is matched to the one this pc has."""
    from app.reports import rpt_bridge as rb
    have = ["Microsoft Print to PDF", "\\\\saturn2\\POS-80", "EPSON TM-T82"]
    assert rb.resolve_printer("POS-80 on saturn2 (redirected 4)", have) == "\\\\saturn2\\POS-80"
    assert rb.resolve_printer("POS-80 (redirected 2)", have) == "\\\\saturn2\\POS-80"
    assert rb.resolve_printer("epson tm-t82", have) == "EPSON TM-T82"
    assert rb.resolve_printer("Some Other Printer", have) == "Some Other Printer"   # not found: the bridge says so
    assert rb.resolve_printer("POS-80 on saturn2 (redirected 4)", []) == "POS-80 on saturn2 (redirected 4)"


def test_the_servers_own_printer_wins_when_it_is_installed(monkeypatch):
    """Test the servers own printer wins when it is installed."""
    from app.reports import rpt_bridge as rb
    monkeypatch.setenv("DIRECT_PRINTER", "EPSON TM-T82")
    assert rb.resolve_printer("POS-80 on saturn2 (redirected 4)", ["EPSON TM-T82", "\\\\saturn2\\POS-80"]) == "EPSON TM-T82"
    monkeypatch.setenv("DIRECT_PRINTER", "Gone")   # not installed any more: fall back to matching the saved name
    assert rb.resolve_printer(r"POS-80 on saturn2 (redirected 4)", ["\\\\saturn2\\POS-80"]) == "\\\\saturn2\\POS-80"


def test_the_not_installed_message_lists_what_the_server_has():
    """Test the not installed message lists what the server has."""
    from app.reports import rpt_bridge as rb
    text = rb.friendly_error("Crystal Reports: Printer 'X' is not installed on this PC.", {"printer": "X", "installed_printers": ["A", "B"]})
    assert "A, B" in text and "Printer on this server" in text
    assert "can open none" in rb.friendly_error("Printer 'X' is not installed on this PC.", {"printer": "X"})


def test_printers_windows_lists_but_the_service_cannot_open_are_reported_apart(monkeypatch):
    """Test printers windows lists but the service cannot open are reported apart."""
    from app.reports import rpt_bridge as rb
    class R:
        def json(self):
            """Json."""
            return {"printers": ["POS-80 on saturn2 (redirected 4)", "EPSON L5190 Series", "Fax"]}
    monkeypatch.setattr(rb, "_call", lambda *a, **k: R())
    monkeypatch.setattr(rb, "can_open", lambda name: (False, "Windows error 1801: The printer name is invalid.") if "redirected" in name else (True, ""))
    report = rb.printer_report()
    assert report["usable"] == ["EPSON L5190 Series", "Fax"]
    assert report["refused"] == [{"name": "POS-80 on saturn2 (redirected 4)", "why": "Windows error 1801: The printer name is invalid."}]
    assert rb.installed_printers() == ["EPSON L5190 Series", "Fax"]


def test_printers_are_checked_side_by_side_and_remembered(monkeypatch):
    """Opening every printer is what made a print slow (a network printer that is off takes seconds): they are checked together
    and the answer is kept, so a second print doesn't repeat it."""
    import time
    from app.reports import rpt_bridge
    calls = []

    def slow_open(name):
        """Slow open."""
        calls.append(name)
        time.sleep(0.2)
        return True, ""
    monkeypatch.setattr(rpt_bridge, "_call", lambda path, job, method="POST": type("R", (), {"json": lambda self: {"printers": ["A", "B", "C", "D"]}})())
    monkeypatch.setattr(rpt_bridge, "can_open", slow_open)
    rpt_bridge._PRINTERS.update(at=0.0, report=None)
    started = time.perf_counter()
    first = rpt_bridge.printer_report()
    assert time.perf_counter() - started < 0.6          # four 0.2 s checks ran together, not one after another (0.8 s)
    assert first["usable"] == ["A", "B", "C", "D"]
    rpt_bridge.printer_report()
    assert len(calls) == 4                              # the second call came from the memory
    rpt_bridge.printer_report(fresh=True)
    assert len(calls) == 8
    rpt_bridge._PRINTERS.update(at=0.0, report=None)


async def test_bulk_pdf_needs_documents_and_a_known_kind(client):
    """Test bulk pdf needs documents and a known kind."""
    assert (await client.post("/print/bulk-pdf", json={"kind": "sales_invoice", "doc_nos": []})).status_code == 422
    assert (await client.post("/print/bulk-pdf", json={"kind": "nothing", "doc_nos": ["1"]})).status_code == 404
    assert (await client.post("/print/bulk-pdf", json={"kind": "sales_invoice", "doc_nos": [str(i) for i in range(101)]})).status_code == 422

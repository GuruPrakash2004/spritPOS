"""Purchase Bill → Import PDF (AI read of a supplier bill, OpenRouter mocked with respx)."""
import base64
import json

import fitz
import httpx
import pytest

from app import store
from app.invoice_import import matching as invoice_match

URL = "https://openrouter.ai/api/v1/chat/completions"


def make_pdf(text: str) -> str:
    """Make pdf."""
    doc = fitz.open()
    page = doc.new_page()
    page.insert_textbox(fitz.Rect(30, 30, 560, 800), text, fontsize=9)
    out = base64.b64encode(doc.tobytes()).decode()
    doc.close()
    return out


BILL_TEXT = ("KARNATAKA STATE BEVERAGES CORPORATION LTD\nInvoice No: INV-778  Date: 02-12-2026\n"
             "OLD MONK THE LEGEND XXX RUM 750 ML  2 cases 0 btl  rate 770.00\nUnknown Brand 9000 750 ML 1 case\n" * 3)

REPLY = {"supplier_name": "Karnataka State Beverages Corporation Ltd", "invoice_no": "INV-778", "invoice_date": "2026-12-02",
         "invoice_value": 18480, "lines": [
             {"description": "OLD MONK THE LEGEND XXX RUM 750 ML", "pack_ml": 750, "cases": 2, "bottles": 0, "bottles_per_case": 12,
              "rate_per_bottle": 770, "amount": 18480},
             {"description": "ZZZ QQQ UNKNOWN 750 ML", "pack_ml": 750, "cases": 0, "bottles": 6, "amount": 600}]}


@pytest.fixture(autouse=True)
def key(monkeypatch, tmp_path):
    """Key."""
    monkeypatch.delenv("OPENROUTER_API_KEY_ENC", raising=False)   # a key saved from Global Settings in the real .env must not leak in
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.delenv("USD_INR_RATE", raising=False)
    monkeypatch.setenv("HELD_BILLS_DIR", str(tmp_path))


def mock_ai(block_network, reply=REPLY):
    """Mock ai."""
    return block_network.post(URL).mock(return_value=httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(reply)}}]}))


async def test_parse_reads_header_and_matches_items(client, block_network):
    """Test parse reads header and matches items."""
    mock_ai(block_network)
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    assert res.status_code == 200, res.text
    j = res.json()
    assert j["header"]["supplier"]["code"] == "KSBCL"
    assert j["header"]["supplier_inv_no"] == "INV-778"
    l1, l2 = j["lines"]
    assert (l1["match"]["item_code"], l1["match"]["status"], l1["qty"]) == ("OM-750", "auto", 24)
    assert l2["match"]["status"] in ("none", "suggest")


async def test_pack_mismatch_is_not_auto(client, block_network):
    """Test pack mismatch is not auto."""
    reply = json.loads(json.dumps(REPLY))
    reply["lines"] = [{"description": "OLD MONK THE LEGEND XXX RUM 180 ML", "pack_ml": 180, "bottles": 12, "amount": 1200}]
    mock_ai(block_network, reply)
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    assert res.json()["lines"][0]["match"]["status"] != "auto"


async def test_remembered_choice_wins(client, block_network):
    """Test remembered choice wins."""
    mock_ai(block_network)
    saved = await client.post("/purchase-import/mappings", json=[{"supplier": "KSBCL", "description": "ZZZ QQQ UNKNOWN 750 ML", "item_code": "RC-750"}])
    assert saved.json() == {"saved": 1}
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    m = res.json()["lines"][1]["match"]
    assert (m["item_code"], m["status"], m["how"]) == ("RC-750", "auto", "remembered")


async def test_duplicate_invoice_warns(client, block_network):
    """Test duplicate invoice warns."""
    store.DOCS["purchase_bill"]["X1"] = {"supplier": "KSBCL", "supplier_inv_no": "inv-778", "status": "SAVED"}
    mock_ai(block_network)
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    assert any("already saved" in w for w in res.json()["warnings"])


async def test_no_key_is_503(client, monkeypatch):
    """Test no key is 503."""
    monkeypatch.delenv("OPENROUTER_API_KEY")
    monkeypatch.delenv("Open_Router_API_KEY", raising=False)
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    assert res.status_code == 503


async def test_rejects_non_pdf_and_anonymous(client, anon_client):
    """Test rejects non pdf and anonymous."""
    assert (await client.post("/purchase-import/parse", json={"file_name": "b.txt", "data": "aGk="})).status_code == 422
    assert (await anon_client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": "aGk="})).status_code == 401


def test_norm_handles_pack_wording():
    """Test norm handles pack wording."""
    assert invoice_match.norm("Old Monk 0.75 L") == invoice_match.norm("OLD MONK 750ML")


def test_bottle_count_comes_from_the_amounts_not_the_swapped_columns():
    """A KSBCL row "Rate for CB 37035.46, CBs 0, Btls 1, Amount 3086.29" the model read as 1 case: 3086.29 x 12 / 37035.46 = 1 bottle."""
    from app.invoice_import import reader as ai_invoice
    bill = ai_invoice.BillHeader.model_validate({"lines": [
        {"description": "Ballantine's Finest 750MLx12Btls(0170)", "cases": 1, "bottles": 0, "rate_per_case": 37035.46, "amount": 3086.29},
        {"description": "Black & White 750MLx12Btls(0020)", "cases": 0, "bottles": 2, "rate_per_case": 26230.5, "amount": 4371.75},
        {"description": "Breezer 275MLx24Btls(0057)", "cases": 0, "bottles": 1, "rate_per_case": 2836.36, "amount": 2836.36}]})
    a, b, c = ai_invoice._tidy(bill).lines
    assert (a.total_bottles, a.cases, a.bottles, a.sl_no) == (1, 0, 1, 1)
    assert (b.total_bottles, b.cases, b.bottles) == (2, 0, 2) and round(b.rate_per_bottle, 3) == 2185.875
    assert (c.total_bottles, c.cases, c.bottles) == (24, 1, 0) and round(c.rate_per_bottle, 2) == 118.18


def test_kssbcl_pack_wording_is_ignored_when_matching():
    """Test kssbcl pack wording is ignored when matching."""
    assert invoice_match.norm("Breezer Tangy Cranberry Flavour 275MLx24Btls(0057)") == invoice_match.norm("BREEZER TANGY CRANBERRY FLAVOUR 275ML")


async def test_a_weak_guess_is_not_preselected(client, block_network):
    """Test a weak guess is not preselected."""
    reply = json.loads(json.dumps(REPLY))
    reply["lines"] = [{"description": "ZZZ QQQ UNKNOWN RESERVE WHISKY 750 ML", "pack_ml": 750, "bottles": 6, "amount": 600}]
    mock_ai(block_network, reply)
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    m = res.json()["lines"][0]["match"]
    assert m["status"] == "none" and m["item_code"] == ""


def wrapped_kscbl_pdf() -> bytes:
    """A KSBCL-like table: the name wraps over 2-3 lines at the left, the numbers sit at the row's first line."""
    doc = fitz.open()
    page = doc.new_page(width=700, height=600)
    rows = [("Breezer Delicious Blackberry Crush", "Flavour", "275MLx24Btls(0057)", "275", "2836.36", "1", "0", "2836.36", "0"),
            ("Ballantine's Finest Blended Scotch", "Whisky 750MLx12Btls(0170)", "", "750", "37035.46", "0", "1", "3086.29", "0.08"),
            ("Black & White Blended Scotch Whisky", "750MLx12Btls(0020)", "", "750", "26230.5", "0", "2", "4371.75", "0.54")]
    y = 100
    page.insert_text((30, 70), "Sl Item Name Size Rate for CB CBs Btls Amount AROED", fontsize=8)
    for n, (a, b, c, size, rate, cb, bt, amt, ar) in enumerate(rows, 1):
        page.insert_text((30, y), str(n), fontsize=8)
        page.insert_text((60, y), a, fontsize=8)
        for x, v in zip((330, 380, 450, 490, 530, 600), (size, rate, cb, bt, amt, ar)):
            page.insert_text((x, y), v, fontsize=8)
        page.insert_text((60, y + 10), b, fontsize=8)
        if c:
            page.insert_text((60, y + 20), c, fontsize=8)
        y += 50
    page.insert_text((30, y + 10), "Total Amount: 10294.40", fontsize=8)
    data = doc.tobytes()
    doc.close()
    return data


def test_kscbl_rows_are_read_by_position_and_checked_against_the_amounts():
    """Test kscbl rows are read by position and checked against the amounts."""
    from app.invoice_import import reader as ai_invoice
    from app.invoice_import import ksbcl as ksbcl_rows
    _, _, rows = ai_invoice._pdf_parts(wrapped_kscbl_pdf())
    lines = ksbcl_rows.parse(rows)
    assert [(l["sl_no"], l["cases"], l["bottles"], l["total_bottles"]) for l in lines] == [(1, 1, 0, 24), (2, 0, 1, 12 * 0 + 1), (3, 0, 2, 2)]
    assert lines[0]["description"].endswith("275MLx24Btls(0057)") and "Flavour" in lines[0]["description"]
    assert lines[1]["rate_per_case"] == 37035.46 and lines[1]["amount"] == 3086.29


def test_a_row_that_fails_its_money_check_makes_the_whole_table_fall_back_to_the_ai():
    """Test a row that fails its money check makes the whole table fall back to the ai."""
    from app.invoice_import import ksbcl as ksbcl_rows
    rows = ["1 | Breezer Crush 275MLx24Btls(0057) | 275 | 2836.36 | 1 | 0 | 9999.00 | 0"]
    assert ksbcl_rows.parse(rows) is None


async def test_exact_rows_replace_the_models_swapped_columns(client, block_network):
    """Test exact rows replace the models swapped columns."""
    swapped = {"supplier_name": "KARNATAKA STATE BEVERAGES CORPORATION LTD", "invoice_no": "SWF1", "invoice_date": "2025-01-20", "invoice_value": 10294.40,
               "lines": [{"description": "Ballantine's", "pack_ml": 750, "cases": 12, "bottles": 0, "bottles_per_case": 12, "rate_per_case": 3086.29, "amount": 37035.46}]}
    mock_ai(block_network, swapped)
    pdf = base64.b64encode(wrapped_kscbl_pdf()).decode()
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": pdf})
    assert res.status_code == 200, res.text
    lines = res.json()["lines"]
    assert [l["qty"] for l in lines] == [24, 1, 2]
    assert lines[1]["rate"] == 3086.29


async def test_parse_reports_pages_cost_and_keeps_the_reading(client, block_network):
    """/parse says how many pages it read and what it cost, and the reading can be reopened from /results."""
    block_network.post(URL).mock(return_value=httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(REPLY)}}], "usage": {"cost": 0.0123}}))
    res = await client.post("/purchase-import/parse", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    j = res.json()
    assert j["pages"] == 1 and j["scan"] is False and j["cost"] == pytest.approx(0.0123)
    rows = (await client.get("/purchase-import/results")).json()
    assert rows[0]["file_name"] == "b.pdf" and rows[0]["invoice_no"] == "INV-778" and rows[0]["lines"] == 2
    again = (await client.get(f"/purchase-import/results/{rows[0]['id']}")).json()
    assert again["header"]["supplier_inv_no"] == "INV-778" and again["lines"][0]["qty"] == 24
    assert (await client.get("/purchase-import/results/nope")).status_code == 404


async def test_inspect_counts_pages_without_the_ai(client, block_network):
    """/inspect uses no AI call (the network is blocked) and says the PDF has a text layer."""
    res = await client.post("/purchase-import/inspect", json={"file_name": "b.pdf", "data": make_pdf(BILL_TEXT)})
    assert res.status_code == 200, res.text
    assert res.json()["pages"] == 1 and res.json()["scan"] is False
    assert (await client.post("/purchase-import/inspect", json={"file_name": "b.txt", "data": make_pdf(BILL_TEXT)})).status_code == 422


async def test_balance_shows_the_remaining_spend(client, block_network):
    """/balance passes on the key's remaining spend; an unlimited key has none."""
    from app.invoice_import import reader as ai_invoice
    block_network.get(ai_invoice.KEY_URL).mock(return_value=httpx.Response(200, json={"data": {"limit_remaining": 1.5, "usage": 0.5, "limit": 2}}))
    assert (await client.get("/purchase-import/balance")).json() == {"configured": True, "remaining": 1.5, "usage": 0.5, "limit": 2, "error": "", "rate": 88.0}
    block_network.get(ai_invoice.KEY_URL).mock(return_value=httpx.Response(401))
    assert (await client.get("/purchase-import/balance")).json()["error"] == "OpenRouter refused the key"

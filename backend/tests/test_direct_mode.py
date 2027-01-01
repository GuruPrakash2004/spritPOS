"""Direct mode (no Web_ tables): a bill is written into the desktop's own tables and nothing else; what has no desktop table is refused and undone."""
import pytest

from app import db, gsettings, sqlstore, store
from test_sqlstore import FakeCursor, FakeMeta, _sell, _tables, sql  # noqa: F401  (the fake cursor and its fixture)


@pytest.fixture(autouse=True)
def direct(monkeypatch):
    """Direct."""
    monkeypatch.setattr(db, "USE_WEB_TABLES", False)


def _no_web_table(log):
    """No web table."""
    touched = [s for s, _ in log if "Web_" in s]
    assert not touched, touched


async def test_a_sale_goes_to_the_desktops_tables_and_to_no_web_table(client, sql):
    """Test a sale goes to the desktops tables and to no web table."""
    log, _ = sql
    res = await _sell(client)
    assert res.status_code == 201, res.text
    inserted = _tables(log)
    for t in ("dbo.[TrnHdrSINV]", "dbo.[TrnDtlSINV]", "dbo.[UtlStockList]"):
        assert t in inserted, (t, inserted)
    _no_web_table(log)


async def test_cancelling_it_updates_the_header_and_takes_its_stock_rows_out(client, sql):
    """Test cancelling it updates the header and takes its stock rows out."""
    log, _ = sql
    doc_no = (await _sell(client)).json()["doc_no"]
    log.clear()
    assert (await client.post(f"/transactions/sales-invoice/{doc_no}/cancel", json={"remarks": "wrong item"})).status_code == 200
    assert any(s.startswith("UPDATE dbo.[TrnHdrSINV]") for s, _ in log)
    assert any("DELETE FROM dbo.UtlStockList" in s for s, _ in log)
    _no_web_table(log)


async def test_a_purchase_bill_goes_to_the_desktops_tables_and_to_no_web_table(client, sql):
    """Test a purchase bill goes to the desktops tables and to no web table."""
    log, _ = sql
    res = await client.post("/transactions/purchase-bill", json={
        "date": "2026-10-31", "supplier": next(iter(store.SUPPLIERS)), "supplier_inv_no": "X1", "supplier_inv_date": "2026-10-31",
        "supplier_inv_value": 0, "lines": [{"item_code": "VIN-750", "cases": 0, "bottles": 6}]})
    assert res.status_code == 201, res.text
    inserted = _tables(log)
    for t in ("dbo.[TrnHdrPB]", "dbo.[TrnDtlPB]", "dbo.[UtlStockList]"):
        assert t in inserted, (t, inserted)
    _no_web_table(log)


async def test_a_held_bill_is_kept_in_memory_and_writes_nothing(client, sql):
    """Test a held bill is kept in memory and writes nothing."""
    log, _ = sql
    res = await client.post("/transactions/sales-invoice", json={
        "date": "2026-10-31", "counter": "counter10", "customer": "CASH", "payment_type": "CASH", "salesperson": "GURU", "hold": True,
        "lines": [{"item_code": "VIN-750", "cases": 0, "bottles": 1}]})
    assert res.status_code == 201 and res.json()["doc_no"].startswith("HOLD-")
    assert [t for t in _tables(log) if "SINV" in t] == []
    _no_web_table(log)


async def test_a_setting_has_no_desktop_table_so_the_change_is_refused_and_undone(client, sql, monkeypatch):
    """Test a setting has no desktop table so the change is refused and undone."""
    log, _ = sql
    reloaded = []
    monkeypatch.setattr(sqlstore, "reload", lambda: reloaded.append(True))
    res = await client.put("/settings", json={"loyalty": {"points_per_rupee": 0.05, "alert_when_points_above": 500, "min_bill_amount": 1000}})
    assert res.status_code == 503 and "no desktop table" in res.json()["detail"], res.text
    assert reloaded == [True]
    _no_web_table(log)


def test_the_desktops_global_settings_are_read(monkeypatch):
    """Test the desktops global settings are read."""
    rows = [{"SetName": "FreezeDate", "SetValue": "30 Jun 2026"}, {"SetName": "SPID", "SetValue": "y"}, {"SetName": "Colour", "SetValue": "blue"}]
    monkeypatch.setattr(db, "fetchall", lambda sql, params=(): rows)
    assert gsettings.load_from_db() == 3   # a setting only the desktop has is read too
    assert gsettings.value("FreezeDate") == "2026-06-30" and gsettings.yes("SPID")


async def test_a_global_setting_edit_is_written_to_the_desktop_table(client, monkeypatch):
    """Direct mode: the edit goes to UtlGSettings (update, else insert), dates in the desktop's '30 Jun 2026' form."""
    from app import gsettings
    sent = []

    class Cur:
        def execute(self, sql, params=()):
            """Execute."""
            sent.append((sql.split()[0], params))
            return 1

    class Tx:
        def __enter__(self):
            """Enter."""
            return Cur()
        def __exit__(self, *a):
            """Exit."""
            return False

    monkeypatch.setattr(db, "configured", lambda: True)
    monkeypatch.setattr(db, "transaction", lambda: Tx())
    gsettings.seed()
    row = gsettings.store.GSETTINGS["FreezeDate"]
    gsettings.store.GSETTINGS["FreezeDate"] = {**row, "kind": "date", "value": "2026-06-30"}
    gsettings.save_to_db("FreezeDate")
    assert sent[0][0] == "UPDATE" and sent[0][1][0] == "30 Jun 2026" and sent[0][1][-1] == "FreezeDate"


async def test_a_customer_needs_a_gstin_and_a_currency_except_the_cash_customer(client):
    """The desktop's Customer Master marks GSTNO and CURID mandatory (Doc Designer); the walk-in CASH customer is exempt."""
    base = {"code": "C8", "name": "Asha Traders"}
    r = await client.post("/masters/customers", json=base)
    assert r.status_code == 422 and "GSTIN is mandatory" in r.json()["detail"]
    r = await client.post("/masters/customers", json={**base, "gstin": "29ABCDE1234F1Z5"})
    assert r.status_code == 422 and "Currency is mandatory" in r.json()["detail"]
    r = await client.post("/masters/customers", json={**base, "gstin": "29ABCDE1234F1Z5", "currency": "Rupees"})
    assert r.status_code == 201 and r.json()["gstin"] == "29ABCDE1234F1Z5" and r.json()["currency"] == "Rupees"
    assert (await client.post("/masters/customers", json={**base, "gstin": "bad", "currency": "Rupees", "code": "C9"})).status_code == 422


async def test_the_desktops_dash_counts_as_a_customer_gstin(client):
    """Test the desktops dash counts as a customer gstin."""
    r = await client.post("/masters/customers", json={"code": "C10", "name": "Old Customer", "gstin": "-", "currency": "Rupees"})
    assert r.status_code == 201 and r.json()["gstin"] == "-"


def test_a_password_change_is_written_to_the_desktop_user_table(monkeypatch):
    """Direct mode: change-password writes MstUser.LoginPwd in the exe's cipher (so the desktop and a restart agree), and refuses what the column can't hold."""
    import pytest
    from fastapi import HTTPException
    from app import legacy_crypto
    from app.routers import auth
    sent = []

    class Cur:
        def execute(self, sql, params=()):
            """Execute."""
            sent.append((sql.split()[0], params))
            return 1

    class Tx:
        def __enter__(self):
            """Enter."""
            return Cur()
        def __exit__(self, *a):
            """Exit."""
            return False

    monkeypatch.setattr(db, "configured", lambda: True)
    monkeypatch.setattr(db, "transaction", lambda: Tx())
    auth._write_desktop_password("ADMIN", "New@Pass123")
    assert sent[0][0] == "UPDATE" and legacy_crypto.decrypt(sent[0][1][0]) == "New@Pass123" and sent[0][1][2] == "ADMIN"
    with pytest.raises(HTTPException):
        auth._write_desktop_password("ADMIN", "x" * 32)
    with pytest.raises(HTTPException):
        auth._write_desktop_password("ADMIN", "Pässword1!")


async def test_held_bills_are_kept_in_a_file_and_come_back(client, monkeypatch, tmp_path):
    """Direct mode: a held bill is written to a file beside the backend (never to the database) and restored after a restart."""
    from app.billing import held_bills
    monkeypatch.setenv("HELD_BILLS_DIR", str(tmp_path))
    monkeypatch.setattr(held_bills, "_last", "")
    store.DOCS["sales_invoice"]["HOLD-0007"] = {"doc_no": "HOLD-0007", "status": "HOLD", "date": "2026-10-31", "lines": [{"item_code": "X", "qty": 1}], "customer": "CASH"}
    assert held_bills.dump_if_changed() is True and held_bills.dump_if_changed() is False   # written once, then unchanged
    files = list(tmp_path.glob("held_bills_*.json"))
    assert len(files) == 1 and "HOLD-0007" in files[0].read_text()
    del store.DOCS["sales_invoice"]["HOLD-0007"]
    store._seq["hold"].value = 1
    assert held_bills.restore() == 1 and store.DOCS["sales_invoice"]["HOLD-0007"]["lines"][0]["item_code"] == "X"
    assert store._seq["hold"].value == 8   # numbering goes on after the highest held bill
    del store.DOCS["sales_invoice"]["HOLD-0007"]   # released: the file follows
    assert held_bills.dump_if_changed() is True and "HOLD-0007" not in files[0].read_text()


async def test_login_settings_are_kept_in_a_file_made_when_missing(client, sql, monkeypatch, tmp_path):
    """Direct mode: Admin Master -> Login Settings has no desktop table, so it is saved to a file beside the backend and restored."""
    from app import security_file
    log, _ = sql
    monkeypatch.setenv("SECURITY_DIR", str(tmp_path))
    security_file.restore()   # a new install: the file is made
    files = list(tmp_path.glob("security_*.json"))
    assert len(files) == 1
    res = await client.put("/admin/login-settings", json={"min_length": 10})
    assert res.status_code == 200, res.text
    assert '"min_length": 10' in files[0].read_text()
    store.SECURITY.clear()
    security_file.restore()
    assert store.SECURITY["login"]["min_length"] == 10
    _no_web_table(log)


async def test_roles_and_field_rights_are_kept_in_a_file_and_come_back(client, sql, tmp_path):
    """Direct mode: a role, its rights and its field rights are saved beside the backend and restored after a restart."""
    from app import roles_file
    log, _ = sql
    res = await client.put("/admin/roles/Biller", json={"name": "Biller", "modules": ["Sales Invoice"], "rights": {"Sales Invoice": {"delete": False}}})
    assert res.status_code == 200, res.text
    res = await client.put("/admin/field-rights/Biller", json={"masters": {"items": {"mrp": "readonly"}}})
    assert res.status_code == 200, res.text
    assert len(list(tmp_path.glob("roles_*.json"))) == 1
    store.ROLES.pop("Biller")
    store.ROLE_RIGHTS.pop("Biller")
    store.FIELD_RIGHTS.clear()
    roles_file.restore()
    assert store.ROLES["Biller"] == ["Sales Invoice"]
    assert store.ROLE_RIGHTS["Biller"]["Sales Invoice"]["delete"] is False
    assert store.FIELD_RIGHTS["Biller"]["items"]["mrp"] == "readonly"
    assert (await client.delete("/admin/roles/Biller")).status_code == 204
    store.ROLES["Biller"] = ["Sales Invoice"]
    roles_file.restore()
    assert "Biller" not in store.ROLES
    _no_web_table(log)


def test_settings_go_into_a_table_made_when_missing(monkeypatch, tmp_path):
    """The one table direct mode makes: created if absent, an earlier file is copied in once, later reads ask nothing."""
    from contextlib import contextmanager

    from app import kept
    rows, log = {}, []

    class Cur:
        """Stands in for the table."""

        def execute_raw(self, sql):
            """Remember the DDL."""
            log.append(sql)

        def execute(self, sql, params=()):
            """Update or insert one row."""
            if sql.startswith("UPDATE"):
                text, name = params
                if name not in rows:
                    return 0
            else:
                name, text = params
            rows[name] = text
            return 1

    @contextmanager
    def tx():
        """One transaction."""
        yield Cur()

    monkeypatch.setattr(db, "transaction", tx)
    monkeypatch.setattr(db, "fetchone", lambda sql, params=(): {"Value": rows[params[0]]} if params[0] in rows else None)
    old = tmp_path / "roles.json"
    old.write_text('{"a": 1}', encoding="utf-8")
    kept.prepare()
    assert "IF OBJECT_ID('dbo.Web_AppSetting', 'U') IS NULL" in log[0]
    assert kept.read("roles", old) == '{"a": 1}' and rows["roles"] == '{"a": 1}'
    kept.write("roles", old, '{"a": 2}')
    assert rows["roles"] == '{"a": 2}' and kept.read("roles", old) == '{"a": 2}'


async def test_cancelling_a_document_read_from_the_database_is_written_to_it(client, sql, monkeypatch):
    """A document loaded from the desktop's tables is marked Cancelled there, not only in memory."""
    log, _ = sql
    monkeypatch.setattr(sqlstore, "_one", lambda cur, q, p=(): 1)
    monkeypatch.setattr(sqlstore, "_need_closing_tables", lambda: None)
    seen = []
    monkeypatch.setattr(sqlstore, "_update", lambda cur, table, values, where, params=(): seen.append((table, values.get("Cancelled"))) or 1)
    store.DOCS["closing_stock"]["26CSE00009"] = {"doc_no": "26CSE00009", "date": "2026-10-31", "lines": [], "invoice_no": None,
                                                 "total_amount": 0.0, "status": "SAVED", "origin": "db"}
    res = await client.post("/transactions/closing-stock/26CSE00009/cancel", json={})
    assert res.status_code == 200, res.text
    assert ("TrnHdrCSE", "Y") in seen


def test_settings_take_the_desktops_groups_and_captions(monkeypatch):
    """Every UtlGSettings row is listed under the desktop's group and caption; INVOICE and Invoice are one group."""
    from app import db, gsettings, store
    rows = [{"SetGroup": "INVOICE", "SetName": "ShowInvVal", "SetValue": "Y", "SetCaption": "ShowInvVal", "HideSetting": "N"},
            {"SetGroup": "FreezeDate", "SetName": "FreezeDate", "SetValue": "", "SetCaption": "Freeze Date", "HideSetting": "N"}]
    monkeypatch.setattr(db, "fetchall", lambda *a, **k: rows)
    monkeypatch.setattr(store, "GSETTINGS", {k: dict(v) for k, v in store.GSETTINGS.items()})
    gsettings.load_from_db()
    assert store.GSETTINGS["ShowInvVal"]["group"] == "Invoice"
    assert store.GSETTINGS["FreezeDate"]["group"] == "FreezeDate"


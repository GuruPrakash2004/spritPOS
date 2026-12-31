"""Designer fields on the vouchers, Expense Entry and Quotation (app/billing/doc_extras.py)."""
from app import sqlstore
from app.billing import doc_extras
from app.documents import field_columns, schema_meta


def _col(name, kind="varchar"):
    """One column as schema_meta.columns() gives it."""
    return {"name": name, "type": kind, "max_length": 50, "is_nullable": True, "is_identity": False, "is_computed": False}


def test_the_writers_own_columns_are_core_and_added_ones_are_not():
    """A column the web already writes is never an extra; a designer-added one is."""
    for table in doc_extras.CORE:
        assert sqlstore.DOC_CORE[table] == doc_extras.CORE[table] and table in field_columns.DOC_PATHS
    assert "narr" in sqlstore.DOC_CORE["trnhdrpmtvch"] and "vchtyp" not in sqlstore.DOC_CORE["trnhdrpmtvch"]
    assert "rmks" in sqlstore.DOC_CORE["trnhdrqtn"] and "stype" in sqlstore.DOC_CORE["trnhdrqtn"]   # the screen has its own Sales Type box


def test_saved_returns_only_the_added_fields(monkeypatch):
    """Editing gets the added columns back, not the keys, totals or core ones."""
    cols = [_col(n) for n in ("EXPID", "PrintEXPNO", "RMKS", "TOTAMT", "MYFIELD", "MYDATE")]
    cols[-1]["type"] = "datetime"
    monkeypatch.setattr(schema_meta, "columns", lambda table: cols)
    row = {"EXPID": 1, "PrintEXPNO": "x", "RMKS": "note ", "TOTAMT": 5, "MYFIELD": None, "MYDATE": "2026-01-02 00:00:00"}
    assert doc_extras.saved("TrnHdrEXP", row) == {"RMKS": "note", "MYFIELD": "", "MYDATE": "2026-01-02"}


def test_nothing_typed_reads_nothing():
    """A document with no added fields is saved as before."""
    assert doc_extras.checked("TrnHdrEXP", {}) == {} and doc_extras.saved("TrnHdrEXP", None) == {}

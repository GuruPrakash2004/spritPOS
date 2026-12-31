"""Columns added in the Doc Designer's Detail section: which count as added, what each line carries and what is refused."""
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app import store
from app.billing import line_extras
from app.documents import schema_meta


def _col(name, kind="varchar", length=20):
    """A column as sys.columns describes it."""
    return {"name": name, "type": kind, "max_length": length, "precision": 0, "scale": 0, "is_nullable": True, "is_identity": False, "is_computed": False}


@pytest.fixture
def batch_column(monkeypatch):
    """TrnDtlPI with a BATCH column the designer shows as mandatory."""
    monkeypatch.setattr(schema_meta, "columns", lambda table: [_col("PIID", "int"), _col("PIQty", "decimal"), _col("BATCH")] if table == "TrnDtlPI" else [])
    monkeypatch.setattr(store, "UTL_DOCS", {1280: {"DocID": 1280, "DocName": "Purchase Indent", "HdrTblName": "TrnHdrPI", "DtlTblName": "TrnDtlPI"}})
    monkeypatch.setattr(schema_meta.designer, "fields_for", lambda doc_id: [{"FldCode": "BATCH", "FldSection": "Detail", "FldCaption": "Batch No", "FldBlnMandatory": "Y"}])
    monkeypatch.setattr(line_extras, "fields", lambda kind: [{"code": "BATCH", "section": "Detail"}])


def test_only_shown_columns_the_web_does_not_fill_count(batch_column):
    """A new Detail column counts; the grid's own, a hidden one, a header one and one the table lacks do not."""
    assert line_extras.is_added("purchase_indent", {"code": "BATCH", "section": "Detail"})
    for field in ({"code": "PIQty", "section": "Detail"}, {"code": "BATCH", "section": "Detail", "hidden": True},
                  {"code": "BATCH", "section": "Header"}, {"code": "NOSUCH", "section": "Detail"}):
        assert not line_extras.is_added("purchase_indent", field)


def test_each_line_carries_its_value_and_a_mistake_names_the_line(batch_column):
    """The typed value goes on its own line; a blank mandatory box is refused with the line number, unless the bill is held."""
    lines = [{}, {}]
    source = [SimpleNamespace(extras={"batch": "A1"}), SimpleNamespace(extras={"BATCH": ""})]
    with pytest.raises(HTTPException) as refused:
        line_extras.attach("purchase_indent", source, (lines, {}))
    assert refused.value.detail == "Line 2: Enter the Batch No"
    held = [{}, {}]
    line_extras.attach("purchase_indent", source, (held, {}), hold=True)
    assert [l["extras"] for l in held] == [{"BATCH": "A1"}, {}]


def test_nothing_changes_without_an_added_column(monkeypatch):
    """A shop with no added column gets its priced lines back untouched."""
    monkeypatch.setattr(line_extras, "fields", lambda kind: [])
    lines = [{"item_code": "X"}]
    line_extras.attach("sales_invoice", [SimpleNamespace(extras={"JUNK": 1})], (lines, {}))
    assert lines == [{"item_code": "X"}]


def test_a_bill_the_server_makes_is_not_asked_for_the_boxes(batch_column):
    """Physical stock and the like send no added values: they save as before."""
    lines = [{}]
    line_extras.attach("purchase_indent", [SimpleNamespace(extras={})], (lines, {}))
    assert lines == [{"extras": {}}]


def test_listing_a_held_bill_keeps_what_was_typed(batch_column, monkeypatch):
    """A held bill is not in the database: its values are left alone."""
    monkeypatch.setattr(line_extras, "fields", lambda kind: [{"code": "BATCH"}, {"code": "NOTE"}])
    held = {"doc_no": "HOLD-0001", "status": "HOLD", "lines": [{"item_code": "X", "extras": {"BATCH": "A1"}}]}
    line_extras.filled("sales_invoice", [held])
    assert held["lines"][0]["extras"] == {"BATCH": "A1"}


def test_editing_keeps_a_value_the_request_cannot_set(batch_column, monkeypatch):
    """A read-only column holds what the desktop stored after the bill is edited."""
    monkeypatch.setattr(line_extras, "fields", lambda kind: [{"code": "BATCH", "readonly": True}])
    old = {"doc_no": "26/PI-1", "lines": [{"item_code": "X", "extras": {"BATCH": "KEEP"}}]}
    lines = [{"item_code": "X"}]
    line_extras.attach("purchase_indent", [SimpleNamespace(extras={"BATCH": "changed"})], (lines, {}), base=old)
    assert lines[0]["extras"] == {"BATCH": "KEEP"}

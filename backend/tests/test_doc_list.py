"""The Purchase Bill list's desktop fields (GET /transactions/list-fields/purchase-bill)."""

from datetime import datetime
from decimal import Decimal

from app import db

async def test_fields_follow_the_header_table(client, monkeypatch):
    """Every column but the hidden ones, the supplier's code and name for its ID, the desktop's ticked columns first."""
    def fake(sql, params=()):
        """The two queries' rows."""
        if "UtlSearchSettings" in sql:
            return [{"SearchFld": "PBNO"}, {"SearchFld": "SUPPNAME"}, {"SearchFld": "GRNDTOT"}, {"SearchFld": "PBID"}]
        return [{"PBID": 1, "PBNO": "2600001 ", "PBDate": datetime(2026, 5, 2), "SUPPID": 7, "AddedBy": "X",
                 "GRNDTOT": Decimal("12.50"), "_SUPPCODE": "S1", "_SUPPNAME": "Depot"}]
    monkeypatch.setattr(db, "fetchall", fake)
    res = await client.get("/transactions/list-fields/purchase-bill?from_date=2026-01-01")
    data = res.json()
    assert [c["key"] for c in data["columns"]] == ["PBID", "PBNO", "PBDate", "SUPPCODE", "SUPPNAME", "GRNDTOT"]
    assert data["defaults"] == ["PBNO", "SUPPNAME", "GRNDTOT"]
    assert data["rows"]["2600001"]["SUPPNAME"] == "Depot" and data["rows"]["2600001"]["PBDate"] == "2026-05-02"

"""The desktop's List window fields for a document (ViewForm.vb getShowFindQry): every column of the header table, IDs shown as
their codes / names, the columns ticked at first taken from UtlSearchSettings. Read only."""

import logging
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends

from .. import db, db_store
from .auth import get_current_user, hides_cost

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/transactions", tags=["Document lists"])

# The columns the desktop leaves out of every list window.
HIDDEN = {"AMMENDMENT", "IMGPRINT", "AMMDETAILS", "AMMNO", "AMMDATE", "AUTHORISED", "AUTHON", "AUTHBY", "ADDEDBY", "ADDEDON",
          "CHANGEDBY", "CHANGEDON", "RGUID"}
MONEY = ("AMT", "TOT", "VALUE", "TCS", "NET")   # column names holding money
# All a role without cost access sees: a list of what is safe, so a new or oddly named money column is never shown by mistake.
NO_COST = {"PBID", "PBNO", "PREFIX", "PRINTPBNO", "PBDATE", "PBDATEYEAR", "PBDATEMONTH", "SUPPID", "PARTYNAME", "PARTYADD1", "PARTYADD2",
           "PARTYADD3", "PARTYADD4", "PARTYCITY", "PARTYSTATE", "PARTYPINCODE", "PARTYCOUNTRY", "PARTYCNAME", "PARTYCMOB", "PARTYCEMAIL",
           "PARTYCDESIG", "LOCID", "CANCELLED", "RMKS", "SUPPINVNO", "SUPPINVDATE", "PURCHASETYPE"}


def _cell(value):
    """A database value as the list shows it (dates as yyyy-mm-dd)."""
    if isinstance(value, (datetime, date)):
        return value.isoformat()[:10]
    if isinstance(value, Decimal):
        return float(value)
    return value.strip() if isinstance(value, str) else value


def _is_money(column: str, value) -> bool:
    """Whether a column holds money: a number under a money name (AMTINWRDS is text)."""
    return isinstance(value, (int, float, Decimal)) and any(part in column.upper() for part in MONEY)


def catch_up(kind: str, from_date: date | None) -> None:
    """Before a document list: bills made on other PCs, and purchase bills older than those loaded at start-up."""
    if kind == "sales_invoice":
        db_store.refresh_recent_sales()
    elif kind == "purchase_bill" and from_date:
        db_store.ensure_days(from_date, date.today(), purchases=True)


@router.get("/list-fields/purchase-bill")
def purchase_bill_list_fields(from_date: date, current_user: dict = Depends(get_current_user)):
    """The Purchase Bill list's columns, the ones ticked at first, and each bill's values by bill number."""
    try:
        rows = db.fetchall(
            """SELECT h.*, s.SUPPCODE AS [_SUPPCODE], s.SUPPNAME AS [_SUPPNAME] FROM TrnHdrPB h WITH (NOLOCK)
               LEFT JOIN MstSUPP s WITH (NOLOCK) ON s.SUPPID = h.SUPPID WHERE h.PBDate >= ? ORDER BY h.PBID DESC""",
            (from_date.isoformat(),))
        ticked = db.fetchall("SELECT SearchFld FROM UtlSearchSettings WITH (NOLOCK) WHERE DocName = 'Purchase BillVIEW'")
    except Exception as e:   # no database: the web's own list columns stay
        logger.warning("Purchase Bill list fields not read: %s", e)
        rows, ticked = [], []
    costless = hides_cost(current_user)
    keys: list[str] = []
    for name in (rows[0] if rows else {}):
        if name.startswith("_") or name.upper() in HIDDEN or (costless and name.upper() not in NO_COST):
            continue
        keys += ["SUPPCODE", "SUPPNAME"] if name.upper() == "SUPPID" else [name]
    values = {}
    for row in rows:
        shown = {**row, "SUPPCODE": row.get("_SUPPCODE"), "SUPPNAME": row.get("_SUPPNAME")}
        values[str(row.get("PBNO") or "").strip()] = {k: _cell(shown.get(k)) for k in keys}
    known = {k.upper(): k for k in keys}
    defaults = [known[f] for f in (str(t.get("SearchFld") or "").upper() for t in ticked) if f in known and f != "PBID"]
    columns = [{"key": k, "kind": "money" if any(_is_money(k, v[k]) for v in values.values()) else "text"} for k in keys]
    return {"columns": columns, "defaults": defaults, "rows": values}

"""Designer fields on the vouchers, Expense Entry and Quotation: the header columns their screens don't already write.

The core sets below (the columns each writer fills itself) are added to sqlstore.DOC_CORE, so GET /designer/screen/{id}
marks them `modelled` and only the other designer fields are drawn, checked here and saved with the document."""
from fastapi import HTTPException

from .. import sqlstore
from ..documents import schema_meta

VOUCHERS = ("PMTVCH", "RCPTVCH", "CRDNT", "DBTNT", "CNTVCH", "JNRVCH")
_COMMON = {"prefix", "cancelled", "authorised", "authby", "authon"}


def _numbered(sh: str) -> set[str]:
    """The key, number and date columns every desktop document of this short name has."""
    s = sh.lower()
    return {f"{s}id", f"{s}no", f"print{s}no", f"{s}date", f"{s}dateyear", f"{s}datemonth"} | _COMMON


CORE = {f"trnhdr{v.lower()}": _numbered(v) | {"narr", "totdr", "totcr", "amtinwords", "chqno", "chqddno", "chqdt", "chqamt", "cardno", "crdamt", "bank"}
        for v in VOUCHERS}
CORE["trnhdrexp"] = _numbered("EXP") | {"totamt", "amtinwords"}   # RMKS is not typed on the web screen: it is a designer field there
CORE["trnhdrqtn"] = _numbered("QTN") | {"custid", "partyname", "partyadd1", "partyadd2", "partyadd3", "partyadd4", "partycity", "partystate",
                                        "partypincode", "partycountry", "partycname", "partycmob", "partycemail", "partycdesig", "totqty",
                                        "amtinwrds", "rmks", "total", "grndtot", "cramt", "cashamt", "systype", "stype"}
sqlstore.DOC_CORE.update(CORE)


def add_other(totals: dict, amount: float) -> dict:
    """A document's totals with its Other Amount added to the net."""
    return {**totals, "other": amount, "net": round(totals["net"] + amount, 2)}


def _skip(table: str) -> set[str]:
    """Columns that are never a designer extra of this table."""
    return CORE[table.lower()] | sqlstore._NOT_EXTRA


def checked(table: str, extras: dict | None) -> dict:
    """The typed designer fields, checked against the table and the designer's rules; 422 with a message when one is wrong."""
    if not extras:
        return {}
    allowed = {k: v for k, v in extras.items() if not sqlstore.doc_blocked(str(k))}
    try:
        return schema_meta.clean_extras(table, allowed, _skip(table))
    except ValueError as e:
        raise HTTPException(422, str(e))


def saved(table: str, row: dict | None) -> dict:
    """The designer fields of a saved header row, so editing it shows what is stored."""
    if not row:
        return {}
    have = {str(k).lower(): v for k, v in row.items()}
    out = {}
    for col in schema_meta.columns(table):
        name = str(col.get("name") or "")
        low = name.lower()
        if not name or low not in have or low in _skip(table) or sqlstore.doc_blocked(name) or not schema_meta.editable(col):
            continue
        value = have[low]
        out[name] = "" if value is None else (str(value)[:10] if col["type"] in schema_meta.DATE_TYPES else str(value).strip())
    return out

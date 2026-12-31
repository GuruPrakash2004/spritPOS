"""Columns added in the Doc Designer's Detail section of a document that has an item grid (Sales Invoice, Purchase Bill,
Purchase Indent, Sales Return, Stock Deduction).

A column is "added" when the designer shows it, the line table has it and the web's own line writer doesn't fill it (CORE).
Each line carries them as `extras`: checked against the table and the designer's rules (a formula column is worked out
here, never taken from the request), written with the line (sqlstore) and read back when a saved document is opened."""
import logging
import re
from datetime import date
from decimal import Decimal

from fastapi import HTTPException

from .. import db, sqlstore, store
from ..documents import doc_engine, schema_meta

logger = logging.getLogger(__name__)

# kind -> (designer document, header table, line table, id column, number column)
DOCS = {
    "sales_invoice": ("Sales Invoice", "TrnHdrSINV", "TrnDtlSINV", "SINVID", "SINVNO"),
    "purchase_bill": ("Purchase Bill", "TrnHdrPB", "TrnDtlPB", "PBID", "PBNO"),
    "purchase_indent": ("Purchase Indent", "TrnHdrPI", "TrnDtlPI", "PIID", "PINO"),
    "sales_return": ("Sales Return", "TrnHdrSR", "TrnDtlSR", "SRID", "SRNO"),
    "stock_deduction": ("Stock Deduction", "TrnHdrSTKDED", "TrnDtlSTKDED", "STKDEDID", "STKDEDNO"),
}
_KEYS = {"slno", "itemslno", "itemid", "uomid", "stkqty", "mrp", "netamt"}
# Columns the web's line writer fills, or the grid already shows under its own heading.
CORE = {
    "sales_invoice": _KEYS | set("sinvid sinvdtlid sinvqty sinvrate sinvamt cgstamt sgstamt sinvqtyinltrs itemamt nettot basicrate subtot gstamt "
                                 "itemselrate totitemselrate cgstper sgstper discamt discper unitspldiscamt totspldiscamt totitemdiscamt discamt2 "
                                 "totitemdiscamt2 cessper cessamt compcessamt compcess".split()),
    "purchase_bill": _KEYS | set("pbid pbdtlid pbqty pbrate pbamt noofcases noofbottles pbqtyinltrs cgstamt sgstamt cgstper sgstper cessper cessamt "
                                 "compcess totgstamt".split()),
    "purchase_indent": _KEYS | set("piid pidtlid piqty pirate piamt noofcases noofbottles".split()),
    "sales_return": _KEYS | set("srid srdtlid srqty srrate sramt srqtyinltrs".split()),
    "stock_deduction": _KEYS | set("stkdedid stkdeddtlid stkdedqty stkdedqtyinltrs".split()),
}


def kind_of(header_table: str) -> str | None:
    """The document kind saved in this header table, or None when it has no item grid."""
    return next((k for k, d in DOCS.items() if d[1].lower() == str(header_table or "").lower()), None)


def is_added(kind: str | None, field: dict) -> bool:
    """Is this field of the screen definition a Detail column the designer added?"""
    if kind not in DOCS or str(field.get("section") or "").lower() != "detail" or field.get("hidden"):
        return False
    code = str(field.get("code") or "").lower()
    col = next((c for c in schema_meta.columns(DOCS[kind][2]) if c["name"].lower() == code), None)
    return bool(col) and code not in CORE[kind] and schema_meta.editable(col)


def fields(kind: str) -> list[dict]:
    """The added columns of this document, as the screen definition describes them."""
    doc_id = doc_engine.doc_id_of(DOCS[kind][0])
    every = (schema_meta.screen(doc_id) or {}).get("fields", []) if doc_id is not None else []
    return [f for f in every if is_added(kind, f)]


def _filled_in(value) -> bool:
    """Does this box hold something?"""
    return str(value if value is not None else "").strip() != ""


def _kept(kind: str, base: dict | None) -> dict:
    """The saved document's line values by item, in line order, for an edit. Reading them must work: saving the lines
    again without them would blank what the database holds."""
    if not base:
        return {}
    out: dict = {}
    for line in filled(kind, [base], strict=True)[0].get("lines", []):
        out.setdefault(line.get("item_code"), []).append(line.get("extras") or {})
    return out


def attach(kind: str, inputs: list, priced: tuple, hold: bool = False, base: dict | None = None) -> tuple:
    """Put each priced line's added columns on it as `extras`, from the matching request line. 422 names the line and
    the reason. A held bill is unfinished, so its blank boxes are not checked; nor are those of a line that carries no
    added value at all (bills the server makes itself: physical stock, closing stock, AI indent), which takes the
    designer's defaults. `base` is the saved document being edited: a column the request can't set (read-only) keeps
    what it held."""
    lines, _tot = priced
    added = fields(kind)
    if not added:
        return priced
    typed = [f for f in added if not f.get("formula") and not f.get("readonly")]
    saved = _kept(kind, base)
    for n, (source, line) in enumerate(zip(inputs, lines), start=1):
        given = {str(k).lower(): v for k, v in (getattr(source, "extras", None) or {}).items()}
        values = {f["code"]: given.get(f["code"].lower(), "" if given else (f.get("default") if f.get("use_default") else "")) for f in typed}
        if hold or not given:
            values = {k: v for k, v in values.items() if _filled_in(v)}
        try:
            line["extras"] = schema_meta.clean_extras(DOCS[kind][2], values, CORE[kind])
        except ValueError as e:
            raise HTTPException(422, f"Line {n}: {e}")
        queue = saved.get(line.get("item_code"))
        for code, value in (queue.pop(0) if queue else {}).items():
            if code not in values and code not in line["extras"] and _filled_in(value):
                line["extras"][code] = value
    worked = [f["code"] for f in added if f.get("formula")]
    if worked:
        rows = doc_engine.compute(kind, {"lines": lines, "totals": {}})["rows"]
        for line, row in zip(lines, rows):
            low = {str(k).lower(): v for k, v in row.items()}
            line["extras"].update({code: low[code.lower()] for code in worked if code.lower() in low})
    return priced


def hidden_cost(kind: str, line: dict) -> dict:
    """For a role without cost access: `{extras}` without the worked-out columns that come from rates or amounts."""
    if not line.get("extras"):
        return {}
    money = {f["code"].lower() for f in fields(kind) if re.search(r"rate|amt|amount|mrp", str(f.get("formula") or ""), re.I)}
    return {"extras": {k: v for k, v in line["extras"].items() if k.lower() not in money}}


def _plain(value):
    """A database value as the screen holds it."""
    if value is None:
        return ""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, date):
        return value.isoformat()[:10]
    return value.strip() if isinstance(value, str) else value


def filled(kind: str, docs, strict: bool = False) -> list[dict]:
    """The documents, with the added columns of lines read from the database filled in (one query for all that lack
    them), so opening and saving a desktop bill keeps what its lines hold. What a line already has wins, and a held bill is not
    in the database. A database error leaves the documents as they are, or with `strict` refuses (503)."""
    docs = list(docs)
    if kind not in DOCS:
        return docs
    codes = [f["code"] for f in fields(kind)]
    need = [d for d in docs if d.get("status") != "HOLD" and any(c.lower() not in {k.lower() for k in l.get("extras") or {}} for l in d.get("lines", []) for c in codes)]
    if not codes or not need:
        return docs
    _name, hdr, dtl, id_col, no_col = DOCS[kind]
    names = {c["name"].lower(): c["name"] for c in schema_meta.columns(dtl)}
    select = ", ".join(f"d.[{names[c.lower()]}] AS x{i}" for i, c in enumerate(codes))
    keys = {key: d["doc_no"] for d in need for key in (d["doc_no"], sqlstore._short_no(d["doc_no"]))}
    found: dict = {}
    try:
        asked = list(keys)
        for start in range(0, len(asked), 500):
            # Literals on the number column alone, as the bill loaders do: it is the indexed key (SINVNO), and a parameter or an
            # OR with the printed number scans the 700,000-row invoice table (20 s instead of 0.01 s).
            numbers = ", ".join("'" + str(k).replace("'", "''") + "'" for k in asked[start:start + 500])
            for r in db.fetchall(f"""SELECT h.[{no_col}] AS no, d.ITEMID, {select}
                    FROM dbo.[{hdr}] h WITH (NOLOCK) JOIN dbo.[{dtl}] d WITH (NOLOCK) ON d.[{id_col}] = h.[{id_col}]
                    WHERE h.[{no_col}] IN ({numbers}) ORDER BY d.SlNo"""):
                doc_no = keys.get(str(r["no"]).strip())
                found.setdefault((doc_no, str(r["ITEMID"])), []).append({c: _plain(r[f"x{i}"]) for i, c in enumerate(codes)})
    except Exception as e:   # noqa: BLE001 - the documents still open, without the added columns
        logger.warning("Added line columns of %s not read: %s", kind, str(e)[:160])
        if strict:
            raise HTTPException(503, "The saved values of the added columns could not be read. Nothing was changed; try again.")
        return docs
    for d in need:
        for line in d.get("lines", []):
            rows = found.get((d["doc_no"], str((store.ITEMS.get(line.get("item_code")) or {}).get("_itemid", ""))))
            if rows:
                line["extras"] = {**rows.pop(0), **(line.get("extras") or {})}
    return docs

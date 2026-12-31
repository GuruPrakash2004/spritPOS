"""Purchase Bill cess, the desktop's way (frmTrnPBM / Doc Designer): each line keeps Cess % (from MstITEM.CESSPER) and a hidden
Cess Rate per bottle (from MstITEM.COMPCESS); CESSAMT = PBAmt × CESSPER / 100 and COMPCESS = PBQty × CESSRATE. The header keeps
their sums apart (TOTCESS, TOTCOMPCESS)."""


def _num(value) -> float:
    """A number, 0 for anything else (TOTCOMPCESS is a text column)."""
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _item_value(item: dict, column: str) -> float:
    """An Item Master column the web carries in `extras`."""
    return next((_num(v) for k, v in (item.get("extras") or {}).items() if k.lower() == column), 0.0)


def typed(ln, item: dict, amount: float, qty: float, kind: str | None, with_gst: bool) -> dict:
    """What a priced Purchase Bill line carries besides the usual figures: a typed GST %, and its cess."""
    if kind != "purchase_bill" or not with_gst:
        return {}
    out = {k: v for k, v in (("cgst_per", ln.cgst_per), ("sgst_per", ln.sgst_per)) if v is not None}
    per = ln.cess_per if ln.cess_per is not None else _item_value(item, "cessper")
    rate = ln.cess_rate if ln.cess_rate is not None else _item_value(item, "compcess")
    if per or rate:
        out.update(cess_per=per, cess_rate=rate, cess=round(amount * per / 100, 2), comp_cess=round(qty * rate, 2))
    return out


def total(lines: list[dict], sent: float) -> float:
    """The bill's cess: its lines' own, else the figure sent with the bill."""
    own = round(sum(l.get("cess", 0) + l.get("comp_cess", 0) for l in lines), 2)
    return own or sent


def header_values(doc: dict) -> dict:
    """TrnHdrPB's two cess totals."""
    comp = round(sum(_num(l.get("comp_cess")) for l in doc.get("lines", [])), 2)
    return {"TOTCESS": round(_num(doc.get("totals", {}).get("cess")) - comp, 2), "TOTCOMPCESS": comp}


def line_values(line: dict) -> dict:
    """TrnDtlPB's GST % and cess columns, and the GST / net amounts including them."""
    out = {c: line[k] for c, k in (("CGSTPER", "cgst_per"), ("SGSTPER", "sgst_per"), ("CESSPER", "cess_per"),
                                   ("CESSRATE", "cess_rate"), ("CESSAMT", "cess"), ("COMPCESS", "comp_cess")) if k in line}
    tax = sum(_num(line.get(k)) for k in ("cgst", "sgst", "cess", "comp_cess"))
    return {**out, "TOTGSTAMT": round(tax, 2), "NETAMT": round(_num(line.get("amount")) + tax, 2)}


def loaded(row: dict) -> dict:
    """A saved line's cess, as the database keeps it."""
    comp, rate, qty = _num(row.get("COMPCESS")), _num(row.get("CESSRATE")), _num(row.get("PBQty"))
    return {"cess_per": _num(row.get("CESSPER")), "cess_rate": rate or (round(comp / qty, 4) if qty else 0.0),
            "cess": _num(row.get("CESSAMT")), "comp_cess": comp}

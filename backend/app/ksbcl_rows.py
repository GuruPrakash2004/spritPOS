"""Exact reading of the item rows of a KSBCL "Bill Of Invoice" (Sl No | Item Name | Size(ml) | Rate for CB | CBs | Btls | Amount(Rs.) | AROED Per Btls).

A model reading the PDF's text can mix up those numeric columns (it once took the Amount for the Rate for CB). The rows are laid out in a table, so
`ai_invoice` hands this module the PDF's text rows rebuilt from the word positions (one string per visual row, cells split by " | "), and this
reads each row by position: serial number first, then the name (which may go on to the next lines), then the six numbers at the end.
Every row is checked against the money: Amount = CBs x Rate for CB + Btls x (Rate for CB / bottles per case), with the bottles per case from the
name ("750MLx12Btls(0170)"). If ANY row fails the check, or the PDF is not in this layout, nothing is returned and the AI's reading is used as it is.
"""
import re

NUM = r"\d[\d,]*(?:\.\d+)?"
NAME_PACK = re.compile(r"x\s*(\d+)\s*btls?", re.I)
TOLERANCE = 0.06   # rupees: the amounts are rounded to the paisa


def _num(token: str) -> float | None:
    """Num."""
    if not re.fullmatch(NUM, token):
        return None
    return float(token.replace(",", ""))


def _tokens(line: str) -> list[str]:
    """Tokens."""
    return line.replace("|", " ").split()


def _row_start(tokens: list[str], expect: int) -> dict | None:
    """The numbers of a row that begins with serial number `expect`, or None when this line is not that row."""
    if len(tokens) < 8 or tokens[0] != str(expect):
        return None
    nums = [_num(t) for t in tokens[-6:]]
    if any(n is None for n in nums):
        return None
    size, rate_cb, cbs, btls, amount, aroed = nums
    if not (50 <= size <= 5000) or cbs != int(cbs) or btls != int(btls):
        return None
    return {"pack_ml": size, "rate_per_case": rate_cb, "cases": int(cbs), "bottles": int(btls), "amount": amount, "aroed_per_bottle": aroed,
            "name": " ".join(tokens[1:-6])}


def parse(rows: list[str]) -> list[dict] | None:
    """The bill's item lines (as dicts for ai_invoice.BillLine), or None when the rows are not a KSBCL table or any row fails its money check."""
    out: list[dict] = []
    current: dict | None = None
    for line in rows:
        tokens = _tokens(line)
        if not tokens:
            continue
        start = _row_start(tokens, len(out) + 1)
        if start:
            current = start
            out.append(current)
        elif current is not None:
            if re.match(r"(total|grand|net|amount in|sub ?total|page)\b", line.strip(), re.I) or sum(_num(t) is not None for t in tokens) >= 3:
                current = None   # the table has ended (totals, notes)
            else:
                current["name"] += " " + " ".join(tokens)   # the name wraps onto the next line
    if not out:
        return None
    for r in out:
        m = NAME_PACK.search(r["name"])
        bpc = int(m.group(1)) if m else 0
        if not bpc or not r["rate_per_case"]:
            return None
        expected = r["cases"] * r["rate_per_case"] + r["bottles"] * r["rate_per_case"] / bpc
        if abs(expected - r["amount"]) > TOLERANCE:
            return None
        r["bottles_per_case"] = bpc
        r["total_bottles"] = r["cases"] * bpc + r["bottles"]
    return [{**r, "sl_no": i, "description": r.pop("name")} for i, r in enumerate(out, 1)]

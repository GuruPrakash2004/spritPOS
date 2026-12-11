"""Match the lines of an AI-read supplier bill (app/invoice_import/reader.py) to the shop's items and its supplier.

Pure matching, no writes to the shop's database. What the user confirms is remembered in a small JSON file beside the backend
(backend/data/invoice_item_map_<database>.json, git-ignored; the app never creates a table in a client database), keyed by supplier and the
bill's wording, so the same wording matches by itself next time.
"""
import difflib
import json
import os
import re
import threading
from pathlib import Path

from .. import db, store

AUTO_SCORE = 0.85    # at or above this, and clearly ahead of the next candidate, a line is matched without asking
AUTO_GAP = 0.10
PICK_SCORE = 0.80    # a best candidate below this is offered in the list but not selected
SUGGEST_SCORE = 0.45  # below this a candidate is not even offered
NOISE = {"WHISKY", "WHISKEY", "BOTTLE", "BTL", "BTLS", "PET", "GLASS", "ML", "THE", "OF", "AND", "WITH", "NO", "CB", "CASE", "CASES"}


def _path() -> Path:
    """Path."""
    base = Path(os.getenv("HELD_BILLS_DIR") or Path(__file__).resolve().parent.parent / "data")
    return base / f"invoice_item_map_{re.sub(r'[^A-Za-z0-9_.-]', '_', db.DB_NAME or 'shop')}.json"


def _words(text: str) -> list[str]:
    """Words."""
    t = (text or "").upper().replace("&", " AND ")
    t = re.sub(r"(\d+(?:\.\d+)?)\s*ML\s*X\s*\d+\s*BTLS?\s*(?:\(\s*\d+\s*\))?", r"\1ML ", t)   # KSBCL: "275MLx24Btls(0057)" is just 275ML
    t = re.sub(r"(\d+(?:\.\d+)?)\s*(ML|L|LTR|LTRS|LITRE|LITRES)\b", lambda m: _pack_word(m.group(1), m.group(2)), t)
    t = re.sub(r"[^A-Z0-9 ]+", " ", t)
    return [w for w in t.split() if w not in NOISE]


def _pack_word(n: str, unit: str) -> str:
    """Pack word."""
    ml = float(n) * (1000 if unit != "ML" else 1)
    return f" {int(round(ml))}ML "


def norm(text: str) -> str:
    """Norm."""
    return " ".join(_words(text))


def _item_pack_ml(item: dict) -> float:
    """Item pack ml."""
    lit = item.get("litres_per_bottle") or 0
    if lit:
        return round(float(lit) * 1000)
    m = re.search(r"(\d+(?:\.\d+)?)\s*(ml|l)\b", str(item.get("package") or ""), re.I)
    if not m:
        return 0
    return round(float(m.group(1)) * (1000 if m.group(2).lower() == "l" else 1))


# ---------- remembered choices ----------

_LOCK = threading.Lock()   # /mappings runs in the threadpool: serialise the read-modify-write of the JSON file


def _load() -> dict:
    """Load."""
    p = _path()
    try:
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    except (OSError, ValueError):
        return {}


def remember(rows: list[tuple[str, str, str]]) -> int:
    """Keep (supplier code, bill wording, item code) choices. Returns how many were stored."""
    with _LOCK:
        data, n = _load(), 0
        for supplier, description, item_code in rows:
            key = f"{supplier}|{norm(description)}"
            if not norm(description) or item_code not in store.ITEMS:
                continue
            data[key] = item_code
            n += 1
        if n:
            p = _path()
            p.parent.mkdir(parents=True, exist_ok=True)
            tmp = p.with_suffix(".tmp")
            tmp.write_text(json.dumps(data, indent=1, sort_keys=True), encoding="utf-8")
            tmp.replace(p)   # atomic
    return n


# ---------- supplier ----------

def match_supplier(name: str, gstin: str) -> dict:
    """{code, name, confidence, how} of the best supplier, or code '' when none is close."""
    sups = [s for s in store.SUPPLIERS.values() if s.get("active", True)]
    g = (gstin or "").strip().upper()
    if g:
        for s in sups:
            if (s.get("gstin") or "").strip().upper() == g:
                return {"code": s["code"], "name": s["name"], "confidence": 1.0, "how": "GSTIN"}
    ex = store.find(store.SUPPLIERS, name) if name else None
    if ex:
        return {"code": ex["code"], "name": ex["name"], "confidence": 1.0, "how": "name"}
    n = norm(name)
    if re.search(r"KARNATAKA STATE BEVERAGE|KSBCL", name.upper()):
        ks = next((s for s in sups if s["code"] == "KSBCL" or "KSBCL" in s["name"].upper() or "KARNATAKA STATE BEVERAGE" in s["name"].upper()), None)
        if ks:
            return {"code": ks["code"], "name": ks["name"], "confidence": 0.9, "how": "KSBCL"}
    best, best_s = None, 0.0
    for s in sups:
        sc = difflib.SequenceMatcher(None, n, norm(s["name"])).ratio() if n else 0.0
        if sc > best_s:
            best, best_s = s, sc
    if best and best_s >= 0.7:
        return {"code": best["code"], "name": best["name"], "confidence": round(best_s, 2), "how": "similar name"}
    return {"code": "", "name": "", "confidence": 0.0, "how": ""}


# ---------- items ----------

def _score(desc_words: list[str], pack: float, rate: float, item: dict) -> float:
    """Score."""
    names = [item.get("name", ""), item.get("short_name", "")] + list(item.get("aliases") or [])
    brand = item.get("brand", "")
    dset, best = set(desc_words), 0.0
    dtext = " ".join(desc_words)
    for nm in names:
        w = _words(nm)
        if not w:
            continue
        iset = set(w)
        inter = len(dset & iset)
        cover = inter / max(len(iset - {f"{int(pack)}ML"}), 1) if inter else 0.0   # how much of the item's name the bill wording has
        seq = difflib.SequenceMatcher(None, dtext, " ".join(w)).ratio()
        jacc = inter / len(dset | iset) if dset | iset else 0.0
        best = max(best, 0.4 * seq + 0.35 * jacc + 0.25 * min(cover, 1.0))
    if brand and norm(brand) and norm(brand) in dtext:
        best += 0.05
    ip = _item_pack_ml(item)
    if pack and ip:
        best += 0.10 if abs(pack - ip) < 1 else -0.40
    pr = item.get("purchase_rate") or 0
    if rate and pr and abs(rate - pr) / pr < 0.08:
        best += 0.03
    return max(0.0, min(best, 1.0))


def _cand(item: dict, score: float) -> dict:
    """Cand."""
    return {"code": item["code"], "name": item.get("name", ""), "pack": item.get("package", ""), "score": round(score, 2),
            "bottles_per_case": item.get("bottles_per_case") or 0, "purchase_rate": item.get("purchase_rate") or 0}


def match_line(supplier_code: str, line, mapping: dict | None = None, top: int = 5) -> dict:
    """{item_code, confidence, status: auto|suggest|none, how, candidates[]} for one bill line (an reader.BillLine)."""
    mapping = _load() if mapping is None else mapping
    desc = line.description
    saved = mapping.get(f"{supplier_code}|{norm(desc)}") or mapping.get(f"|{norm(desc)}")
    if saved and saved in store.ITEMS and norm(desc):
        return {"item_code": saved, "confidence": 1.0, "status": "auto", "how": "remembered", "candidates": [_cand(store.ITEMS[saved], 1.0)]}
    d = (desc or "").strip()
    exact = store.ITEMS.get(d) or next((i for i in store.ITEMS.values() if d and d.lower() in [a.lower() for a in i.get("aliases") or []]), None)
    if exact:
        return {"item_code": exact["code"], "confidence": 1.0, "status": "auto", "how": "code", "candidates": [_cand(exact, 1.0)]}
    words = _words(desc)
    rate = line.rate_per_bottle
    scored = sorted(((_score(words, line.pack_ml, rate, i), i) for i in store.ITEMS.values() if i.get("active", True)), key=lambda t: -t[0])
    cands = [_cand(i, s) for s, i in scored[:top] if s >= SUGGEST_SCORE]
    if not cands:
        return {"item_code": "", "confidence": 0.0, "status": "none", "how": "", "candidates": []}
    gap = cands[0]["score"] - (cands[1]["score"] if len(cands) > 1 else 0)
    if cands[0]["score"] >= AUTO_SCORE and gap >= AUTO_GAP:
        return {"item_code": cands[0]["code"], "confidence": cands[0]["score"], "status": "auto", "how": "name", "candidates": cands}
    if cands[0]["score"] < PICK_SCORE:   # too weak to pre-select: the line counts as failed and the user chooses (the candidates stay in the list)
        return {"item_code": "", "confidence": cands[0]["score"], "status": "none", "how": "", "candidates": cands}
    return {"item_code": cands[0]["code"], "confidence": cands[0]["score"], "status": "suggest", "how": "name", "candidates": cands}


def duplicate_of(supplier_code: str, invoice_no: str) -> str:
    """Number of a purchase bill already saved for this supplier invoice number, or ''."""
    if not supplier_code or not invoice_no.strip():
        return ""
    want = invoice_no.strip().lower()
    for no, d in store.DOCS.get("purchase_bill", {}).items():
        if d.get("supplier") == supplier_code and str(d.get("supplier_inv_no", "")).strip().lower() == want and d.get("status") not in ("CANCELLED", "DELETED"):
            return no
    return ""

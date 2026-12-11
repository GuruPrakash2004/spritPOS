"""Plain helpers of the Analytical Dashboard: reading numbers and months from sheet cells, formatting figures the way the shop reads them,
and choosing the Unsplash drink photo of an item. No sheet or screen state here (see analytics_dashboard.py)."""
from __future__ import annotations

import math
import re
import zlib

from .analytics_dashboard_config import Condition, DashboardConfig
from .analytics_engine import text

MONTH = re.compile(r"^(\d{4})-(\d{2})")
MONTH_NAMES = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
MISSING = {"", "0", "-", "na", "n/a", "null", "none", "nil"}
TREND_MONTHS = 12
MAX_PARTS = 6
LOCKED = "••••"          # a secret cell before a PIN unlocks it
NEEDS_NAMES = ("table", "bands")             # kinds that show single records or single people's figures


# ------------------------------------------------------------ values

def num(v) -> float | None:
    """Num."""
    if isinstance(v, bool):
        return float(v)
    if isinstance(v, (int, float)):
        return float(v) if math.isfinite(v) else None
    s = text(v).strip().replace(",", "")
    try:
        return float(s) if s else None
    except ValueError:
        return None


def month_of(v) -> str:
    """Month of."""
    m = MONTH.match(text(v))
    return f"{m.group(1)}-{m.group(2)}" if m else ""


def month_label(m: str) -> str:
    """"2026-11" -> "Nov 26" (the form softpay's table sorting understands)."""
    return f"{MONTH_NAMES[int(m[5:7]) - 1]} {m[2:4]}" if MONTH.match(m) else m


def _group(n: str, style: str) -> str:
    """Group."""
    if style == "international" or len(n) <= 3:
        return f"{int(n):,}"
    head, tail = n[:-3], n[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts) + "," + tail


def fmt(value: float | None, kind: str, decimals: int, cfg: DashboardConfig) -> str:
    """Fmt."""
    if value is None:
        return "-"
    sign = "-" if value < 0 else ""
    v = round(abs(value), decimals)
    whole, _, frac = f"{v:.{decimals}f}".partition(".")
    body = _group(whole, cfg.number_style) + (f".{frac}" if frac else "")
    if kind == "money":
        return f"{sign}{cfg.currency}{body}"
    if kind == "percent":
        return f"{sign}{body}%"
    return sign + body


def singular(word: str) -> str:
    """"departments" -> "department", "categories" -> "category", "statuses" -> "status"."""
    if word.endswith("ies"):
        return word[:-3] + "y"
    if word.endswith(("ses", "xes", "ches", "shes")):
        return word[:-2]
    return word[:-1] if word.endswith("s") and not word.endswith("ss") else word


def cell_text(v) -> str:
    """Cell text."""
    t = text(v)
    return "Hidden" if t.startswith("enc1:") else t


# ------------------------------------------------------------ query

def drink_category(text: str) -> str:
    """Which drink photo an item gets, from its group and name (the same buckets as the app's own product photos)."""
    t = text.lower()
    for slug, pattern in (("soft", r"soft drink|soda|cola|thums|pepsi|sprite|water|juice|energy"), ("beer", r"beer|lager|ale|stout"),
                          ("wine", r"wine|champagne|sparkling|perignon"), ("scotch", r"scotch|single malt|blended malt|johnnie|chivas|ballantine|teacher|100 pipers"),
                          ("whisky", r"whisk"), ("rum", r"rum|old monk"), ("vodka", r"vodka"), ("gin", r"gin"), ("brandy", r"brandy|cognac")):
        if re.search(pattern, t):
            return slug
    return "liquor"


FORECAST_MONTHS = 6   # a line chart's forecast learns from this many of the latest months

# The photos of the Top 3 cards: frontend/public/products/analytics/<name>.jpg (Unsplash, credited there), a few per drink category.
PHOTOS = {
    "scotch": ["scotch_rocks_table", "whisky_rocks_marble"], "whisky": ["whisky_rocks_marble", "whisky_bar_bokeh", "scotch_rocks_table"],
    "rum": ["rum_rocks_amber", "rum_dark_ice", "rum_crystal_glass"], "vodka": ["vodka_shots_bar", "vodka_shot_glasses", "vodka_bar_glass"],
    "gin": ["gin_tonic_lemon", "gin_tonic_lime", "gin_copa_lime"], "brandy": ["brandy_snifters"],
    "wine": ["wine_pour_bottle", "wine_red_glass", "wine_bottle_studio"], "beer": ["beer_bottle_neck", "beer_amber_bottle"],
    "soft": ["soda_glass_ice", "soda_straw_glass"], "liquor": ["whisky_bar_bokeh", "rum_crystal_glass", "brandy_snifters"],
}


def drink_photo(text: str, seed: str = "", avoid: set[str] | None = None) -> str:
    """The photo (file name without .jpg) for an item: its drink category's photos, one picked by the item's name so it stays the same on every
    refresh. Photos in `avoid` (already on another card) are skipped while the category has another one."""
    pool = PHOTOS[drink_category(text)]
    free = [n for n in pool if n not in (avoid or set())] or pool
    return free[zlib.crc32((seed or text).encode("utf-8")) % len(free)]


def mask(value: str) -> str:
    """Shows only the last 4 characters: 9840012345 -> ••••2345."""
    v = value.strip()
    return LOCKED + v[-4:] if len(v) > 6 else (LOCKED if v else "")


def _condition(i: int, c: Condition):
    """Condition."""
    op, want = c.op, c.value
    if op == "empty":
        return lambda r: cell_text(r[i]).strip() == ""
    if op == "not empty":
        return lambda r: cell_text(r[i]).strip() != ""
    if op in ("in", "not in"):
        values = {str(v) for v in (want if isinstance(want, list) else [want])}
        return (lambda r: cell_text(r[i]).strip() in values) if op == "in" else (lambda r: cell_text(r[i]).strip() not in values)
    w_num = num(want)
    if op in (">", ">=", "<", "<="):
        cmp = {">": lambda a: a > w_num, ">=": lambda a: a >= w_num, "<": lambda a: a < w_num, "<=": lambda a: a <= w_num}[op]
        return lambda r: (v := num(r[i])) is not None and w_num is not None and cmp(v)
    def equal(r):
        """Equal."""
        v = num(r[i])
        return (v == w_num) if (v is not None and w_num is not None) else cell_text(r[i]).strip() == str(want)
    return equal if op == "=" else (lambda r: not equal(r))

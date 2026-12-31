"""Purchase Bill cess, the desktop's way: CESSAMT = PBAmt × CESSPER / 100, COMPCESS = PBQty × CESSRATE."""

from app import store
from app.billing import cess
from app.routers.transactions import _price_lines
from app.schemas_docs import Line


def test_cess_follows_the_item():
    """The item's Cess % and comp. cess per bottle price the line; the header keeps the two sums apart."""
    code = next(iter(store.ITEMS))
    store.ITEMS[code]["extras"] = {"CESSPER": 5, "COMPCESS": 27.47}
    out, _ = _price_lines([Line(item_code=code, bottles=50, rate=54.54)], "purchase_rate", with_gst=True, kind="purchase_bill")
    assert (out[0]["cess"], out[0]["comp_cess"]) == (136.35, 1373.5)
    total = cess.total(out, 0)
    assert total == 1509.85
    assert cess.header_values({"lines": out, "totals": {"cess": total}}) == {"TOTCESS": 136.35, "TOTCOMPCESS": 1373.5}
    row = cess.line_values(out[0])
    assert (row["CESSRATE"], row["COMPCESS"], row["NETAMT"]) == (27.47, 1373.5, round(out[0]["amount"] + row["TOTGSTAMT"], 2))


def test_no_cess_keeps_the_figure_sent():
    """An item without cess adds nothing to its line, and a cess sent with the bill stands."""
    code = next(iter(store.ITEMS))
    store.ITEMS[code]["extras"] = {}
    out, _ = _price_lines([Line(item_code=code, bottles=1, rate=10)], "purchase_rate", with_gst=True, kind="purchase_bill")
    assert "cess" not in out[0] and cess.total(out, 12.5) == 12.5

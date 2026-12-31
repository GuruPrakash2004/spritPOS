"""A GST % typed on a Purchase Bill line prices that line; without one, Item Master's stands."""

from app import store
from app.routers.transactions import _price_lines
from app.schemas_docs import Line


def test_typed_percent_wins():
    """CGST / SGST follow the typed %, and only Purchase Bill takes one."""
    code = next(iter(store.ITEMS))
    store.ITEMS[code].update(cgst_per=9, sgst_per=9)
    line = Line(item_code=code, bottles=10, rate=100, cgst_per=2.5, sgst_per=0)
    out, tot = _price_lines([line], "purchase_rate", with_gst=True, kind="purchase_bill")
    assert (out[0]["cgst"], out[0]["sgst"], out[0]["cgst_per"], tot["net"]) == (25.0, 0.0, 2.5, 1025.0)
    other, _ = _price_lines([line], "purchase_rate", with_gst=True)
    assert (other[0]["cgst"], "cgst_per" in other[0]) == (90.0, False)

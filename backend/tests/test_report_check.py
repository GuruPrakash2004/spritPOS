"""Fixes from the 29 Dec 2026 report check of the web against vLQMS.exe: Profit Margin grid, Customised Reports filters, loaded litres."""
from app.reports import custom_engine, profit_margin

ITEMS = {"A": {"name": "Alpha", "group": "w", "purchase_rate": 10.0}, "B": {"name": "Beta", "group": "b", "purchase_rate": 0.0}}


def test_profit_margin_has_the_desktop_columns_and_a_total_per_group():
    """Sales Rate = value / quantity, Profit % on purchase value (blank without a cost), and a total row after each group."""
    bills = [{"lines": [{"item_code": "A", "qty": 4.0, "amount": 50.0}, {"item_code": "B", "qty": 1.0, "amount": 7.0}]}]
    out = profit_margin.rows(bills, ITEMS.__getitem__, {"w": "WHISKY", "b": "BRANDY"}.get)
    assert [r["group_name"] for r in out] == ["BRANDY", "Total- BRANDY", "WHISKY", "Total- WHISKY"]
    assert out[2]["sales_rate"] == 12.5 and out[2]["profit_pct"] == 25.0 and out[0]["profit_pct"] == ""
    assert out[3]["subtotal"] and (out[3]["purchase_value"], out[3]["sales_value"], out[3]["profit"]) == (40.0, 50.0, 10.0)


def test_a_database_report_offers_only_the_filters_its_columns_can_take():
    """Ledger Name and the date choices are never offered; Supplier Name / Item Group only when the column is shown."""
    columns = [{"field": "SINVDATE", "hidden": False}, {"field": "SuppName", "hidden": False}, {"field": "ItemGroupName", "hidden": True}]
    assert custom_engine.web_choices({"columns": columns}) == ["Supplier Name"]
    assert custom_engine.web_choices({"columns": columns[:1]}) == []

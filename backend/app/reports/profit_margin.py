"""The desktop's Profit Margin grid (frmRptProMrg.Fillitems): one row per item sold in the period, by item group, with a total row after each group."""


def rows(invoices, item_of, group_name_of) -> list[dict]:
    """Build the grid from saved bills. `item_of(code)` gives the item, `group_name_of(group)` the name the group is listed under.
    Sales Rate = sales value / quantity and Profit % = profit / purchase value, as the exe; items with no quantity are left out."""
    agg: dict[str, list[float]] = {}
    for inv in invoices:
        for line in inv["lines"]:
            total = agg.setdefault(line["item_code"], [0.0, 0.0])
            total[0] += line["qty"]
            total[1] += line["amount"]
    items = []
    for code, (qty, sales) in agg.items():
        if qty <= 0:
            continue
        item = item_of(code)
        purchase = qty * item["purchase_rate"]
        items.append({"item_code": code, "item_name": item["name"], "group": item.get("group", ""), "group_name": group_name_of(item.get("group", "")),
                      "sales_qty": qty, "purchase_rate": item["purchase_rate"], "purchase_value": round(purchase, 2),
                      "sales_rate": round(sales / qty, 2), "sales_value": round(sales, 2), "profit": round(sales - purchase, 2),
                      "profit_pct": round((sales - purchase) / purchase * 100, 2) if purchase > 0 else ""})
    items.sort(key=lambda r: (r["group_name"], r["item_name"]))
    out: list[dict] = []
    for index, row in enumerate(items):
        out.append(row)
        if index + 1 == len(items) or items[index + 1]["group_name"] != row["group_name"]:
            members = [r for r in items if r["group_name"] == row["group_name"]]
            out.append({"item_code": "", "item_name": "", "group": "", "group_name": f"Total- {row['group_name']}", "subtotal": True,
                        **{key: round(sum(r[key] for r in members), 2) for key in ("purchase_value", "sales_value", "profit")}})
    return out

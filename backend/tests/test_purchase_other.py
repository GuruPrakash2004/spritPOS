"""The Purchase Bill's Other Amount (the desktop's OTHAMT): added to the total, kept on the bill, may be negative."""
from datetime import date

from app import store


async def test_other_amount_is_added_to_the_total(client):
    """A positive and a negative Other Amount both move the net amount and are kept with the bill."""
    body = {"date": date.today().isoformat(), "supplier": next(iter(store.SUPPLIERS)), "lines": [{"item_code": "RC-750", "bottles": 2, "rate": 100}]}
    plain = (await client.post("/transactions/purchase-bill", json=body)).json()["totals"]["net"]
    for other in (25.5, -0.5):
        res = await client.post("/transactions/purchase-bill", json=body | {"other": other})
        assert res.status_code == 201, res.text
        totals = res.json()["totals"]
        assert totals["other"] == other
        assert totals["net"] == round(plain + other, 2)

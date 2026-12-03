"""Master CRUD (the shared masters.crud() factory), shown with the UOM Master."""
async def test_uom_create_read_update_delete(client):
    """Test uom create read update delete."""
    created = await client.post("/masters/uoms", json={"code": "CS", "name": "Case"})
    assert created.status_code == 201

    got = await client.get("/masters/uoms/CS")
    assert got.status_code == 200
    assert got.json()["name"] == "Case"

    updated = await client.put("/masters/uoms/CS", json={"code": "CS", "name": "Carton"})
    assert updated.status_code == 200
    assert updated.json()["name"] == "Carton"

    deleted = await client.delete("/masters/uoms/CS")
    assert deleted.status_code == 204
    assert (await client.get("/masters/uoms/CS")).status_code == 404


async def test_store_is_reset_between_tests(client):
    # The UOM created in the test above must not exist here (see reset_store in conftest.py).
    """Test store is reset between tests."""
    assert (await client.get("/masters/uoms/CS")).status_code == 404


async def test_cashier_cannot_delete_an_item(cashier_client):
    """Test cashier cannot delete an item."""
    res = await cashier_client.delete("/masters/items/VIN-750")

    assert res.status_code == 403
    assert (await cashier_client.get("/masters/items/VIN-750")).status_code == 200


NEW_ITEM = {"code": "TEST-1", "name": "TEST RUM 750", "group": "RUM", "brand": "Old Monk", "package": "750ml",
            "bottles_per_case": 12, "mrp": 500, "purchase_rate": 400, "qoh": 10}


async def test_admin_can_delete_an_unused_item(client):
    """Test admin can delete an unused item."""
    assert (await client.post("/masters/items", json=NEW_ITEM)).status_code == 201

    assert (await client.delete("/masters/items/TEST-1")).status_code == 204


async def test_item_on_bills_cannot_be_deleted(client):
    """Test item on bills cannot be deleted."""
    res = await client.delete("/masters/items/VIN-750")

    assert res.status_code == 409
    assert "inactive" in res.json()["detail"]


async def test_admin_can_update_company(client):
    """Test admin can update company."""
    company = (await client.get("/masters/company")).json()

    res = await client.put("/masters/company", json=company | {"email": "shop@example.com"})

    assert res.status_code == 200
    assert res.json()["email"] == "shop@example.com"


async def test_cashier_cannot_update_company(cashier_client):
    """Test cashier cannot update company."""
    company = (await cashier_client.get("/masters/company")).json()

    assert (await cashier_client.put("/masters/company", json=company)).status_code == 403


async def test_supplier_keeps_address_and_contact_fields(client):
    """Test supplier keeps address and contact fields."""
    supplier = {"code": "ABC", "name": "ABC TRADERS", "alias": "ABC", "address": "12 MG Road",
                "city": "Bengaluru", "pin": "560001", "state": "Karnataka", "phone": "9900000000",
                "gstin": "29ABCDE1234F1Z5"}
    assert (await client.post("/masters/suppliers", json=supplier)).status_code == 201

    await client.put("/masters/suppliers/ABC", json=supplier | {"phone": "9811111111"})
    saved = (await client.get("/masters/suppliers/ABC")).json()

    assert saved["address"] == "12 MG Road"
    assert saved["phone"] == "9811111111"
    assert saved["currency"] == "Rupees"


async def test_seed_suppliers_get_defaults_for_new_fields(client):
    """Test seed suppliers get defaults for new fields."""
    rnd = (await client.get("/masters/suppliers/RND")).json()

    assert rnd["name"] == "R&D DISTRIBUTORS"
    assert rnd["address"] == ""
    assert rnd["country"] == "INDIA"


async def test_supplier_list_survives_odd_db_rows(client):
    # Rows loaded from MstSUPP can have an empty or very long name; the list must still load.
    """Test supplier list survives odd db rows."""
    from app import store
    store.SUPPLIERS["X1"] = {"code": "X1", "name": "", "gstin": "", "city": "", "active": True}
    store.SUPPLIERS["X2"] = {"code": "X2", "name": "N" * 300, "gstin": "", "city": "", "active": True}

    res = await client.get("/masters/suppliers")

    assert res.status_code == 200
    assert {"X1", "X2"} <= {s["code"] for s in res.json()}


async def test_package_with_zero_litres_from_the_desktop_still_lists(client):
    # Desktop MstPKG rows can hold LTRPERBOT 0; listing must not fail, but saving one with 0 is refused.
    """Test package with zero litres from the desktop still lists."""
    from app import store
    store.PACKAGES["NA"] = {"code": "NA", "litres_per_bottle": 0.0}
    res = await client.get("/masters/packages")
    assert res.status_code == 200 and any(p["code"] == "NA" for p in res.json())
    res = await client.post("/masters/packages", json={"code": "ZERO", "litres_per_bottle": 0})
    assert res.status_code == 422


async def test_item_reorder_level_and_quantity_may_have_decimals(client):
    """A shop's desktop database can hold ROL / ROQ with decimals (ROQ 83.4): listing the items must not fail with a 500."""
    from app import store
    code = next(iter(store.ITEMS))
    store.ITEMS[code]["roq"], store.ITEMS[code]["rol"] = 83.4, 12.5
    res = await client.get("/masters/items")
    assert res.status_code == 200
    row = next(r for r in res.json() if r["code"] == code)
    assert row["roq"] == 83.4 and row["rol"] == 12.5


async def test_party_item_rates_need_the_database(client):
    """Test party item rates need the database."""
    res = await client.get("/masters/customers/CASH/item-rates")
    assert res.status_code in (404, 503)


async def test_price_set_changes_rates_and_refuses_bad_ones(client):
    """Test price set changes rates and refuses bad ones."""
    code = (await client.get("/masters/items")).json()[0]["code"]
    cols = (await client.get("/masters/items/rate-columns")).json()
    assert {"mrp", "purchase_rate"} <= {c["key"] for c in cols}
    row = lambda **v: {"rows": [{"item_code": code, "values": v}]}
    assert (await client.post("/masters/items/price-set", json=row(mrp=0))).status_code == 422
    assert (await client.post("/masters/items/price-set", json=row(rol=-1))).status_code == 422
    assert (await client.post("/masters/items/price-set", json=row(nothing=5))).status_code == 422
    ok = await client.post("/masters/items/price-set", json=row(mrp=777.5))
    assert ok.status_code == 200 and ok.json()["changed"] == 1
    assert (await client.get(f"/masters/items/{code}")).json()["mrp"] == 777.5
    assert (await client.post("/masters/items/price-set", json={"rows": [{"item_code": "NOPE", "values": {"mrp": 5}}]})).status_code == 404


async def test_master_code_can_be_changed(client):
    """Test master code can be changed."""
    body = {"code": "ZZRENAME", "name": "Rename me"}
    res = await client.post("/masters/supplier-groups", json=body)
    assert res.status_code == 201, res.text
    res = await client.put("/masters/supplier-groups/ZZRENAME", json={**body, "code": "ZZRENAMED"})
    assert res.status_code == 200, res.text
    assert (await client.get("/masters/supplier-groups/ZZRENAMED")).status_code == 200
    assert (await client.get("/masters/supplier-groups/ZZRENAME")).status_code == 404
    assert (await client.delete("/masters/supplier-groups/ZZRENAMED")).status_code == 204

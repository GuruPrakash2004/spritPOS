"""User manuals: the PDFs in backend/user_manuals/ are listed and served to signed-in users only, by id (never by a path)."""


async def test_lists_and_serves_a_manual(client, tmp_path, monkeypatch):
    """Test lists and serves a manual."""
    from app.routers import user_manual
    monkeypatch.setattr(user_manual, "MANUAL_DIR", tmp_path)
    (tmp_path / "Analytics User Guide.pdf").write_bytes(b"%PDF-1.4 " + b"x" * 2000)
    r = await client.get("/user-manual")
    assert r.status_code == 200
    guide = next(m for m in r.json() if m["id"] == "analytics-user-guide")
    assert guide["file_name"] == "Analytics User Guide.pdf" and guide["size"] > 1000
    f = await client.get("/user-manual/analytics-user-guide/file")
    assert f.status_code == 200 and f.headers["content-type"] == "application/pdf" and f.content.startswith(b"%PDF")
    assert "attachment" in (await client.get("/user-manual/analytics-user-guide/file", params={"download": "true"})).headers["content-disposition"]


async def test_unknown_or_path_ids_are_refused(client):
    """Test unknown or path ids are refused."""
    assert (await client.get("/user-manual/nope/file")).status_code == 404
    assert (await client.get("/user-manual/..%2Fapp%2Fmain/file")).status_code == 404


async def test_needs_login(anon_client):
    """Test needs login."""
    assert (await anon_client.get("/user-manual")).status_code == 401


async def test_admin_can_add_and_replace_a_manual_and_others_cannot(client, cashier_client, tmp_path, monkeypatch):
    """Test admin can add and replace a manual and others cannot."""
    import base64
    from app.routers import user_manual
    monkeypatch.setattr(user_manual, "MANUAL_DIR", tmp_path)
    pdf = base64.b64encode(b"%PDF-1.4 test").decode()
    r = await client.post("/user-manual", json={"file_name": "My Guide.pdf", "data": pdf})
    assert r.status_code == 200 and r.json()["id"] == "my-guide" and r.json()["replaced"] is False
    r = await client.post("/user-manual", json={"file_name": "My Guide.pdf", "data": base64.b64encode(b"%PDF-1.4 newer").decode()})
    assert r.json()["replaced"] is True and (tmp_path / "My Guide.pdf").read_bytes() == b"%PDF-1.4 newer"
    assert [m["id"] for m in (await client.get("/user-manual")).json()] == ["my-guide"]
    assert (await cashier_client.post("/user-manual", json={"file_name": "x.pdf", "data": pdf})).status_code == 403


async def test_only_real_pdfs_are_accepted(client, tmp_path, monkeypatch):
    """Test only real pdfs are accepted."""
    import base64
    from app.routers import user_manual
    monkeypatch.setattr(user_manual, "MANUAL_DIR", tmp_path)
    bad = base64.b64encode(b"MZ not a pdf").decode()
    assert (await client.post("/user-manual", json={"file_name": "a.pdf", "data": bad})).status_code == 422
    assert (await client.post("/user-manual", json={"file_name": "a.exe", "data": base64.b64encode(b"%PDF").decode()})).status_code == 422
    assert (await client.post("/user-manual", json={"file_name": "a.pdf", "data": "###"})).status_code == 422
    assert list(tmp_path.iterdir()) == []


async def test_admin_can_delete_a_manual_and_others_cannot(client, cashier_client, tmp_path, monkeypatch):
    """Test admin can delete a manual and others cannot."""
    from app.routers import user_manual
    monkeypatch.setattr(user_manual, "MANUAL_DIR", tmp_path)
    (tmp_path / "Old Guide.pdf").write_bytes(b"%PDF-1.4 x")
    (tmp_path / "Other.pdf").write_bytes(b"%PDF-1.4 y")
    assert (await cashier_client.delete("/user-manual/old-guide")).status_code == 403
    assert (await client.delete("/user-manual/nope")).status_code == 404
    assert (await client.delete("/user-manual/..%2Fother")).status_code == 404
    r = await client.delete("/user-manual/old-guide")
    assert r.status_code == 200 and r.json() == {"deleted": "Old Guide"}
    assert sorted(p.name for p in tmp_path.iterdir()) == ["Other.pdf"]

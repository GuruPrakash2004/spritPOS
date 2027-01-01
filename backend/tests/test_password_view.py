"""Admin Master → Show password: Administrator only, confirmed with the admin password, readable passwords only."""
from app import legacy_crypto, store

from conftest import enc


def _body(user: str, admin_password: str = "admin") -> dict:
    """A reveal request as the browser sends it."""
    return {"user": user, "admin_password": enc(admin_password, "admin")}


async def test_admin_sees_desktop_password(client):
    """A password the desktop's cipher holds is returned."""
    store.USERS["RAVI"].update(password_hash=None, legacy_password=legacy_crypto.encrypt("Counter#12"))
    r = await client.post("/admin/reveal-password", json=_body("ravi"))
    assert r.status_code == 200, r.text
    assert r.json() == {"user": "RAVI", "password": "Counter#12"}


async def test_wrong_admin_password_is_refused(client):
    """Being signed in as Administrator is not enough."""
    store.USERS["RAVI"]["legacy_password"] = legacy_crypto.encrypt("Counter#12")
    r = await client.post("/admin/reveal-password", json=_body("RAVI", "wrong"))
    assert r.status_code == 403
    assert "Counter#12" not in r.text


async def test_other_roles_are_refused(manager_client):
    """Only an Administrator may look."""
    r = await manager_client.post("/admin/reveal-password", json=_body("RAVI", "guru"))
    assert r.status_code == 403


async def test_hash_only_password_cannot_be_read(client):
    """With only a hash there is nothing to show."""
    store.USERS["RAVI"].pop("legacy_password", None)
    r = await client.post("/admin/reveal-password", json=_body("RAVI"))
    assert r.status_code == 422


async def test_old_desktop_password_beside_a_web_hash_is_not_shown(client):
    """A password changed in the web app must not be answered with the desktop's earlier one."""
    store.USERS["RAVI"].update(password_hash="a-web-hash", legacy_password=legacy_crypto.encrypt("Old#12345"))
    r = await client.post("/admin/reveal-password", json=_body("RAVI"))
    assert r.status_code == 422
    assert "Old#12345" not in r.text

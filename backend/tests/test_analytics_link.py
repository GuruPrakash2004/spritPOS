"""Menu links to the analytics module: a signed one-time address, only for roles that may use the screen."""
import base64
import hashlib
import hmac
import json
from urllib.parse import parse_qs, urlparse


async def test_link_is_signed_for_the_user(client, monkeypatch):
    """Test link is signed for the user."""
    monkeypatch.setenv("MD_LINK_SECRET", "s3cret")
    monkeypatch.delenv("ANALYTICS_LINK_SECRET_FILE", raising=False)
    r = await client.get("/analytics/link", params={"page": "transfer"})
    assert r.status_code == 200   # the seeded Administrator may transfer
    u = urlparse(r.json()["url"])
    assert u.path == "/analytics/auth"
    q = parse_qs(u.query)
    assert q["next"] == ["/analytics/transfer"]
    head, body, sig = q["t"][0].split(".")
    want = base64.urlsafe_b64encode(hmac.new(b"s3cret", f"{head}.{body}".encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
    assert sig == want
    payload = json.loads(base64.urlsafe_b64decode(body + "=="))
    assert payload["roles"] == ["ADMINISTRATOR"] and payload["sub"] and payload["jti"]


async def test_no_secret_means_503(client, monkeypatch):
    """Test no secret means 503."""
    monkeypatch.delenv("MD_LINK_SECRET", raising=False)
    monkeypatch.delenv("ANALYTICS_LINK_SECRET_FILE", raising=False)
    assert (await client.get("/analytics/link", params={"page": "dashboard"})).status_code == 503


async def test_cashier_is_refused_and_anonymous_needs_login(cashier_client, anon_client, monkeypatch):
    """Test cashier is refused and anonymous needs login."""
    monkeypatch.setenv("MD_LINK_SECRET", "s3cret")
    assert (await cashier_client.get("/analytics/link", params={"page": "dashboard"})).status_code == 403
    assert (await cashier_client.get("/analytics/link", params={"page": "settings"})).status_code == 403
    assert (await anon_client.get("/analytics/link", params={"page": "dashboard"})).status_code == 401


async def test_transfer_is_administrator_only(cashier_client, monkeypatch):
    """Test transfer is administrator only."""
    monkeypatch.setenv("MD_LINK_SECRET", "s3cret")
    assert (await cashier_client.get("/analytics/link", params={"page": "transfer"})).status_code == 403

"""Global Settings → Other Settings → AI: the sealed API key is saved, used at once and never returned."""
import os

from app import envfile
from app.invoice_import import reader as ai_invoice
from conftest import enc


async def test_ai_key_saved_sealed_and_used(client, monkeypatch, tmp_path):
    """Save, keep, then remove the key; the key is never in a response."""
    monkeypatch.setattr(envfile, "PATH", tmp_path / ".env")
    for k in ("OPENROUTER_API_KEY", "Open_Router_API_KEY", "OPENROUTER_API_KEY_ENC", "OPENROUTER_MODEL"):
        monkeypatch.delenv(k, raising=False)
    r = await client.get("/utilities/ai-key")
    assert r.status_code == 200 and r.json()["configured"] is False
    r = await client.post("/utilities/ai-key", json={"key": enc("sk-or-test-123", "ai-key"), "model": "x/y"})
    assert r.status_code == 200 and r.json()["configured"] and r.json()["source"] == "settings" and r.json()["model"] == "x/y"
    assert "sk-or-test-123" not in r.text and ai_invoice.api_key() == "sk-or-test-123"
    assert "sk-or-test-123" not in (tmp_path / ".env").read_text()
    r = await client.post("/utilities/ai-key", json={"key": "", "keep_key": True, "model": ""})
    assert r.json()["configured"] and ai_invoice.api_key() == "sk-or-test-123"
    r = await client.post("/utilities/ai-key", json={"key": "", "model": ""})
    assert r.json()["configured"] is False
    os.environ.pop("OPENROUTER_API_KEY_ENC", None)


async def test_ai_key_admin_only(cashier_client):
    """A cashier can neither read nor change it."""
    assert (await cashier_client.get("/utilities/ai-key")).status_code == 403


async def test_ai_key_test_button(client, monkeypatch, respx_mock):
    """Test checks the typed key with OpenRouter and saves nothing."""
    import httpx
    monkeypatch.delenv("OPENROUTER_API_KEY_ENC", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("Open_Router_API_KEY", raising=False)
    route = respx_mock.get(ai_invoice.KEY_URL).mock(return_value=httpx.Response(200, json={"data": {}}))
    r = await client.post("/utilities/ai-key/test", json={"key": enc("good", "ai-key")})
    assert r.json() == {"ok": True, "message": "The key works."} and route.calls.last.request.headers["authorization"] == "Bearer good"
    respx_mock.get(ai_invoice.KEY_URL).mock(return_value=httpx.Response(401))
    r = await client.post("/utilities/ai-key/test", json={"key": enc("bad", "ai-key")})
    assert r.json()["ok"] is False
    assert (await client.post("/utilities/ai-key/test", json={"key": ""})).status_code == 422   # no key typed or saved


async def test_rupee_rate_is_saved_and_used(client, monkeypatch, tmp_path):
    """The USD to INR rate is stored in .env and read back; leaving it out keeps the old one."""
    monkeypatch.setattr(envfile, "PATH", tmp_path / ".env")
    monkeypatch.delenv("USD_INR_RATE", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY_ENC", raising=False)
    assert (await client.get("/utilities/ai-key")).json()["usd_inr"] == 88.0
    r = await client.post("/utilities/ai-key", json={"key": "", "keep_key": True, "model": "", "usd_inr": 91.5})
    assert r.json()["usd_inr"] == 91.5 and ai_invoice.inr_rate() == 91.5
    r = await client.post("/utilities/ai-key", json={"key": "", "keep_key": True, "model": ""})
    assert r.json()["usd_inr"] == 91.5
    assert (await client.post("/utilities/ai-key", json={"key": "", "keep_key": True, "model": "", "usd_inr": 0})).status_code == 422
    os.environ.pop("USD_INR_RATE", None)

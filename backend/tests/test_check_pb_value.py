"""Global Settings CheckPBValue (legacy frmTrnPBM validFlds 2184-2191): the Purchase Bill save needs the bill total to
equal the invoice value only when it is Y. The default is N, as in this shop's desktop."""
from app import gsettings, store


def test_default_is_no_and_the_screen_gets_it(monkeypatch):
    """Test default is no and the screen gets it."""
    monkeypatch.setitem(store.GSETTINGS["CheckPBValue"], "value", "N")
    assert gsettings.value("CheckPBValue") == "N"
    assert gsettings.values()["CheckPBValue"] == "N"


async def test_settings_values_endpoint_sends_the_setting(client, monkeypatch):
    """Test settings values endpoint sends the setting."""
    res = await client.get("/settings/values")
    assert res.status_code == 200
    assert res.json()["CheckPBValue"] == "N"
    monkeypatch.setitem(store.GSETTINGS["CheckPBValue"], "value", "Y")
    res = await client.get("/settings/values")
    assert res.json()["CheckPBValue"] == "Y"

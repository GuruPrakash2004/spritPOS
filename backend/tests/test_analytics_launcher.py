"""The backend starts the Analytical Dashboard service with itself (app/analytics_launcher.py); nothing real is started here."""
import httpx

from app import analytics_launcher as al


def make_module(tmp_path, port=8767):
    """Make module."""
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "settings.toml").write_text(f'[server]\nhost = "127.0.0.1"\nport = {port}\n', encoding="utf-8")
    py = tmp_path / "python.exe"
    py.write_text("")
    return py


def test_reads_the_port_from_the_modules_settings(tmp_path, monkeypatch):
    """Test reads the port from the modules settings."""
    monkeypatch.setenv("ANALYTICS_DIR", str(tmp_path))
    make_module(tmp_path, 9001)
    assert al.port() == 9001


def test_not_started_when_not_set_up_or_switched_off(tmp_path, monkeypatch):
    """Test not started when not set up or switched off."""
    monkeypatch.setenv("ANALYTICS_DIR", str(tmp_path))
    monkeypatch.setenv("ANALYTICS_PYTHON", str(tmp_path / "missing.exe"))
    assert al.should_start() is False                       # no python, no settings
    py = make_module(tmp_path)
    monkeypatch.setenv("ANALYTICS_PYTHON", str(py))
    assert al.should_start() is True
    monkeypatch.setenv("ANALYTICS_AUTOSTART", "0")
    assert al.should_start() is False


def test_starts_a_supervisor_unless_the_module_already_answers(tmp_path, monkeypatch, block_network):
    """Test starts a supervisor unless the module already answers."""
    monkeypatch.setenv("ANALYTICS_DIR", str(tmp_path))
    monkeypatch.setenv("ANALYTICS_PYTHON", str(make_module(tmp_path)))
    started = []
    monkeypatch.setattr(al.threading.Thread, "start", lambda self: started.append(self.name))
    block_network.get("http://127.0.0.1:8767/analytics/health").mock(return_value=httpx.Response(200, json={"ok": True}))
    assert al.start() is False and not started               # already running: left alone
    block_network.reset()
    block_network.get("http://127.0.0.1:8767/analytics/health").mock(side_effect=httpx.ConnectError("refused"))
    assert al.start() is True and started == ["analytics-service"]

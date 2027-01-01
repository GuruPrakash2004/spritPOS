"""Shared pytest fixtures for the backend API tests.

- The app itself has no sample data; the tests run on tests/seed.py, installed once below. The DB settings
  are blanked before the app is imported, and httpx's ASGITransport does not run the startup event, so tests
  never touch SQL Server.
- The in-memory store is put back after every test, so a test that sells stock or adds a master
  doesn't leak into the next one. (Document number counters are not reset: assert on the pattern
  of a doc number, never on its exact value.)
- `client` calls the FastAPI app in-process through httpx, with no server running, logged in as the
  seeded Administrator. `cashier_client` is logged in as a Cashier and `anon_client` not at all.
- respx is switched on for every test: any real outgoing HTTP call made with httpx fails unless the
  test mocks that route (see test_respx_example.py).
"""
import copy
import os

# Must run before `app` is imported: db.py reads these at import time and its .env loader only fills
# variables that are not already set.
os.environ["DB_HOST"] = ""
os.environ["DB_USER"] = ""
os.environ["DB_PASSWORD"] = ""
os.environ["DB_NAME"] = ""
os.environ["DB_PASSWORD_ENC"] = ""
# Real password hashing, but with few rounds so the ~100 logins in the suite stay fast.
os.environ["PASSWORD_HASH_ITERATIONS"] = "1000"
# The encryption keys are made in memory, not in backend/data/.
os.environ["VLQMS_KEYS_IN_MEMORY"] = "1"
os.environ["RPT_BUILTIN_PRINT"] = "1"   # tests print through the built-in layouts (no Crystal here)
os.environ["DIRECT_PRINTER"] = ""   # the shop's own .env printer must not change which printer the tests expect

import httpx  # noqa: E402
import pytest  # noqa: E402
import respx  # noqa: E402

from app import secure_fields, sqlstore, store  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import auth  # noqa: E402

import seed  # noqa: E402  (tests/seed.py; pytest puts tests/ on sys.path)

seed.install()


def _store_tables() -> dict:
    """The store's module-level tables (ITEMS, DOCS, MOVEMENTS, …) and plain values (DB_BASE_MOVEMENTS)."""
    return {
        name: value for name, value in vars(store).items()
        if name.isupper() and isinstance(value, (dict, list, int, float, str))
    }


@pytest.fixture(autouse=True)
def reset_store():
    """Snapshot the store before each test and restore it afterwards.

    Restored in place (clear + refill) because the routers keep references to these dicts,
    e.g. masters.crud("items", store.ITEMS, ...).
    """
    snapshot = copy.deepcopy(_store_tables())
    auth.reset_login_failures()
    sqlstore.reset_memory()   # the audit logs (in memory without a database)
    yield
    sqlstore.reset_memory()
    for name, saved in snapshot.items():
        current = getattr(store, name)
        if isinstance(current, dict):
            current.clear()
            current.update(saved)
        elif isinstance(current, list):
            current[:] = saved
        else:
            setattr(store, name, saved)


@pytest.fixture(autouse=True)
def keep_env_file_safe(tmp_path, monkeypatch):
    """No test may write the real backend/.env (the Database, report-folder and SMTP settings endpoints do): they write a
    throw-away file instead, and the process environment is put back afterwards."""
    from app import envfile
    monkeypatch.setattr(envfile, "PATH", tmp_path / ".env")
    monkeypatch.setenv("SECURITY_DIR", str(tmp_path))   # nor the roles / login settings files in backend/data
    from app import kept
    monkeypatch.setattr(kept, "_in_db", False)
    kept._cache.clear()
    before = dict(os.environ)
    yield
    os.environ.clear()
    os.environ.update(before)


@pytest.fixture(autouse=True)
def block_network():
    """Fail any real outgoing httpx request that a test hasn't mocked. Calls to the app itself go
    through ASGITransport, which respx does not intercept."""
    with respx.mock(assert_all_called=False) as router:
        yield router


def enc(secret: str, purpose: str = "login") -> str:
    """A password as the browser sends it: RSA-OAEP encrypted for one field (app/secure_fields.py):
    "login", "user" (Admin Master), "current" / "new" (change password)."""
    return secure_fields.encrypt_for_server(secret, purpose)


def _app_client() -> httpx.AsyncClient:
    """httpx client wired straight to the FastAPI app (no login)."""
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


async def _log_in(c: httpx.AsyncClient, user: str, password: str) -> httpx.AsyncClient:
    """Log `c` in: later requests send the user's Bearer token."""
    res = await c.post("/auth/login", json={"user": user, "password": enc(password)})
    assert res.status_code == 200, res.text
    c.headers["Authorization"] = f"Bearer {res.json()['access_token']}"
    return c


@pytest.fixture
async def anon_client():
    """Not logged in."""
    async with _app_client() as c:
        yield c


@pytest.fixture
async def client():
    """Logged in as the seeded Administrator (ADMIN/admin)."""
    async with _app_client() as c:
        yield await _log_in(c, "ADMIN", "admin")


@pytest.fixture
async def manager_client():
    """Logged in as the seeded Manager (GURU/guru)."""
    async with _app_client() as c:
        yield await _log_in(c, "GURU", "guru")


@pytest.fixture
async def cashier_client():
    """Logged in as a seeded Cashier (RAVI/ravi)."""
    async with _app_client() as c:
        yield await _log_in(c, "RAVI", "ravi")


@pytest.fixture
def strict_encryption(monkeypatch):
    """The shop accepts plain passwords (owner's decision); these tests check the stricter setting, so switch it on for them."""
    from app import secure_fields
    monkeypatch.setattr(secure_fields, "REQUIRE_ENCRYPTED", True)

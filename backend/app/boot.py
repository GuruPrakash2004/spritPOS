"""Load the data into the in-memory store: at startup, and again after the one-time Database setup.

- No database set up in backend/.env: no data at all and no sign-in; the sign-in page shows Database setup.
- Set up but the Web_ tables aren't ready (no finished copy): no data, and the sign-in page offers the
  Database setup.
- Set up but unreachable: no data and no sign-in; the sign-in page says the database is offline.
- Ready: the shop's data. If no active user is an Administrator, the sign-in page's Database setup can
  create one (routers/setup.py, POST /setup/admin).
"""
import logging
import threading
import time

from . import db, db_store, sqlstore, store
from .documents import designer
from .integrations import setup_db

logger = logging.getLogger("vlqms.boot")


def needs_setup() -> bool:
    """Needs setup."""
    if not db.configured():
        return True
    return db.is_db_available() and not setup_db.is_ready()


def needs_admin() -> bool:
    """The shop's database is in use but no active user is an Administrator: the sign-in page's Database
    setup then creates one (routers/setup.py, POST /setup/admin)."""
    return sqlstore.enabled() and not db.no_writes() and not any(
        u.get("role") == store.ADMIN_ROLE and u.get("active", True) for u in store.USERS.values())


def load_data() -> None:
    """Connect (if set up) and load; start the background jobs."""
    t0 = time.perf_counter()
    sqlstore.remember_defaults()
    ok = db.init_db() and setup_db.is_ready()
    logger.info("Database connected and checked in %.1fs", time.perf_counter() - t0)
    if ok:
        db_store.load_masters()
        t1 = time.perf_counter()
        designer.load()   # print options and screen fields from the Doc Designer's tables
        logger.info("Designer settings loaded in %.1fs", time.perf_counter() - t1)
    elif db.is_db_available():
        logger.warning("The database has no Web_ tables yet: no data until the Database setup has run")
    elif db.configured():
        logger.warning("The database can't be reached: no data and no sign-in until it comes back")
    else:
        logger.warning("No database set up: open the sign-in page's Database setup")
    t2 = time.perf_counter()
    sqlstore.load()   # the web's own rows, documents, stock moves and settings (Web_App* tables)
    logger.info("Web data loaded in %.1fs (startup total %.1fs)", time.perf_counter() - t2, time.perf_counter() - t0)
    if needs_admin():
        logger.warning("No active Administrator: create one on the sign-in page")
    if ok:
        # Heavy history loads in the background so the server starts at once.
        threading.Thread(target=_load_history_then_sync, daemon=True).start()


def _load_history_then_sync() -> None:
    # The Doc Designer was read a moment ago (load_data); it is read again only on a change (/designer/version) or
    # from About → Refresh. The masters' extra database columns are read here, off the start-up path.
    """Load history then sync."""
    try:
        sqlstore.reload_extras()
    except Exception as e:
        logger.warning("Extra master columns not read: %s", e)
    db_store.load_transactions()


def forget_old_database() -> None:
    """Drop everything remembered about the database the app was connected to, so nothing of it leaks into another one: the tables'
    column lists, the hashes of what SQL Server holds (a row that looks unchanged would otherwise never be written to the new
    database), pending audit lines, replayed requests, the AI forecasts and the designer's change marker. The store's own tables are
    emptied by sqlstore.reload() right after."""
    from . import admin_audit, master_watch
    from .documents import schema_meta
    master_watch.forget()   # the next check takes a new baseline
    from .ai import service as ai_service
    from .routers import designer as designer_router
    schema_meta.invalidate()
    with sqlstore._lock:
        sqlstore._mapped_cache.clear()
        sqlstore._saved.clear()
        sqlstore._doc_status.clear()
        sqlstore._cols.clear()
        sqlstore._pending_merges.clear()
    admin_audit._pending.clear()
    db_store._oldest.clear()      # how far back the old database's bills went, and the older dates read from it
    db_store._covered.clear()
    store.IDEMPOTENT.clear()
    store.RENAMED.clear()
    ai_service._state.update(at=0.0, end=None, forecasts=None, error=None)
    designer_router._last["version"] = None
    designer_router._shared.update(at=0.0, version="")


def reload_after_setup() -> None:
    """The database is connected and its web tables exist: load the shop's data (the connection is already open)."""
    forget_old_database()   # the connection may now point at another database
    sqlstore.reload()   # also loads the bill history
    designer.load()

"""The Analytical Dashboard's data answer: which Google Sheet is read, which tabs, and who may see what.

`build_screen` returns the screen, or {"Error_": text}. When the dashboard has nothing to draw yet the answer also carries
"Setup" so the page can guide the user instead of showing an empty screen:
  "no_sheet"  no Google Sheet is linked (or its key file is missing): go to the sheet settings and paste the link;
  "no_data"   the sheet is linked but holds no rows: go to Transfer Data to Google Sheets.
"""
from __future__ import annotations

from . import analytics_dashboard_config as dashboard_config, analytics_sheetdata as sheetdata, analytics_store as store
from .analytics_user import User
from .analytics_cipher import SensitiveCipher
from .analytics_config import load_datasets
from .analytics_dashboard import Query, Screen, Viewer
from .analytics_engine import cell_context, key_of

NO_SHEET = "The Google Sheet is not set up yet. Ask the administrator to finish the settings."
NO_DATA = "There is no data in the Google Sheet yet. Run Transfer to Google Sheets to fill it."


class DashboardApi:
    """Reads the dashboard's settings and the sheet, and builds the screens."""

    def __init__(self, fresh_settings, admin_roles):
        """fresh_settings(): how the settings are read each time (the files, so changes need no restart).
        admin_roles: the roles that count as administrators for refreshing and for revealing details."""
        self.fresh_settings = fresh_settings
        self.admin_roles = admin_roles

    def load(self):
        """(settings, config, datasets) or a {"Error_": ...} answer."""
        fresh = self.fresh_settings()
        if not fresh.spreadsheet_id or not fresh.google_key.exists():
            return {"Error_": NO_SHEET, "Setup": "no_sheet"}
        try:
            datasets = load_datasets(fresh.datasets_file) if fresh.datasets_file.exists() else []
            cfg = dashboard_config.load(fresh.dashboard_file, {d.tab: d.secret for d in datasets})
        except dashboard_config.DashboardConfigError as e:
            return {"Error_": str(e)}
        except ValueError as e:
            return {"Error_": f"datasets.json: {e}"}
        return fresh, cfg, datasets

    def build_screen(self, query, user: User, refresh: bool = False, reveal: str = ""):
        """The screen for one query (view and filters), or an {"Error_": ...} answer."""
        loaded = self.load()
        if isinstance(loaded, dict):
            return loaded
        fresh, cfg, datasets = loaded
        is_admin = user.has_any(self.admin_roles)
        try:
            from . import analytics_sheets as sheets
            minutes = fresh.cache_minutes if fresh.cache_minutes is not None else cfg.cache_minutes
            snap = sheetdata.load(fresh.instance, dashboard_config.used_tabs(cfg), minutes,
                                  lambda: sheets.GoogleSheetStore(fresh.spreadsheet_id, fresh.google_key, fresh.header_color),
                                  force=refresh and is_admin)
        except Exception as e:                       # noqa: BLE001 - shown on the page
            return {"Error_": f"The Google Sheet could not be read: {e}"}
        if not any(t.rows for t in snap.tabs.values()):
            return {"Error_": NO_DATA, "Setup": "no_data"}
        decrypt = None
        if reveal and fresh.encryption_key.exists():
            cipher = SensitiveCipher.load(fresh.encryption_key)
            by_tab = {d.tab.lower(): d for d in datasets}

            def decrypt(tab: str, column: str, row: list):
                """Decrypt one cell of a confidential column, or None when it can't be."""
                d, t = by_tab.get(tab.lower()), snap.tabs.get(tab.lower())
                if d is None or t is None or any(k not in t.index for k in d.key):
                    return None
                return cipher.try_decrypt(row[t.index[column]], cell_context(d.tab, column, key_of(row, [t.index[k] for k in d.key])))
        viewer = Viewer(roles=user.roles, admin=is_admin, grants=store.grants(user.id),
                        secrets={d.tab.lower(): {c.lower() for c in d.secret} for d in datasets} if fresh.encrypt else {},
                        reveal=reveal, decrypt=decrypt)
        q = Query(view=query.View, filters=dict(query.Filters))
        return Screen(cfg, snap, q, user.roles, can_refresh=is_admin, viewer=viewer, instance=fresh.instance,
                      retrain=refresh and is_admin).build()

    def warm(self):
        """Read the sheet into memory at start-up, so the first dashboard opens at once instead of waiting for Google."""
        try:
            loaded = self.load()
            if isinstance(loaded, dict):
                return
            fresh, cfg, _ = loaded
            from . import analytics_sheets as sheets
            sheetdata.load(fresh.instance, dashboard_config.used_tabs(cfg), fresh.cache_minutes if fresh.cache_minutes is not None else cfg.cache_minutes,
                           lambda: sheets.GoogleSheetStore(fresh.spreadsheet_id, fresh.google_key, fresh.header_color))
        except Exception:   # noqa: BLE001 - only a head start: the page reads the sheet itself when this failed
            pass

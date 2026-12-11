"""The dashboard tells the page what is missing, so the page can guide the user (app/analytics/dashboard_api.py):
  no sheet linked  -> "Setup": "no_sheet" (go to the sheet settings and paste the link),
  sheet linked but holding no rows -> "Setup": "no_data" (go to Transfer Data to Google Sheets).
A dashboard with data carries no "Setup" at all."""
import json

from app.analytical_dashboard import sheetdata as sheetdata
from app.analytical_dashboard.config import ROOT

from tests.analytics.test_app import HDR, env, sign_in  # noqa: F401 - env is a fixture
from tests.analytics.test_dashboard import dash, screen  # noqa: F401 - dash is a fixture

EXAMPLE = json.loads(open(ROOT / "config/dashboard.example.json", encoding="utf-8").read())


def test_no_sheet_linked_points_to_the_sheet_settings(env):  # noqa: F811
    """Test no sheet linked points to the sheet settings."""
    s, client, _ = env
    sign_in(client)
    s.spreadsheet_id = ""
    answer = screen(client)
    assert answer["Setup"] == "no_sheet"
    assert "not set up" in answer["Error_"]


def test_missing_google_key_counts_as_no_sheet(env):  # noqa: F811
    """Test missing google key counts as no sheet."""
    s, client, _ = env
    sign_in(client)
    s.google_key.unlink()   # the test's own temporary key file: without it nothing can be read from Google
    assert screen(client)["Setup"] == "no_sheet"


def test_linked_sheet_without_rows_points_to_the_transfer(dash):  # noqa: F811
    """Test linked sheet without rows points to the transfer."""
    s, client, sheet = dash
    for tab in list(sheet.tabs):
        sheet.tabs[tab] = sheet.tabs[tab][:1]     # keep only each tab's header row: the sheet is linked but empty
    sheetdata._cache.clear()
    answer = screen(client)
    assert answer["Setup"] == "no_data"
    assert "no data" in answer["Error_"].lower()


def test_a_dashboard_with_data_has_no_setup_flag(dash):  # noqa: F811
    """Test a dashboard with data has no setup flag."""
    s, client, _ = dash
    answer = screen(client)
    assert "Setup" not in answer and not answer["Error_"]

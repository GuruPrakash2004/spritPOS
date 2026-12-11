"""/analytics/api/*: the Analytical Dashboard's data, Transfer to Google Sheets and Settings, as part of this backend.

They answer the app's own Bearer sign-in (analytical_dashboard/user.py bearer_user); every call is a POST with the X-MD-Request header. The code
behind them is the app/analytical_dashboard/ package; the dashboard's own files (settings.toml, dashboard.json, datasets.json) are in app/analytical_dashboard/files/,
its runtime data (module.db, secrets/) in backend/data/analytics/ (gitignored)."""
from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from ..analytical_dashboard import dashboard_config
from ..analytical_dashboard import pins
from ..analytical_dashboard import scheduler
from ..analytical_dashboard import sheetdata
from ..analytical_dashboard import store
from ..analytical_dashboard import transfer
from ..analytical_dashboard.cipher import SensitiveCipher
from ..analytical_dashboard.config import Settings, load_settings, parse_sheet
from ..analytical_dashboard.dashboard_api import DashboardApi
from ..analytical_dashboard.user import User, bearer_user
from . import auth

NOT_ALLOWED = "Only the Admin, or a role allowed to transfer data, can use this."


class ScreenQuery(BaseModel):
    View: str = ""
    Filters: dict[str, str] = {}


class ScreenArgs(BaseModel):
    query: ScreenQuery = ScreenQuery()
    refresh: bool = False


class RevealArgs(BaseModel):
    query: ScreenQuery = ScreenQuery()
    key: str = ""                    # the table: "<view key>:<chart number>"
    pin: str = ""


class PinArgs(BaseModel):
    current: str = ""
    pin: str = ""
    confirm: str = ""


class AskArgs(BaseModel):
    permission: str = ""
    reason: str = ""
    hours: int = 4


class DecideArgs(BaseModel):
    requestId: int = 0
    approve: bool = False
    note: str = ""


REQUEST_HOURS = (1, 4, 8, 24, 72)


class SettingsArgs(BaseModel):
    sheet: str = ""
    encrypt: bool = True
    cacheMinutes: int = 10
    headerColor: str = ""
    dailyAt: str | None = None          # None = leave the daily transfer time as it is


class StartArgs(BaseModel):
    force: bool = False
    checkOnly: bool = False



def build_router(settings: Settings | None = None, reload_settings=None) -> APIRouter:
    """The dashboard's routes. reload_settings: how fresh settings are read for each transfer (default: re-read the files, so config
    changes need no restart); tests pass their own."""
    s = settings or load_settings()
    fresh_settings = reload_settings or load_settings
    store.mark_interrupted()
    r = APIRouter(prefix=s.base_path, tags=["Analytics"])

    def need_user(request: Request) -> User:
        """The signed-in user (401 when there is none)."""
        user = bearer_user(request)
        if user is None:
            raise HTTPException(401, "Your session has ended. Sign in again.")
        if user.app_user and not auth.can_use(user.app_user, "Analytical Dashboard"):
            raise HTTPException(403, f"Your role ({user.app_user.get('role')}) is not allowed to use Analytical Dashboard")
        return user

    def need_post(request: Request) -> None:
        """Every call carries X-MD-Request: a form or link on another site cannot add it."""
        if request.headers.get("x-md-request") != "1":
            raise HTTPException(403, "Request refused.")

    def can_transfer(user: User) -> bool:
        """True for an administrator or a role allowed to transfer data."""
        return user.has_any(s.admin_roles | s.transfer_roles)

    # ------------------------------------------------------------ transfer API

    @r.post("/api/transfer/state", dependencies=[Depends(need_post)])
    def transfer_state(user: User = Depends(need_user)):
        """What the Transfer box shows: database, last run, setup problems and any running job."""
        if not can_transfer(user):
            return {"Error_": NOT_ALLOWED}
        fresh = fresh_settings()         # picks up config changes without a restart
        return {"Error_": "", "Database": fresh.name, "Instance": fresh.instance,
                "Setup": {"Problems": fresh.problems, "CanManage": user.has_any(s.admin_roles)},
                "ServiceAccountEmail": fresh.service_account_email(),
                "LastRun": store.last_run_text(fresh.instance), "SheetUrl": fresh.sheet_url,
                "DashboardUrl": s.base_path + "/", "Job": transfer.current()}

    @r.post("/api/transfer/progress", dependencies=[Depends(need_post)])
    def transfer_progress(user: User = Depends(need_user)):
        """Progress of the running transfer (or the last one), for the box's progress bar."""
        if not can_transfer(user):
            raise HTTPException(403, NOT_ALLOWED)
        return transfer.current()

    @r.post("/api/transfer/start", dependencies=[Depends(need_post)])
    def transfer_start(args: StartArgs, user: User = Depends(need_user)):
        """Start a transfer to the Google Sheet (or only check the data) in the background; one job at a time."""
        if not can_transfer(user):
            return {"Ok": False, "Message": NOT_ALLOWED}
        fresh = fresh_settings()
        # a database-only check needs only the database settings
        blocking = [p for p in fresh.problems if not args.checkOnly or "[database]" in p or "datasets" in p.lower()]
        if blocking:
            return {"Ok": False, "Message": " ".join(blocking)}
        why = transfer.start(fresh, args.force and not args.checkOnly, args.checkOnly, user.name)
        if not why:
            store.audit(user.id, user.name, "Database check started" if args.checkOnly else
                        ("Full transfer started" if args.force else "Transfer started"))
        return {"Ok": why == "", "Message": why}

    # ------------------------------------------------------------ dashboard API

    # the dashboard's data (which sheet, which tabs, who may see what) is in dashboard_api.py
    api = DashboardApi(fresh_settings, s.admin_roles)
    load_dashboard, build_screen = api.load, api.build_screen

    @r.post("/api/dashboard/screen", dependencies=[Depends(need_post)])
    def dashboard_screen(args: ScreenArgs, user: User = Depends(need_user)):
        """Draw one dashboard view for the signed-in user with the filters they chose."""
        return build_screen(args.query, user, refresh=args.refresh)

    import threading
    threading.Thread(target=api.warm, daemon=True).start()

    # ------------------------------------------------------------ confidential details (PIN)

    @r.post("/api/pin/status", dependencies=[Depends(need_post)])
    def pin_status(user: User = Depends(need_user)):
        """Whether the user has set a PIN for opening confidential figures."""
        return {"Ok": True, **pins.status(user.id)}

    @r.post("/api/pin/set", dependencies=[Depends(need_post)])
    def pin_set(args: PinArgs, user: User = Depends(need_user)):
        """Set or change the user's PIN."""
        out = pins.set_pin(user.id, args.current, args.pin, args.confirm)
        store.audit(user.id, user.name, "PIN set" if out.ok else "PIN set refused", "" if out.ok else out.message)
        return {"Ok": out.ok, "Message": out.message}

    @r.post("/api/confidential/reveal", dependencies=[Depends(need_post)])
    def reveal(args: RevealArgs, user: User = Depends(need_user)):
        """Show the secret cells of a table after the user's PIN is checked."""
        out = pins.check(user.id, args.pin)
        if not out.ok:
            store.audit(user.id, user.name, "PIN wrong", out.message)
            return {"Ok": False, "Message": out.message}
        screen = build_screen(args.query, user, reveal=args.key)
        grid = next((g for g in screen.get("Grids", []) if g.get("Key") == args.key), None)
        if screen.get("Error_") or grid is None or not grid["CanUnlock"]:
            store.audit(user.id, user.name, "Confidential refused", args.key)
            return {"Ok": False, "Message": screen.get("Error_") or "You may not unlock these details."}
        store.audit(user.id, user.name, "Confidential shown",
                    f"{grid['Title']}: {', '.join(grid['Confidential'])} for {len(grid['Rows'])} rows")
        return {"Ok": True, "Seconds": screen.get("PinSeconds", 120), "Grid": grid}

    # ------------------------------------------------------------ access requests

    def approver(user: User, cfg) -> bool:
        """Who may approve confidential-view requests."""
        return user.has_any(s.admin_roles) or user.has_any(cfg.access.approvers)

    @r.post("/api/requests/ask", dependencies=[Depends(need_post)])
    def ask(args: AskArgs, user: User = Depends(need_user)):
        """Ask an approver for access to confidential figures."""
        loaded = load_dashboard()
        if isinstance(loaded, dict):
            return {"Ok": False, "Message": loaded["Error_"]}
        _, cfg, _ = loaded
        if not cfg.access.requests:
            return {"Ok": False, "Message": "Requests are switched off."}
        tabs = {t.lower() for t in dashboard_config.used_tabs(cfg)}
        if not (args.permission == "confidential" or (args.permission.startswith("named:") and args.permission[6:] in tabs)):
            return {"Ok": False, "Message": "That is not something you can ask for."}
        reason = " ".join(args.reason.split())[:500]
        if len(reason) < 5:
            return {"Ok": False, "Message": "Please say why you need it."}
        if args.hours not in REQUEST_HOURS:
            return {"Ok": False, "Message": "Choose how long you need it."}
        if store.has_open_request(user.id, args.permission):
            return {"Ok": False, "Message": "You already asked for this, or already have it."}
        store.add_request(user.id, user.name, args.permission, reason, args.hours)
        store.audit(user.id, user.name, "Access requested", f"{args.permission} for {args.hours} h")
        return {"Ok": True, "Message": "Sent. Someone who approves requests will decide."}

    @r.post("/api/requests/mine", dependencies=[Depends(need_post)])
    def mine(user: User = Depends(need_user)):
        """The requests the signed-in user has made."""
        return {"Items": store.my_requests(user.id)}

    @r.post("/api/requests/pending", dependencies=[Depends(need_post)])
    def pending(user: User = Depends(need_user)):
        """The requests waiting for this approver."""
        loaded = load_dashboard()
        if isinstance(loaded, dict) or not approver(user, loaded[1]):
            return {"Items": [], "Error_": "Only approvers can see requests."}
        # nobody decides their own request
        return {"Items": [i for i in store.pending_requests() if i["UserId"] != user.id], "Error_": ""}

    @r.post("/api/requests/decide", dependencies=[Depends(need_post)])
    def decide(args: DecideArgs, user: User = Depends(need_user)):
        """Approve or refuse a pending request."""
        loaded = load_dashboard()
        if isinstance(loaded, dict) or not approver(user, loaded[1]):
            return {"Ok": False, "Message": "Only approvers can decide requests."}
        req = store.get_request(args.requestId)
        if req is None or req["Status"] != "PENDING":
            return {"Ok": False, "Message": "That request is already decided."}
        if req["UserId"] == user.id:
            return {"Ok": False, "Message": "You cannot decide your own request."}
        if not store.decide_request(args.requestId, args.approve, user.name, " ".join(args.note.split())):
            return {"Ok": False, "Message": "That request is already decided."}
        store.audit(user.id, user.name, "Request approved" if args.approve else "Request rejected",
                    f"#{req['RequestID']} {req['Permission']} for {req['Requester']}")
        return {"Ok": True, "Message": "Done."}

    # ------------------------------------------------------------ settings page (admin)

    def need_admin(user: User) -> None:
        """Allow only an analytics administrator (403 otherwise)."""
        if not user.has_any(s.admin_roles):
            raise HTTPException(403, "Only the administrator can change the settings.")

    @r.post("/api/settings/get", dependencies=[Depends(need_post)])
    def settings_get(user: User = Depends(need_user)):
        """The Google Sheet settings, with the service-account address to share the sheet with."""
        need_admin(user)
        fresh = fresh_settings()
        cache = fresh.cache_minutes
        if cache is None:
            loaded = load_dashboard()
            cache = loaded[1].cache_minutes if not isinstance(loaded, dict) else 10
        return {"Error_": "", "Database": fresh.name, "Instance": fresh.instance,
                "Sheet": {"SpreadsheetId": fresh.spreadsheet_id, "Encrypt": fresh.encrypt,
                          "ServiceAccountEmail": fresh.service_account_email(), "Problems": fresh.problems,
                          "CanCreateKey": fresh.encrypt and not fresh.encryption_key.exists()},
                "CacheMinutes": cache, "HeaderColor": fresh.header_color,
                "DailyAt": store.setting_overrides().get("daily_at", ""), "Model": store.model_info(fresh.instance)}

    @r.post("/api/settings/save", dependencies=[Depends(need_post)])
    def settings_save(args: SettingsArgs, user: User = Depends(need_user)):
        """Check and save the sheet link, cache minutes, header colour, daily transfer time and encryption choice."""
        need_admin(user)
        sheet = parse_sheet(args.sheet) if args.sheet.strip() else ""
        if args.sheet.strip() and not sheet:
            return {"Ok": False, "Message": "That is not a Google Sheet link or ID."}
        if not 1 <= args.cacheMinutes <= 1440:
            return {"Ok": False, "Message": "Minutes must be between 1 and 1440."}
        if args.headerColor and not re.fullmatch(r"#[0-9a-fA-F]{6}", args.headerColor):
            return {"Ok": False, "Message": "The header colour must look like #b45309."}
        if args.dailyAt and not scheduler.valid_time(args.dailyAt):
            return {"Ok": False, "Message": "The daily transfer time must look like 02:30 (24-hour clock), or be empty to switch it off."}
        before = fresh_settings()
        old_daily = store.setting_overrides().get("daily_at", "")
        values = {"spreadsheet": sheet, "encrypt": "1" if args.encrypt else "0", "cache_minutes": str(args.cacheMinutes)}
        if args.dailyAt is not None:
            values["daily_at"] = args.dailyAt
        if args.headerColor:
            values["header_color"] = args.headerColor.lower()
        store.save_settings(values, user.name)
        sheetdata.mark_old(before.instance)
        changes = []
        if sheet != before.spreadsheet_id:
            changes.append(f"sheet {'set to ' + sheet if sheet else 'disconnected'}")
        if args.encrypt != before.encrypt:
            changes.append("encryption " + ("on" if args.encrypt else "OFF"))
        if args.dailyAt is not None and args.dailyAt != old_daily:
            changes.append("daily transfer " + (f"at {args.dailyAt}" if args.dailyAt else "off"))
        store.audit(user.id, user.name, "Settings saved", "; ".join(changes) or "no change to the sheet or encryption")
        return {"Ok": True, "Message": "Saved." + (" Run Transfer to Google Sheets to fill the new sheet." if sheet and sheet != before.spreadsheet_id else "")}

    @r.post("/api/settings/test", dependencies=[Depends(need_post)])
    def settings_test(args: SettingsArgs, user: User = Depends(need_user)):
        """Test that the app can open the Google Sheet with the link typed."""
        need_admin(user)
        fresh = fresh_settings()
        sheet = parse_sheet(args.sheet)
        if not sheet:
            return {"Ok": False, "Message": "Paste the sheet's link or ID first."}
        if not fresh.google_key.exists():
            return {"Ok": False, "Message": "The Google service account key is missing (secrets/google-sa.json)."}
        try:
            from ..analytical_dashboard import sheets
            book = sheets.GoogleSheetStore(sheet, fresh.google_key, fresh.header_color)
            title = book.title()
            book.test_write_access()
        except Exception as e:                       # noqa: BLE001 - shown on the page
            text_ = str(e)
            if "403" in text_ or "PERMISSION_DENIED" in text_:
                return {"Ok": False, "Message": f"No access. Share the sheet with {fresh.service_account_email()} as Editor."}
            if "404" in text_:
                return {"Ok": False, "Message": "No sheet with that ID was found."}
            return {"Ok": False, "Message": f"The sheet could not be reached: {text_[:300]}"}
        return {"Ok": True, "Message": f"Connected to \"{title}\". The service account can read and edit it."}

    @r.post("/api/settings/create-key", dependencies=[Depends(need_post)])
    def settings_create_key(user: User = Depends(need_user)):
        """Create the encryption key for sensitive columns (only when none exists)."""
        need_admin(user)
        fresh = fresh_settings()
        if fresh.encryption_key.exists():
            return {"Ok": False, "Message": "An encryption key already exists; it was not changed."}
        fresh.encryption_key.parent.mkdir(exist_ok=True)
        SensitiveCipher.create_key_file(fresh.encryption_key)
        store.audit(user.id, user.name, "Encryption key created", fresh.encryption_key.name)
        return {"Ok": True, "Message": "Encryption key created. Keep a backup of secrets/encryption.key: encrypted cells cannot be read without it."}

    # ------------------------------------------------------------ audit log

    @r.post("/api/audit", dependencies=[Depends(need_post)])
    def audit_log(user: User = Depends(need_user)):
        """The analytics audit log, newest first."""
        if not user.has_any(s.admin_roles):
            raise HTTPException(403, "Only the administrator can see the audit log.")
        return {"Items": store.audit_recent()}

    @r.post("/api/me", dependencies=[Depends(need_post)])
    def me(user: User = Depends(need_user)):
        """Who the signed-in user is for the dashboard and whether they may transfer or manage settings."""
        look = fresh_settings()
        return {"Name": user.name, "CanTransfer": can_transfer(user), "IsAdmin": user.has_any(s.admin_roles),
                "Palette": look.palette, "Font": look.font}

    return r

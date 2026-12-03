"""Admin Master (Security): the parts of the desktop Security screens beyond users and roles.

Legacy sources: frmMstUSer / frmMstRights (user master, Assign Rights, Copy From), frmUtlLoginSettings (rights
allocation, password rules and expiry, "Remember me"), frmMstFldRights (Master Field Rights), frmUtlMstApprovals
(Master Approval), frmUtlAssignRight (Customised Report rights) and UtlMisc.AdvancedADMLogin (Change Adnl.
ADMIN Password). Everything is enforced on the server; the screens only show it.

- modules_for(user) / rights_for_user(user): the user's role's screens and Add/Edit/Delete rights (role based
  allocation only; a user who needs different rights gets a role of their own).
- store.SECURITY["login"]: password rules (password_problem), expiry (password_expired) and show_remember_me.
- store.FIELD_RIGHTS[role][master path][field] = "hidden" | "readonly": hidden fields are left out of that
  role's master replies and kept as they are on save; changing a read-only field is refused.
- store.MASTER_APPROVAL["masters"]: masters whose new or changed rows wait for an Administrator's approval
  (row["authorised"] False); items, customers and suppliers waiting for approval can't be used on documents.
- store.REPORT_RIGHTS[report name] = [users]: who may run a Customised Report (empty/missing = everyone who can
  open Customised Reports).
- store.SECURITY["adnl_admin_hash"]: the additional ADMIN password asked before destructive utilities
  (check_admin_password); until it is set, the caller's own password is asked instead.
"""
from datetime import date, timedelta

from fastapi import HTTPException

from . import secure_fields, store
from .passwords import hash_password, verify_password

DEFAULT_LOGIN = {
    "min_length": 8, "require_mix": True, "require_upper": False, "require_lower": False, "require_digit": False,
    "require_special": False, "password_expiry_days": 0, "show_remember_me": False,
}

# Dashboard panels a role can be kept from seeing (Field Level Rights, document "dashboard"; only Hidden applies).
# The keys are the frontend's (Dashboard.jsx); restock and stock_movement are also refused by their endpoints.
DASHBOARD = "dashboard"
DASHBOARD_PANELS = {
    "hero": "Welcome banner", "kpis": "Key figures (today's sales, bills, stock)", "restock": "Restock immediately",
    "company_banner": "Company banner", "sales_chart": "Sales, last 7 days", "inventory_mix": "Inventory mix",
    "stock_movement": "Stock movement", "store_banner": "Store photo banner",
}


def dashboard_hidden(user: dict, panel: str) -> bool:
    """Dashboard hidden."""
    return field_rights(user, DASHBOARD).get(panel) == "hidden"


def required_fields() -> dict[str, list[str]]:
    """Fields that may be made read-only but never hidden: those a master can't be saved without, and
    NOT_HIDEABLE."""
    from . import schemas
    return {path: sorted({f for f, info in model.model_fields.items() if info.is_required() and f != "code"}
                         | NOT_HIDEABLE.get(path, set()))
            for path, model in _models(schemas).items()} | {DASHBOARD: []}


def _default(path: str, f: str):
    """Default."""
    from . import schemas
    info = _models(schemas)[path].model_fields.get(f)
    return None if info is None or info.is_required() else info.get_default(call_default_factory=True)


def _models(schemas) -> dict:
    """Models."""
    return {"items": schemas.Item, "item-groups": schemas.ItemGroup, "uoms": schemas.Uom, "packages": schemas.Package,
            "brands": schemas.Brand, "suppliers": schemas.Supplier, "customers": schemas.Customer,
            "ledger-groups": schemas.LedgerGroup, "ledgers": schemas.Ledger, "sales-counters": schemas.SalesCounter,
            "sales-persons": schemas.SalesPerson} | schemas.SIMPLE_MODELS


def master_fields() -> dict[str, list[str]]:
    """Fields per master path (from the request models), for Field Level Rights. The code is never listed."""
    from . import schemas
    models = {"items": schemas.Item, "item-groups": schemas.ItemGroup, "uoms": schemas.Uom, "packages": schemas.Package,
              "brands": schemas.Brand, "suppliers": schemas.Supplier, "customers": schemas.Customer,
              "ledger-groups": schemas.LedgerGroup, "ledgers": schemas.Ledger, "sales-counters": schemas.SalesCounter,
              "sales-persons": schemas.SalesPerson} | schemas.SIMPLE_MODELS
    out = {path: [f for f in m.model_fields if f not in ("code", "authorised", "extras")] for path, m in models.items()}
    return out | {DASHBOARD: list(DASHBOARD_PANELS)}


from .master_specs import SPECS as _SPECS  # noqa: E402

# Master path -> store table name.
TABLES = {"items": "ITEMS", "customers": "CUSTOMERS", "suppliers": "SUPPLIERS", "item-groups": "ITEM_GROUPS",
          "brands": "BRANDS", "uoms": "UOMS", "packages": "PACKAGES", "ledgers": "LEDGERS",
          "ledger-groups": "LEDGER_GROUPS", "sales-counters": "COUNTERS", "sales-persons": "SALES_PERSONS",
          **{s["path"]: s["store"] for s in _SPECS}}

# Masters whose rows can need approval, and the documents that refuse unapproved rows.
# Only these are offered: rows waiting for approval can't be used on documents (items, customers, suppliers);
# for other masters an approval would change nothing.
APPROVABLE = {"items": "Item Master", "customers": "Customer Master", "suppliers": "Supplier Master"}

# Fields that may be read-only but never hidden: billing, stock and lookups need their real values on screen
# (a hidden MRP or GST would make the invoice screen price the bill differently from the server).
NOT_HIDEABLE = {
    "items": {"name", "group", "brand", "liqtype", "uom", "package", "bottles_per_case", "mrp", "purchase_rate",
              "cgst_per", "sgst_per", "qoh", "active"},
    "customers": {"name", "points"}, "suppliers": {"name"}, "sales-counters": {"name", "prefix", "inactive"},
    "ledgers": {"name", "group"},
}


def login_settings() -> dict:
    """Login settings."""
    return {**DEFAULT_LOGIN, **store.SECURITY.get("login", {})}


# ─── Rights (role based) ──────────────────────────────────────────────────────

# Screens only an Administrator may open (the same set as frontend/src/lib/modules.js ADMIN_ONLY): a desktop menu right never opens them.
ADMIN_ONLY_MODULES = {"Admin Master", "SQL Query Execution", "Global Settings", "Global Settings...", "ADMIN Audit Log", "Audit Trail",
                      "Delete Non-Liquor Items"}


def _desktop(user: dict) -> dict | None:
    """The user's rights from the desktop's own tables (app/desktop_rights.py), unless the Administrator set their role in the web."""
    return None if user.get("role_set_in_web") else user.get("desktop")


def modules_for(user: dict) -> list[str]:
    """Modules for."""
    if user.get("role") == store.ADMIN_ROLE:
        return store.ROLES.get(store.ADMIN_ROLE, ["*"])
    d = _desktop(user)
    return [m for m in d["modules"] if m not in ADMIN_ONLY_MODULES] if d else store.ROLES.get(user.get("role", ""), [])


def rights_for_user(user: dict) -> dict:
    """Rights for user."""
    if user.get("role") == store.ADMIN_ROLE:
        return {}
    d = _desktop(user)
    if d:   # {module: {add, edit, delete}}: the desktop's flags (a module without a menu row, e.g. a web-only screen, keeps full rights)
        return {m: {"add": f["add"], "edit": f["edit"], "delete": f["delete"], "print": f["print"]} for m, f in d["rights"].items()}
    return store.ROLE_RIGHTS.get(user.get("role", ""), {})


# ─── Passwords: rules, expiry, additional ADMIN password ──────────────────────

def password_problem(password: str, user: str) -> str | None:
    """Why a new password is not acceptable under Login Settings, or None when it is fine."""
    s = login_settings()
    n = max(8, int(s["min_length"]))
    if len(password) < n:
        return f"Password must be at least {n} characters"
    if password.strip().lower() == user.strip().lower():
        return "Password must not be the same as the user name"
    if s["require_mix"] and (password.isalpha() or password.isdigit()):
        return "Password must mix letters with numbers or symbols"
    if s["require_upper"] and not any(c.isupper() for c in password):
        return "Password must have a capital letter"
    if s["require_lower"] and not any(c.islower() for c in password):
        return "Password must have a small letter"
    if s["require_digit"] and not any(c.isdigit() for c in password):
        return "Password must have a number"
    if s["require_special"] and all(c.isalnum() for c in password):
        return "Password must have a symbol such as # or @"
    return desktop_rules_problem(password)   # on top of the web's own rules: the desktop's Login Settings (UtlMisc) when its policy is on


def password_expired(user: dict, today: date | None = None) -> bool:
    """True when the user must change their password before doing anything else: the Admin Master "Password
    Reset" date has come and the password is older than it, or it is older than the expiry days."""
    today = today or date.today()
    set_on = user.get("password_set_on")
    set_day = date.fromisoformat(set_on[:10]) if set_on else None
    reset = user.get("password_reset_on")
    if reset and date.fromisoformat(reset) <= today and (set_day is None or set_day < date.fromisoformat(reset)):
        return True
    days = int(login_settings()["password_expiry_days"] or 0)
    return bool(days and set_day and set_day + timedelta(days=days) <= today) or desktop_expired(user, today)


def adnl_admin_set() -> bool:
    """Adnl admin set."""
    return bool(store.SECURITY.get("adnl_admin_hash"))


def check_admin_password(user: dict, sealed: str | None) -> None:
    """403 unless `sealed` (encrypted for "admin") is the additional ADMIN password, or, while none is set,
    the caller's own password. Asked before destructive utilities (merge, remove invoices, archive, ...)."""
    from .routers.auth import _verify_password   # the login check (handles users not yet hashed)
    plain = secure_fields.decrypt(sealed, "admin", "Admin password") if sealed else None
    if not plain:
        raise HTTPException(403, "Enter the " + ("additional ADMIN password" if adnl_admin_set() else "your password")
                            + " to confirm this action.")
    from .routers.auth import MAX_FAILS_PER_USER, _check_not_locked, _record_failure
    key = f"admin-password:{user['user']}"   # wrong tries lock it for 15 minutes, as logins do
    _check_not_locked([(key, MAX_FAILS_PER_USER)])
    ok = verify_password(plain, store.SECURITY["adnl_admin_hash"]) if adnl_admin_set() else _verify_password(user, plain)
    if not ok:
        _record_failure([key])
        raise HTTPException(403, "The " + ("additional ADMIN password" if adnl_admin_set() else "password")
                            + " is not correct.")


def set_adnl_admin(password: str | None) -> None:
    """Set adnl admin."""
    if password:
        store.SECURITY["adnl_admin_hash"] = hash_password(password)
    else:
        store.SECURITY.pop("adnl_admin_hash", None)


# ─── Field Level Rights ───────────────────────────────────────────────────────

def field_rights(user: dict, path: str) -> dict[str, str]:
    """Field rights."""
    if user.get("role") == store.ADMIN_ROLE:
        return {}
    return store.FIELD_RIGHTS.get(user.get("role", ""), {}).get(path, {})


def hide_fields(user: dict, path: str, row: dict) -> dict:
    """Hide fields."""
    hidden = [f for f, mode in field_rights(user, path).items() if mode == "hidden"]
    return {k: v for k, v in row.items() if k not in hidden} if hidden else row   # the reply shows the default


def apply_field_rights(user: dict, path: str, new: dict, old: dict | None) -> dict:
    """The row to save: hidden fields keep their old value (or the default for a new row); a read-only field
    may not change (403)."""
    rights = field_rights(user, path)
    if not rights:
        return new
    out = dict(new)
    for f, mode in rights.items():
        if f == "code":
            continue
        before = (old or {}).get(f)
        if mode == "hidden":
            out[f] = before if old is not None else _default(path, f)   # a new row gets the default
        elif mode == "readonly" and old is not None and f in new and new[f] != before:
            raise HTTPException(403, f"You may not change {f.replace('_', ' ')} (Field Level Rights for your role)")
    return out


# ─── Master Approvals ─────────────────────────────────────────────────────────

def needs_approval(path: str) -> bool:
    """Needs approval."""
    return path in store.MASTER_APPROVAL.get("masters", [])


def mark_approval(user: dict, path: str, row: dict) -> None:
    """A master row just saved: when its master needs approval, an Administrator's save approves it and anyone
    else's leaves it waiting (authorised False)."""
    if not needs_approval(path):
        return
    if user.get("role") == store.ADMIN_ROLE:
        row.update(authorised=True, auth_by=user["user"], auth_on=date.today().isoformat())
    else:
        row.update(authorised=False, auth_by=None, auth_on=None)


def check_authorised(path: str, code: str, what: str) -> None:
    """409 if a row of a master that needs approval is still waiting for it (rows saved before are fine)."""
    row = getattr(store, TABLES[path]).get(code)
    if needs_approval(path) and row is not None and row.get("authorised") is False:
        raise HTTPException(409, f"{what} {code} is waiting for approval (Admin Master (Security) → Master Approvals)")


# ─── Customised Report rights ─────────────────────────────────────────────────

def can_run_report(user: dict, name: str) -> bool:
    """Can run report."""
    allowed = store.REPORT_RIGHTS.get(name)
    return user.get("role") == store.ADMIN_ROLE or not allowed or user.get("user") in allowed


# ─── The desktop's Login Settings (frmUtlLoginSettings, UtlMisc): password policy, rules and expiry ───────────────

def desktop_login() -> dict | None:
    """UtlMisc's password policy as the exe holds it, or None when this database has none (no UtlMisc password columns)."""
    m = store.UTL_MISC
    if "PwdPolicy" not in m:
        return None

    def flag(col: str) -> bool:
        """Flag."""
        return str(m.get(col) or "").strip().upper() == "Y"

    def num(col: str) -> int:
        """Num."""
        try:
            return int(float(m.get(col) or 0))
        except (TypeError, ValueError):
            return 0

    return {"policy": flag("PwdPolicy"), "rules": flag("PwdRules"), "never_expires": flag("NeverExpires"), "expiry_days": num("PwdExpiryDays"),
            "min_special": num("PwdMinSplChrs"), "min_numeric": num("PwdMinNumeric"), "min_alpha": num("PwdMinAlpha"), "min_length": num("PwdMinLen"),
            "min_lower": num("PwdMinLCase"), "min_upper": num("PwdMinUCase"),
            "login_required": flag("LoginReq"), "user_based": flag("UserBased")}


def desktop_rules_problem(password: str) -> str | None:
    """frmMstUser.ValidPwdRules: only when the policy and the rules are on. Digits, lower case and upper case are counted; every other character is
    special; letters are lower + upper. 'Password doesn't match the Rules!' with what is missing."""
    d = desktop_login()
    if not d or not (d["policy"] and d["rules"]):
        return None
    digits = sum(c.isdigit() and c.isascii() for c in password)
    lower = sum("a" <= c <= "z" for c in password)
    upper = sum("A" <= c <= "Z" for c in password)
    special = len(password) - digits - lower - upper
    need = []
    if len(password) < d["min_length"]:
        need.append(f"at least {d['min_length']} characters")
    if special < d["min_special"]:
        need.append(f"{d['min_special']} special character(s)")
    if digits < d["min_numeric"]:
        need.append(f"{d['min_numeric']} number(s)")
    if lower + upper < d["min_alpha"]:
        need.append(f"{d['min_alpha']} letter(s)")
    if upper < d["min_upper"]:
        need.append(f"{d['min_upper']} capital letter(s)")
    if lower < d["min_lower"]:
        need.append(f"{d['min_lower']} small letter(s)")
    return ("Password doesn't match the Rules! It needs " + ", ".join(need)) if need else None


def desktop_login_check(body: dict) -> dict:
    """frmUtlLoginSettings.ValidFields, with its messages; returns the values to save."""
    policy, rules = bool(body.get("policy")), bool(body.get("rules"))
    never = bool(body.get("never_expires"))
    values = {k: int(body.get(k) or 0) for k in ("expiry_days", "min_special", "min_numeric", "min_alpha", "min_length", "min_lower", "min_upper")}
    if any(v < 0 or v > 99 for k, v in values.items() if k != "expiry_days") or not 0 <= values["expiry_days"] <= 3650:
        raise HTTPException(422, "The numbers must be from 0 to 99 (expiry days up to 3650)")
    if policy and not never and values["expiry_days"] <= 0:
        raise HTTPException(422, "Please enter the Password Expiry Days!!")
    if policy and rules:
        if values["min_special"] + values["min_numeric"] + values["min_alpha"] > values["min_length"]:
            raise HTTPException(422, "Min. no of Special Character + Alphabets + Numeric should not be less than the Password length!!")
        if values["min_alpha"] != values["min_lower"] + values["min_upper"]:
            raise HTTPException(422, "Mni. No of LowerCase + UpperCase should be equal to Alphabets Length!!")
    if not policy:   # the exe clears everything when the policy is off
        return {"policy": False, "rules": False, "never_expires": False, **{k: 0 for k in values}}
    if never:
        values["expiry_days"] = 0
    if not rules:
        values.update(min_special=0, min_numeric=0, min_alpha=0, min_length=0, min_lower=0, min_upper=0)
    return {"policy": True, "rules": rules, "never_expires": never, **values}


def desktop_expired(user: dict, today: date | None = None) -> bool:
    """The exe's expiry: with the policy on and the password not set to never expire, PwdResetDt + PwdExpiryDays has passed. ADMIN is exempt."""
    d = desktop_login()
    if not d or not d["policy"] or d["never_expires"] or d["expiry_days"] <= 0 or str(user.get("user", "")).upper() == "ADMIN":
        return False
    since = user.get("password_set_on") or user.get("password_reset_on")
    if not since:
        return False
    return date.fromisoformat(str(since)[:10]) + timedelta(days=d["expiry_days"]) <= (today or date.today())


def desktop_days_left(user: dict, today: date | None = None) -> int | None:
    """"Your Password Expires In N days" (the exe's sign-in notice), or None when nothing expires."""
    d = desktop_login()
    since = user.get("password_set_on") or user.get("password_reset_on")
    if not d or not d["policy"] or d["never_expires"] or d["expiry_days"] <= 0 or not since or str(user.get("user", "")).upper() == "ADMIN":
        return None
    return (date.fromisoformat(str(since)[:10]) + timedelta(days=d["expiry_days"]) - (today or date.today())).days

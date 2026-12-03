"""Pydantic request bodies of Global Settings, users, roles, Login Settings and Customised Reports."""
from datetime import date as date_type
import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator



class LoyaltySettings(BaseModel):
    points_per_rupee: float = Field(ge=0, le=1)
    alert_when_points_above: float = Field(ge=0)
    min_bill_amount: float = Field(ge=0)


class InvoiceSettings(BaseModel):
    salesperson_required: bool
    print_preview: bool
    barcode_scan_jumps_to_qty: bool


class SettingsIn(BaseModel):
    """Global Settings. Send only the sections you change; unknown sections are rejected."""
    model_config = {"extra": "forbid"}
    loyalty: LoyaltySettings | None = None
    invoice: InvoiceSettings | None = None


class UserIn(BaseModel):
    user: str = Field(min_length=2, max_length=20, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str | None = Field(None, max_length=1000, description="Encrypted (enc:v1:...). Required for a new user; leave empty on update to keep it")
    role: str
    active: bool = True
    # Legacy frmMstUSer fields (all optional).
    full_name: str = Field("", max_length=80)
    email: str = Field("", max_length=120)
    mobile: str = Field("", max_length=20)
    department: str = Field("", max_length=60)
    dob: date_type | None = None
    password_reset_on: date_type | None = Field(None, description="From this date the user must change their password")
    inactive_reason: str = Field("", max_length=200, description="Required when the user is marked inactive")


class LoginSettingsIn(BaseModel):
    """Admin Master (Security) → Login Settings (legacy frmUtlLoginSettings)."""
    min_length: int = Field(8, ge=8, le=64)
    require_mix: bool = True
    require_upper: bool = False
    require_lower: bool = False
    require_digit: bool = False
    require_special: bool = False
    password_expiry_days: int = Field(0, ge=0, le=3650, description="0 = never expires")
    show_remember_me: bool = False


class FieldRightsIn(BaseModel):
    """master path -> field -> "hidden" | "readonly" (fields not listed are normal)."""
    masters: dict[str, dict[str, Literal["hidden", "readonly"]]]


class MasterApprovalIn(BaseModel):
    masters: list[str]


class ReportRightsIn(BaseModel):
    users: list[str] = Field(default_factory=list, description="Empty = everyone who can open Customised Reports")


class AdnlAdminPasswordIn(BaseModel):
    """Change Adnl. ADMIN Password: your own login password (encrypted for "current") and the new additional
    ADMIN password (encrypted for "new"; empty removes it, so your own password is asked instead)."""
    current_password: str = Field(max_length=1000)
    new_password: str = Field("", max_length=1000)


class ActionRights(BaseModel):
    add: bool = True
    edit: bool = True
    delete: bool = True


class RoleIn(BaseModel):
    name: str = Field(min_length=2, max_length=30)
    modules: list[str]
    # Add/Edit/Delete ticks per module; a module left out keeps full rights on it.
    rights: dict[str, ActionRights] = {}


class ReportEmailIn(BaseModel):
    """Customised Reports → Email: which report to build, and who gets it."""
    name: str
    from_date: date_type
    to_date: date_type
    ledger: list[str] = []
    supplier: list[str] = []
    group: list[str] = []
    ff: list[str] = []
    to: list[str] = Field(min_length=1, max_length=5)
    message: str = Field("", max_length=1000)

    @field_validator("to")
    @classmethod
    def valid_recipients(cls, value: list[str]) -> list[str]:
        """Valid recipients."""
        out = [v.strip() for v in value if v.strip()]
        for v in out:
            if len(v) > 254 or not re.fullmatch(r"[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+", v):
                raise ValueError(f"'{v}' is not a valid email address")
        if not out:
            raise ValueError("Enter at least one email address")
        return out

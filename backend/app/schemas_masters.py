"""Pydantic models of the master screens: Company, Item, Group, Customer, Supplier and the simple masters.

frontend/src/components/masters/masterConfigs.js mirrors these field lists: change both together.
"""
from datetime import date as date_type
import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator


# ---------- Masters ----------
class Company(BaseModel):
    name: str
    email: str
    address: str
    address1: str = ""   # the desktop's Address / "." / ".." rows (MstComp Address1-3); `address` is them joined
    address2: str = ""
    address3: str = ""
    phone: str = ""
    fax: str = ""
    mobile: str = ""
    website: str = ""
    gstin: str = ""
    pan: str = ""
    cin: str = ""
    excise_phone: str = ""
    ksbcl_code: str = ""
    licence_type: str = ""
    state: str = ""
    fy_start: str
    fy_end: str
    extras: dict[str, object] = Field(default_factory=dict)   # MstComp columns the web has no field for (Doc Designer / database)
    map_embed: str = Field("", max_length=2000)   # the shop's Google Maps embed (an <iframe> or its link), shown as a frame

    @field_validator("map_embed")
    @classmethod
    def map_embed_link(cls, value: str) -> str:
        """An <iframe> pasted from Google Maps (Share → Embed a map) or its link; only the link is kept, and only Google Maps
        links are accepted, so the frame can't show another site."""
        import re as _re
        value = (value or "").strip()
        if not value:
            return ""
        m = _re.search(r'src\s*=\s*["\']([^"\']+)["\']', value)
        link = (m.group(1) if m else value).strip().replace("&amp;", "&")
        if not _re.match(r"^https://(www\.google\.com/maps|maps\.google\.com|www\.google\.co\.in/maps)(/|\?)", link):
            raise ValueError("Paste the Google Maps embed code (Share → Embed a map) or its https://www.google.com/maps/embed link")
        return link

    @field_validator("name")
    @classmethod
    def required_company_text(cls, value: str) -> str:
        """Required company text."""
        value = value.strip()
        if not value:
            raise ValueError("Company Name Should not be blank!!!")
        if len(value) > 250:   # frmMstComp.vsfCDET_SetupEditor: the name box holds 250
            raise ValueError("Company name can be at most 250 characters")
        return value

    @field_validator("address1", "address2", "address3", "email")
    @classmethod
    def company_text_length(cls, value: str) -> str:
        """Company text length."""
        value = (value or "").strip()
        if len(value) > 100:   # the address rows and the e-mail box hold 100
            raise ValueError("This company field can be at most 100 characters")
        return value

    @field_validator("email")
    @classmethod
    def valid_company_email(cls, value: str) -> str:
        """Valid company email."""
        value = value.strip()
        if value and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):   # frmMstComp.validateEmail; blank is allowed
            raise ValueError("EmailID is not valid!!")
        return value


class MasterRow(BaseModel):
    """Base of the master models. `authorised` is set by the server only (Master Approvals in Admin Master
    (Security)): False while a row waits for approval; whatever a client sends is ignored."""
    authorised: bool | None = None
    # Columns of the desktop table the web app has no typed field for (added in the database / Doc Designer):
    # {column: value}. Saved only into columns the table really has (sqlstore._fit), checked by schema_meta.
    extras: dict[str, object] = Field(default_factory=dict)


class Item(MasterRow):
    code: str
    name: str
    short_name: str = ""
    hsn_code: str = ""
    group: str = ""
    brand: str = ""
    liqtype: str = "IML"
    uom: str = "BTL"
    package: str = ""
    bottles_per_case: int = Field(12, ge=0, description="The exe accepts any number (blank saves 0)")
    mrp: float = Field(0.0, ge=0)
    # None when hidden from the caller (roles without cost access) or not sent: an edit then keeps the cost.
    purchase_rate: float | None = Field(None, ge=0)
    cgst_per: float = 0
    sgst_per: float = 0
    rol: float = 0   # the desktop allows decimals (e.g. ROQ 83.4)
    roq: float = 0
    qoh: float = 0
    active: bool = True
    non_stockable: bool = False   # MstItem.NonStkable: a service / non-stock item
    aliases: list[str] = Field(default_factory=list, description="Other names the item is found by (MstItemAlias)")


class ItemGroup(MasterRow):
    code: str
    name: str
    liquor: bool = True
    consider_for_loyalty: bool = True
    active: bool = True


class Uom(MasterRow):
    code: str
    name: str
    decimals: int = Field(0, ge=0, description="MstUOM.Decimals: whole numbers only (frmMstUOM)")
    active: bool = True


class Package(MasterRow):
    code: str
    litres_per_bottle: float   # above 0 on save (masters._clean); desktop rows may hold 0
    active: bool = True


def _simple_models() -> dict:
    """One request model per simple master described in master_specs.py (code, name, its extra columns, active)."""
    from pydantic import create_model
    from .master_specs import SPECS
    out = {}
    for sp in SPECS:
        fields = {"code": (str, ...), "name": (str, ...)}
        for f, _col, kind in sp["extras"]:
            fields[f] = (float, 0.0) if kind == "num" else (str, "")
        if not sp.get("plain"):
            fields["active"] = (bool, True)
        out[sp["path"]] = create_model("Master_" + sp["path"].replace("-", "_"), __base__=MasterRow, **fields)
    return out


SIMPLE_MODELS = _simple_models()


class Brand(MasterRow):
    code: str
    name: str
    active: bool = True


class Supplier(MasterRow):
    code: str
    name: str
    alias: str = Field("", description="Name used when exporting to Tally")
    address: str = ""
    city: str = ""
    pin: str = ""
    state: str = ""
    country: str = "INDIA"
    phone: str = ""
    gstin: str = ""
    currency: str = "Rupees"
    active: bool = True


class Customer(MasterRow):
    code: str
    name: str
    mobile: str = ""
    loyalty_card_no: str = ""
    send_sms: bool = False
    points: float = 0
    gstin: str = ""
    currency: str = ""   # a Currency Master code (MstCUR); mandatory in the desktop's Customer Master
    active: bool = True


class FinYear(BaseModel):
    start: str
    end: str
    active: bool = False


class CompanyOut(BaseModel):
    """The company profile as served: blank until the shop's database is loaded (no validation on the way out),
    plus the financial years from MstCompFinYear."""
    name: str = ""
    email: str = ""
    address: str = ""
    address1: str = ""
    address2: str = ""
    address3: str = ""
    phone: str = ""
    fax: str = ""
    mobile: str = ""
    website: str = ""
    gstin: str = ""
    pan: str = ""
    cin: str = ""
    excise_phone: str = ""
    ksbcl_code: str = ""
    licence_type: str = ""
    state: str = ""
    fy_start: str = ""
    fy_end: str = ""
    map_embed: str = ""
    extras: dict[str, object] = {}
    fin_years: list[FinYear] = []


class LedgerGroup(MasterRow):
    code: str
    name: str


class Ledger(MasterRow):
    code: str
    name: str
    group: str


class SalesCounter(MasterRow):
    code: str
    name: str
    system_name: str = ""
    prefix: str
    inactive: bool = False


class SalesPerson(MasterRow):
    code: str
    name: str
    mobile: str = ""
    active: bool = True


class PriceUpdate(BaseModel):
    group: str | None = None
    item_codes: list[str] | None = None
    column: Literal["mrp", "purchase_rate"] = "mrp"
    change_by: float = Field(description="Amount to add (negative to reduce)")


class PriceSetRow(BaseModel):
    item_code: str
    values: dict[str, float] = Field(description="Rate column key -> its new value (the keys GET /masters/items/rate-columns gives)")


class PriceSet(BaseModel):
    """The new rates themselves (the desktop's Update to DB): for each item, the new value of each chosen rate column."""
    rows: list[PriceSetRow] = Field(min_length=1, max_length=5000)


class ItemBrandRow(BaseModel):
    item_code: str = Field(max_length=60)
    brand: str = Field("", max_length=40, description="Brand code; empty unlinks the item")


class ItemBrandIn(BaseModel):
    """Item Vs Brand (legacy frmUtlItemVsBrand): link items to brands."""
    assignments: list[ItemBrandRow] = Field(min_length=1, max_length=5000)


class BulkItemUpdate(BaseModel):
    """Bulk Master Update (legacy frmUtlBulkUpdate): set one Item Master field to one value on many items."""
    item_codes: list[str] = Field(min_length=1, max_length=5000)
    field: Literal["hsn_code", "brand", "liqtype", "bottles_per_case", "mrp", "purchase_rate", "rol", "roq"]
    value: str | float | int

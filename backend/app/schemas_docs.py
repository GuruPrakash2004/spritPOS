"""Pydantic request bodies of the transactions (sales, purchase, returns, expense, stock) and sign-in."""
from datetime import date as date_type
import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


# ---------- Transactions ----------
# Request bodies only (never response models), so their limits can't break a list of existing data.
MAX_LINES = 500


class Line(BaseModel):
    item_code: str
    cases: int = Field(0, ge=0, le=100_000)
    bottles: int = Field(0, ge=0, le=1_000_000)
    rate: float | None = Field(None, ge=0, description="Defaults to MRP (sales) or purchase rate (purchase)")
    cgst_per: float | None = Field(None, ge=0, le=100, description="Purchase Bill: CGST % typed on the line (else Item Master's)")
    sgst_per: float | None = Field(None, ge=0, le=100, description="Purchase Bill: SGST % typed on the line (else Item Master's)")
    cess_per: float | None = Field(None, ge=0, le=1000, description="Purchase Bill: Cess % (else Item Master's)")
    cess_rate: float | None = Field(None, ge=0, le=100_000, description="Purchase Bill: comp. cess per bottle (else Item Master's)")
    extras: dict[str, object] = Field(default_factory=dict, description="Line columns added in the Doc Designer")


class PurchaseIndentIn(BaseModel):
    date: date_type
    supplier: str = "KSBCL"
    lines: list[Line] = Field(min_length=1, max_length=MAX_LINES)
    other: float = Field(0, ge=-10_000_000, le=10_000_000, description="Other Amount (TrnHdrPI.OTHAMT)")
    remarks: str = Field("", max_length=500)
    extras: dict[str, object] = Field(default_factory=dict, description="Header columns the database / Doc Designer added")


class PurchaseBillIn(BaseModel):
    date: date_type
    supplier: str = "KSBCL"
    supplier_inv_no: str = ""
    supplier_inv_date: date_type | None = Field(None, description="Left blank, the bill date is used")
    supplier_inv_value: float = Field(0, ge=0)
    purchase_type: Literal["Purchase", "Purchase Return", "Stock Transfer In", "Stock Transfer", "Stock Addition"] = "Purchase"
    copy_from_indent: str | None = Field(None, description="Indent doc no; its lines are used when `lines` is empty")
    opening: bool = Field(False, description="An opening-stock bill from Update Item Stock: numbered in the OP series (26OP00001), no GST on its lines")
    lines: list[Line] = Field([], max_length=MAX_LINES)
    tcs: float = Field(0, ge=0)
    cess: float = Field(0, ge=0)
    other: float = Field(0, ge=-10_000_000, le=10_000_000, description="The desktop's Other Amount (OTHAMT), added to the total; may be negative")
    remarks: str = Field("", max_length=500)
    extras: dict[str, object] = Field(default_factory=dict, description="Header columns the database / Doc Designer added")

    @model_validator(mode="after")
    def _default_inv_date(self):
        """A blank supplier invoice date becomes the bill date."""
        self.supplier_inv_date = self.supplier_inv_date or self.date
        return self


class Payment(BaseModel):
    cash: float = Field(0, ge=0)
    card: float = Field(0, ge=0)
    upi: float = Field(0, ge=0)
    credit: float = Field(0, ge=0)


class BillDenom(BaseModel):
    """One row of the cash counted for a bill (the desktop's TrnDtlSINVDenom): note/coin value and how many."""
    cur: str = Field(max_length=20)
    nos: int = Field(ge=0, le=100000)


class SalesInvoiceIn(BaseModel):
    date: date_type
    counter: str
    customer: str = "CASH"
    salesperson: str | None = None
    payment_type: Literal["CASH", "CARD", "UPI", "SPLIT", "CREDIT"] = "CASH"
    lines: list[Line] = Field(min_length=1, max_length=MAX_LINES)
    discount: float = Field(0, ge=0)
    collected: float | None = Field(None, ge=0, description="Cash tendered; used to work out payback/shortage")
    redeem_points: float = Field(0, ge=0)
    payment: Payment | None = None
    hold: bool = False
    denominations: list[BillDenom] = Field(default_factory=list, max_length=40, description="Notes and coins counted for the cash tendered")
    extras: dict[str, object] = Field(default_factory=dict, description="Header columns the database / Doc Designer added")


class SalesReturnIn(BaseModel):
    date: date_type
    against_invoice: str | None = None
    customer: str = "CASH"
    counter: str | None = Field(None, description="Sales counter code (TrnHdrSR.SCID)")
    salesperson: str | None = Field(None, description="Sales person (TrnHdrSR.SPID)")
    lines: list[Line] = Field(min_length=1, max_length=MAX_LINES)
    remarks: str = Field("", max_length=500)
    extras: dict[str, object] = Field(default_factory=dict, description="Header columns the database / Doc Designer added")


class ExpenseLine(BaseModel):
    ledger: str
    amount: float = Field(gt=0)
    narration: str = ""


class ExpenseOpeningIn(BaseModel):
    date: date_type
    amount: float = Field(ge=0, le=100_000_000)


class ExpenseIn(BaseModel):
    date: date_type
    paid_from: Literal["CASH", "BANK"] = "CASH"
    lines: list[ExpenseLine] = Field(min_length=1, max_length=MAX_LINES)
    extras: dict[str, object] = Field(default_factory=dict, description="Header columns the Doc Designer added")


class StockDeductionIn(BaseModel):
    date: date_type
    reason: Literal["Breakage", "Leakage", "Sample", "Other"] = "Breakage"
    lines: list[Line] = Field(min_length=1, max_length=MAX_LINES)
    remarks: str = Field("", max_length=500)
    extras: dict[str, object] = Field(default_factory=dict, description="Header columns the database / Doc Designer added")


class ClosingStockLine(BaseModel):
    item_code: str
    closing_qty: float = Field(ge=0)


class ClosingStockIn(BaseModel):
    as_on: date_type
    lines: list[ClosingStockLine] = Field(min_length=1, max_length=5000)


class GenerateInvoiceIn(BaseModel):
    counter: str
    salesperson: str | None = None


# Password fields arrive encrypted from the browser ("enc:v1:...", app/secure_fields.py), hence the length.
class LoginIn(BaseModel):
    user: str = Field(max_length=50)
    password: str = Field(max_length=1000)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(max_length=1000)
    new_password: str = Field(max_length=1000)


class CancelIn(BaseModel):
    remarks: str = Field(min_length=3, description="Reason for cancelling (mandatory in legacy)")

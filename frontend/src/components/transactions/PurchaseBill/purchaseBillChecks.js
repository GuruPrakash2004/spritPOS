// Pure helpers of the Purchase Bill save: the first problem that stops a save (shown in the snackbar, in the
// same order as before) and the request body that is sent. No state here: the component passes the values in.

import { money } from './purchaseBillData';

/**
 * The first reason the bill can't be saved, or null when it can.
 * checkExtras() is the additional-details check; it is called only once the other checks pass (it marks red boxes).
 * @param {object} input the bill's values (see saveBill in index.jsx)
 * @returns {string|null} the message for the snackbar
 */
export function billProblem({ filled, billDate, supplier, invNo, invDate, checkPbValue, balanced, balance, remarks, remarksRequired, remarksLabel, checkExtras }) {
  if (!billDate) return 'Enter the bill date.';
  if (!supplier.trim()) return 'Select a supplier.';
  if (!invNo.trim() || !invDate) return 'Enter the supplier Inv No and Inv Date.';
  if (!filled.length) return 'Add at least one item.';
  if (filled.some(r => !r.qty || !r.rate)) return 'Every item needs a PB Qty and PB Rate.';
  if (checkPbValue && !balanced) return `PB value differs from Inv Value by ₹ ${money(Math.abs(balance))}.`;
  if (filled.some(r => r.stock === null)) return 'Pick every item with Add Item so it has an item code.';
  if (remarksRequired && !remarks.trim()) return `Enter the ${remarksLabel}.`;
  if (!checkExtras()) return 'Fill the additional details marked in red.';
  return null;
}

/**
 * The body POST / PUT sends for a purchase bill.
 * @param {object} input the bill's values; `extras` is undefined when the bill has no extra columns
 * @returns {object} the request body
 */
export function billBody({ filled, editing, allowEditDate, pbDate, today, supplier, invNo, invDate, invValue, purchaseType, remarks, totals, opening, extras }) {
  return {
    date: editing || allowEditDate ? pbDate : today(), supplier, supplier_inv_no: invNo, supplier_inv_date: invDate, supplier_inv_value: Number(invValue) || 0,
    purchase_type: purchaseType, remarks, tcs: totals.tcs, cess: totals.cess + totals.compCess, ...(opening && !editing ? { opening: true } : {}),
    lines: filled.map(r => ({ item_code: r.code, bottles: r.qty, rate: r.rate })),
    ...(extras !== undefined ? { extras } : {}),
  };
}

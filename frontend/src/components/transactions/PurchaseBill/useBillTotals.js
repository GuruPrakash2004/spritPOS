// Derived figures of the Purchase Bill: the lines with the designer's formula amounts, the bill totals, the balance
// against the supplier's invoice value, and the flags that say whether the bill is ready for items / can be saved.
// Nothing here stores state: every value is worked out from the bill's own values.

import { useMemo } from 'react';
import { formulaAmounts } from '../../../lib/billMaths';
import { STOCK_ITEMS, stockIndex } from '../../../data/stockData';
import { amt, cessOf, cgstOf, compCessOf, isFilled, sgstOf, today } from './purchaseBillData';

/**
 * @param {object} input the bill's values and the designer's screen definition
 * @returns {{ priced: object[], totals: object, balance: number, balanced: boolean, billDate: string, ready: boolean, gridEditable: boolean, boxed: string }}
 */
export function useBillTotals({ rows, screen, opening, editing, view, tcsAmt, otherAmt, invValue, supplier, pbDate, allowEditDate }) {
  // The rows with the designer's formula figures (amount, CGST, SGST) laid over them; the totals and the figure cells read these, the
  // inputs read the rows themselves.
  const priced = useMemo(() => {
    const asked = rows.map(r => ({ item_code: r.code, qty: r.qty, rate: r.rate, cases: 0, bottles: r.qty, cgst_per: opening ? 0 : r.cgstPct, sgst_per: opening ? 0 : r.sgstPct }));
    /** Item of. */
    const itemOf = (code) => { const it = STOCK_ITEMS[stockIndex(code)]; return it && { cgst_per: opening ? 0 : it.cgstPct, sgst_per: opening ? 0 : it.sgstPct, mrp: it.rate, bottles_per_case: it.bottlesPerCase }; };
    return formulaAmounts('purchase_bill', screen, asked, itemOf).map((f, i) => ({ ...rows[i], fAmount: f.amount, fCgst: f.cgst, fSgst: f.sgst }));
  }, [rows, screen, opening]);

  const totals = useMemo(() => {
    const filled = priced.filter(isFilled);
    const basic = filled.reduce((acc, r) => acc + amt(r), 0);
    // TCS is typed as an amount (default 0), kept to paise.
    const tcs = Math.max(0, Math.round((Number(tcsAmt) || 0) * 100) / 100);
    // Other Amount (the desktop's OTHAMT): typed, may be negative.
    const other = Math.round((Number(otherAmt) || 0) * 100) / 100;
    const cgst = filled.reduce((acc, r) => acc + cgstOf(r), 0);
    const sgst = filled.reduce((acc, r) => acc + sgstOf(r), 0);
    const cess = filled.reduce((acc, r) => acc + cessOf(r), 0);
    const compCess = filled.reduce((acc, r) => acc + compCessOf(r), 0);
    // No round-off: the desktop's purchase bill total is TOT + OTHAMT with the paise kept (frmTrnPBM designer GRNDTOT).
    const net = Math.round((basic + tcs + cgst + sgst + cess + compCess + other) * 100) / 100;   // paise kept, as the desktop stores it
    const qty = filled.reduce((acc, r) => acc + r.qty, 0);
    return { basic, tcs, cgst, sgst, cess, compCess, other, net, qty, items: filled.length };
  }, [priced, tcsAmt, otherAmt]);

  const balance = (Number(invValue) || 0) - totals.net;
  const balanced = invValue !== '' && Math.abs(balance) < 0.005;
  // As in the desktop, items can only be entered once the supplier and the PB (invoice) value are in.
  // The bill date and supplier are mandatory too; the supplier invoice no. / date are optional.
  const billDate = allowEditDate ? pbDate : today();
  const ready = billDate !== '' && supplier.trim() !== '' && Number(invValue) > 0;
  // The exe (frmTrnPBM) lets the grid be edited in Add and Modify mode (vsfDet_BeforeEdit): only ADDING an item (F4) needs a balance, i.e. the invoice value
  // ("Please change the invoice value.... Balance is going negative/empty..."), and saving needs the balance to be nil (CheckPBValue). So the lines that are
  // already on the bill (Update Item Stock's draft, or a saved bill opened to change) can be edited at once, before the invoice value is typed.
  const gridEditable = ready || opening || !!editing;
  // On a bill being changed (the draft or a saved bill) the boxes show as boxes, so it is plain that they can be typed in.
  const boxed = (!view && (opening || !!editing)) ? 'border-stone-300 bg-white dark:border-[#3A3A3A] dark:bg-[#1A1A1A]' : '';

  return { priced, totals, balance, balanced, billDate, ready, gridEditable, boxed };
}

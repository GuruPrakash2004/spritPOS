// A sales bill line's money figures, shared by the Sales Invoice screen and its item grid.
// A line's amount / CGST / SGST come from the designer's formulas when it has them (`fAmount`, `fCgst`, `fSgst`),
// else from qty x MRP and the item's GST %, worked out on the line's amount as the backend does.

/** Two decimals, as shown on a bill. */
export const money = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** The line before discount and tax. */
export const gross = (l) => l.fAmount ?? l.qty * l.rate;
/** The line's discount. */
export const discAmt = (l) => (gross(l) * l.discPct) / 100;
/** Rounded to paise. */
const round2 = (n) => Math.round(n * 100) / 100;
/** The line's CGST. */
export const cgstAmt = (l) => l.fCgst ?? round2(round2(gross(l)) * (l.cgstPct ?? 0) / 100);
/** The line's SGST. */
export const sgstAmt = (l) => l.fSgst ?? round2(round2(gross(l)) * (l.sgstPct ?? 0) / 100);
/** The line with discount and tax. */
export const itemAmt = (l) => gross(l) - discAmt(l) + cgstAmt(l) + sgstAmt(l);

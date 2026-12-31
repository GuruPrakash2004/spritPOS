// The Sales Invoice grid's own columns, before the Doc Designer lays its captions, order and flags over them.

// The bill grid's columns in the desktop's order (id, caption, field-tone code, starting width in px). The user can drag
// a header's right edge to resize; the widths are remembered on this computer (hooks/useGridWidths.js).
export const GRID_COLS = [
  ['sl', 'Sl No', null, 64], ['item', 'Item', null, 240], ['qoh', 'QOH', null, 58], ['qty', 'Qty', 'SINVQTY', 70],
  ['rate', 'MRP', 'SINVRATE', 84], ['discPct', 'Disc.%', 'DISCPER', 66], ['disc', 'Disc.Amt', 'DISCAMT', 80],
  ['amount', 'Amount', 'SINVAMT', 92], ['total', 'Total Item Amt', null, 112], ['cgstPct', 'CGST%', 'CGSTPER', 70],
  ['cgst', 'CGST Amt', 'CGSTAMT', 86], ['sgstPct', 'SGST%', 'SGSTPER', 70], ['sgst', 'SGST Amt', 'SGSTAMT', 86],
  ['cessPct', 'Cess%', 'CESSPER', 66], ['cess', 'Cess Amt', 'CESSAMT', 80], ['compCess', 'Comp.Cess', 'COMPCESSAMT', 86],
  ['itemAmt', 'Item Amt', 'ITEMAMT', 104],
];
export const GRID_DEFAULTS = Object.fromEntries(GRID_COLS.map(([id, , , w]) => [id, w]));
// Columns the bill can't work without (the designer may rename or reorder them, never hide them); Qty can't be locked either.
export const GRID_KEEP = new Set(['sl', 'item', 'qty', 'rate', 'lock:qty']);

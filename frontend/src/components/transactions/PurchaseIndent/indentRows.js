// The Purchase Indent's lines and grid columns: what a blank line holds, how a saved document becomes lines, and what is sent.

import { lineBody } from '../../../lib/lineExtras';

/** The grid's columns in the desktop's order: [id, caption, Doc Designer column, width]. */
export const GRID_COLS = [
  ['no', 'Sl No', null, 'w-16'], ['code', 'Item Code', null, 'w-36'], ['name', 'Item Name', null, 'min-w-64'],
  ['cases', 'Number Of Cases', 'NOOFCASES', 'w-28'], ['bottles', 'Number Of Bottles', 'NOOFBOTTLES', 'w-28'], ['qty', 'PI Qty', 'PIQTY', 'w-20'],
  ['rate', 'PI Rate', 'PIRATE', 'w-28'], ['amount', 'PI Amt', 'PIAMT', 'w-28'], ['net', 'Net Amount', 'NETAMT', 'w-28'], ['mrp', 'MRP', 'MRP', 'w-24'],
];
/** Columns a line can't be entered without (the designer may rename or move them, never hide them). */
export const GRID_KEEP = new Set(['no', 'code', 'name', 'cases', 'bottles', 'rate']);

let last = 0;
/** A line, blank unless `over` says otherwise. */
export const newRow = (over = {}) => ({ uid: ++last, item_code: '', code: '', name: '', cases: 0, bottles: 0, rate: 0, ...over });

/** The line of a picked item, at the item's purchase rate. */
export const itemRow = (item, over = {}) => newRow({ item_code: item.code, code: item.code, name: item.name, rate: item.purchase_rate ?? 0, ...over });

/** A saved document's lines as grid rows. */
export const rowsOf = (doc) => (doc.lines ?? []).map(l => newRow({
  item_code: l.item_code, code: l.item_code, name: l.item_name ?? l.item_code, cases: l.cases ?? 0, bottles: l.bottles ?? l.qty, rate: l.rate ?? 0, extras: l.extras,
}));

/** Total bottles of a line. */
export const rowQty = (row, item) => row.cases * (item?.bottles_per_case ?? 0) + row.bottles;

/** The lines as the save sends them, with the designer's added columns. */
export const sentLines = (rows, added) => rows.map(r => ({ item_code: r.item_code, cases: r.cases, bottles: r.bottles, rate: r.rate, ...lineBody(added, r) }));

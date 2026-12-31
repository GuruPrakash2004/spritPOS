/**
 * purchaseBillConfig.js: HEADER_KEEP, HEADER_TYPED, GRID_KEEP, TAX_COLS, GRID_COLS. Moved out of index.jsx to keep it under 500 lines.
 */
// The line grid's columns in the desktop's order: [id, caption, Doc Designer column code | null, header width classes]. The designer's Detail
// rows of TrnHdrPB give each coded column's caption, order, hidden and read-only state (lib/billGrid.js); # / Item code / Item name / Qty /
// Rate are never hidden, and Qty never locked, because the bill can't be entered without them.
export const GRID_COLS = [
  ['no', '#', null, 'w-20 pl-2'], ['code', 'Item code', null, 'w-28'], ['name', 'Item name', null, 'min-w-72'], ['qoh', 'In stock', null, 'w-16 text-right'],
  ['qty', 'Qty', 'PBQTY', 'w-20 text-right'], ['rate', 'Rate', 'PBRATE', 'w-24 text-right'], ['amount', 'Amount', 'PBAMT', 'w-28 text-right'],
  ['cgstPct', 'CGST %', 'CGSTPER', 'w-16 text-right'], ['cgst', 'CGST amt', 'CGSTAMT', 'w-24 text-right'],
  ['sgstPct', 'SGST %', 'SGSTPER', 'w-16 text-right'], ['sgst', 'SGST amt', 'SGSTAMT', 'w-24 text-right'],
  ['cessPct', 'Cess %', 'CESSPER', 'w-16 text-right'], ['cess', 'Cess amt', 'CESSAMT', 'w-24 text-right'],
  ['compCess', 'Comp. cess', 'COMPCESS', 'w-24 text-right'], ['gst', 'GST amt', 'TOTGSTAMT', 'w-24 text-right'],
  ['net', 'Net amount', 'NETAMT', 'w-28 text-right'], ['mrp', 'MRP', 'MRP', 'w-24 pr-4 text-right'],
];

export const TAX_COLS = new Set(['cgstPct', 'cgst', 'sgstPct', 'sgst', 'cessPct', 'cess', 'compCess', 'gst', 'net', 'mrp']);   // hidden by the grid's "tax columns" toggle

export const GRID_KEEP = new Set(['no', 'code', 'name', 'qty', 'rate', 'lock:qty']);

// The header boxes, with the designer's caption / mandatory / read-only / hidden laid over them (TrnHdrPB rows). Bill date, supplier and invoice value are
// what the bill can't be saved without, so the designer may rename them but never hide them.
export const HEADER_TYPED = [
  { key: 'date', label: 'Bill date' }, { key: 'supplier', label: 'Supplier' }, { key: 'supplier_inv_no', label: 'Supplier invoice no.' },
  { key: 'supplier_inv_date', label: 'Invoice date' }, { key: 'supplier_inv_value', label: 'Invoice value (₹)' },
  { key: 'purchase_type', label: 'Purchase type' }, { key: 'remarks', label: 'Remarks' },
];

/** Header boxes that are never mandatory, whatever the Doc Designer says. */
export const OPTIONAL_HEADS = new Set(['supplier_inv_no', 'supplier_inv_date']);
export const HEADER_KEEP = new Set(['date', 'supplier', 'supplier_inv_value']);

// The designer's Amount In Words column: the screen shows it worked out under Notes, and the server stores its formula.
export const NOT_AN_EXTRA = /amount\s*_?in\s*_?wo?rds|amtinwo?rds/i;

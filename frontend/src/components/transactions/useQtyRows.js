// The lines of a document entered by item and quantity (Sales Return, Quotation): add, change, remove, and put the cursor on a new one.

import { useEffect, useRef, useState } from 'react';
import { useConfirm } from '../common/ConfirmDialog';

let last = 0;
/** A line, blank unless `over` says otherwise. An empty rate means the item's own. */
export const qtyRow = (over = {}) => ({ uid: ++last, item_code: '', code: '', name: '', qty: '', rate: '', ...over });

/** A saved document's lines as grid rows. */
export const qtyRowsOf = (lines = []) => lines.map(l => qtyRow({
  item_code: l.item_code, code: l.item_code, name: l.item_name ?? l.item_code, qty: String(l.qty), rate: String(l.rate ?? ''), extras: l.extras,
}));

/** Holds the rows of an entry grid. */
export function useQtyRows() {
  const [rows, setRows] = useState([]);
  const { confirm, dialog } = useConfirm();
  const focus = useRef('');
  useEffect(() => {
    if (focus.current) document.querySelector(focus.current)?.focus();
    focus.current = '';
  });
  /** Change one line. */
  const change = (uid, patch) => setRows(cur => cur.map(r => (r.uid === uid ? { ...r, ...patch } : r)));
  /** Remove a line, asking first when it holds an item. */
  const remove = async (row) => {
    if (row.item_code && !(await confirm(`Are you sure you want to delete the item '${row.name}'?`))) return;
    setRows(cur => cur.filter(r => r.uid !== row.uid));
  };
  /** Add a line; the cursor goes to its `box` ("code" or "qty"). */
  const push = (row, box = 'code') => { focus.current = `[data-qty-${box}="${row.uid}"]`; setRows(cur => [...cur, row]); };
  return { rows, setRows, change, remove, push, confirm, dialog };
}

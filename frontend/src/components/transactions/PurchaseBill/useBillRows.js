// The Purchase Bill's lines and what can be done with them: type an item, add / copy / move / delete rows, refresh stock on
// hand, copy from a Purchase Indent, load reorder items and put a picked item on the bill.

import { useState } from 'react';
import { toastStore } from '../../common/toastStore';
import { errorText } from '../../../lib/api';
import { loadStockItems, STOCK_ITEMS } from '../../../data/stockData';
import { blankRow, cloneRow, isFilled, stockRow } from './purchaseBillData';

/** Use the bill's rows. `confirm` asks before a filled row goes; `setToast` reports what happened. */
export function useBillRows({ confirm, setToast }) {
  const [rows, setRows] = useState(() => [blankRow()]);
  const [selectedUid, setSelectedUid] = useState(() => rows[rows.length - 1].uid);
  const selectedIndex = rows.findIndex(r => r.uid === selectedUid);
  const selectedRow = rows[selectedIndex];

  /** Update row. */
  const updateRow = (uid, patch) => setRows(rows.map(r => (r.uid === uid ? { ...r, ...patch } : r)));

  // Typing an item code or name that matches stock fills in the rest of the row.
  /** Set item. */
  const setItem = (uid, key, value) => {
    const term = value.trim().toLowerCase();
    const stock = STOCK_ITEMS.findIndex(item => item.active && (key === 'code' ? item.code.toLowerCase() === term : `${item.name} ${item.pkg}`.toLowerCase() === term));
    if (stock === -1) return updateRow(uid, { [key === 'code' ? 'name' : 'code']: '', [key]: value, stock: null });   // never one item's code beside another's name
    const filled = stockRow(stock, 0);
    const current = rows.find(r => r.uid === uid);
    updateRow(uid, {
      stock, code: filled.code, name: filled.name, qoh: filled.qoh, rate: filled.rate, cgstPct: filled.cgstPct, sgstPct: filled.sgstPct, cessPct: filled.cessPct, cessRate: filled.cessRate,
      qty: current?.qty || 1,
    });
  };

  /** Add rows. */
  const addRows = (count) => {
    const added = Array.from({ length: count }, blankRow);
    setRows([...rows, ...added]);
    setSelectedUid(added[0].uid);
  };

  /** Drops the rows with nothing on them (one blank row always stays). */
  const removeBlankRows = () => { const kept = rows.filter(isFilled); setRows(kept.length ? kept : [blankRow()]); };

  // A row with an item on it asks first (as the desktop's "Item deletion" box does); a blank row goes without asking.
  /** Sure. */
  const sure = async (row) => !isFilled(row) || confirm(`Are you sure you want to delete the item '${row.name || row.code}'?`);

  /** Delete row by uid. */
  const deleteRowByUid = async (uid) => {
    const row = rows.find(r => r.uid === uid);
    if (row && !(await sure(row))) return;
    setRows(cur => { const next = cur.filter(r => r.uid !== uid); return next.length ? next : [blankRow()]; });
  };

  /** Delete the selected row. */
  const deleteRow = async () => {
    if (!selectedRow || !(await sure(selectedRow))) return;
    const next = rows.filter(r => r.uid !== selectedUid);
    const safe = next.length ? next : [blankRow()];
    setRows(safe);
    setSelectedUid(safe[Math.min(selectedIndex, safe.length - 1)].uid);
  };

  /** Move row. */
  const moveRow = (direction) => {
    const target = selectedIndex + direction;
    if (selectedIndex === -1 || target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[selectedIndex], next[target]] = [next[target], next[selectedIndex]];
    setRows(next);
  };

  /** Copy row. */
  const copyRow = () => {
    if (!selectedRow) return;
    const copy = cloneRow(selectedRow);
    const next = [...rows];
    next.splice(selectedIndex + 1, 0, copy);
    setRows(next);
    setSelectedUid(copy.uid);
  };

  // Reload stock from the server, then copy each row's current QOH into the grid (a typed GST % stays).
  /** Refresh qoh. */
  const refreshQoh = async () => {
    if (!(await toastStore.defer('refresh', 'QOH will be refreshed from current stock when this closes.', 'Refresh cancelled.'))) return;
    loadStockItems()
      .then(items => {
        setRows(current => current.map(r => (r.stock === null ? r : {
          ...r, qoh: items[r.stock].clQty,
        })));
        setToast({ kind: 'ok', text: 'QOH refreshed from current stock.' });
      })
      .catch(e => setToast({ kind: 'error', text: errorText(e) }));
  };

  /** Puts a Purchase Indent's lines on the bill; true when at least one was copied. */
  const copyFromIndent = (indent) => {
    const kept = rows.filter(isFilled);
    const added = indent.lines
      .map(l => ({ stock: STOCK_ITEMS.findIndex(i => i.code === l.item_code), qty: l.qty, rate: l.rate, extras: l.extras }))
      .filter(l => l.stock !== -1)
      .map(l => ({ ...stockRow(l.stock, l.qty), rate: l.rate, extras: l.extras }));
    if (!added.length) { setToast({ kind: 'error', text: `Indent ${indent.doc_no} has no items to copy.` }); return false; }
    setRows([...kept, ...added]);
    setSelectedUid(added[0].uid);
    setToast({ kind: 'ok', text: `Copied ${added.length} items from indent ${indent.doc_no}.` });
    return true;
  };

  // Load reorder items (the desktop's getROLItems): every active liquor item whose stock is below its reorder level goes onto the bill,
  // for the reorder quantity (or what is needed to reach the level).
  /** Load reorder items. */
  const loadReorderItems = () => {
    const kept = rows.filter(isFilled);
    const have = new Set(kept.map(r => r.stock));
    const added = STOCK_ITEMS
      .map((it, stock) => ({ it, stock }))
      .filter(({ it, stock }) => it.active && it.cat !== 'Others' && it.rol > 0 && it.clQty < it.rol && !have.has(stock))
      .map(({ it, stock }) => stockRow(stock, it.roq > 0 ? it.roq : Math.ceil(it.rol - it.clQty)));
    if (!added.length) return setToast({ kind: 'ok', text: 'No item is below its reorder level.' });
    setRows([...kept, ...added]);
    setSelectedUid(added[0].uid);
    setToast({ kind: 'ok', text: `Added ${added.length} item${added.length === 1 ? '' : 's'} below the reorder level.` });
  };

  /** A picked item goes into the selected empty row, or a new one; returns the row's position. */
  const putItem = ({ stock, qty, rate }) => {
    const row = { ...stockRow(stock, qty), rate };
    if (selectedRow && !isFilled(selectedRow)) {
      updateRow(selectedUid, { stock, code: row.code, name: row.name, qoh: row.qoh, rate, qty, cgstPct: row.cgstPct, sgstPct: row.sgstPct, cessPct: row.cessPct, cessRate: row.cessRate });
      return selectedIndex;
    }
    setRows([...rows, row]);
    setSelectedUid(row.uid);
    return rows.length;
  };

  return {
    rows, setRows, selectedUid, setSelectedUid, selectedIndex, selectedRow, updateRow, setItem, addRows, removeBlankRows,
    deleteRowByUid, deleteRow, moveRow, copyRow, refreshQoh, copyFromIndent, loadReorderItems, putItem,
  };
}

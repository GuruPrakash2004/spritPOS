// The Purchase Bill's line items card: title with the live counts and Add item, the row toolbar, the grid (columns,
// captions and colours from the Doc Designer) and the selected row's note underneath.

import { Fragment, useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowDownCircle, ArrowUpCircle, ChevronDown, Copy, FileInput, Info, Paperclip, PlusCircle, RefreshCw, Search, Settings2, Trash2, XCircle,
} from 'lucide-react';
import { fieldTone, ghostButton, primaryButton, sectionTitle, tableHead } from '../../../lib/styles';
import DropdownMenu, { menuItem } from '../../common/DropdownMenu';
import NumberCell from './NumberCell';
import ItemCell from './ItemCell';
import { LineExtraCells, LineExtraHeads } from '../LineExtraCells';
import { workedLines } from '../../../lib/lineExtras';
import { useColumnTone } from '../../../hooks/useColumnTone';
import { GRID_OUTLINE, useResizableTable } from '../../../hooks/useResizableTable';
import { applyGridDefinition } from '../../../lib/billGrid';
import { cn } from '../../../lib/utils';
import { STOCK_ITEMS } from '../../../data/stockData';
import { enterMovesNext } from '../../../lib/keys';
import { amt, cell, cessOf, cgstOf, compCessOf, headCell, iconButton, infoBar, isFilled, money, panel, sgstOf } from './purchaseBillData';
import { GRID_COLS, GRID_KEEP, TAX_COLS } from './purchaseBillConfig';

const sep = <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />;

/** One live count beside the grid's title. */
const Count = ({ label, value }) => (
  <span className="whitespace-nowrap rounded-full border border-line bg-subtle/60 px-2.5 py-0.5 text-[11px] text-stone-600 dark:text-stone-300">
    <span>{label}: </span><strong className="tabular-nums text-stone-900 dark:text-stone-50">{value}</strong>
  </span>
);

/** Renders the line items card. `lines` is useBillRows(); `added` are the designer's extra line columns. */
export default function BillLines({
  lines, screen, opening, added, priced, totals, gridEditable, boxed, ready, note, allowCopyFrom, onAddItem, onLookup, onCopyFrom, attachments, setAttachments,
}) {
  const { rows, selectedUid, setSelectedUid, selectedIndex, selectedRow, updateRow, setItem, addRows } = lines;
  const [showTaxColumns, setShowTaxColumns] = useState(true);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef(null);
  const closeAddMenu = useCallback(() => setAddMenuOpen(false), []);
  const fileInput = useRef(null);
  const { ref: gridRef, onMouseDown: gridDown, onDoubleClick: gridDouble } = useResizableTable('purchase-bill');   // stretchable columns, remembered on this computer
  const tone = useColumnTone('TrnHdrPB');   // red = mandatory, blue = read-only, from the Doc Designer
  const gridCols = useMemo(() => applyGridDefinition(GRID_COLS, screen, GRID_KEEP).filter(c => showTaxColumns || !TAX_COLS.has(c.id)), [screen, showTaxColumns]);
  const worked = workedLines(screen, rows, r => ({ mrp: STOCK_ITEMS[r.stock]?.rate, cgst_per: r.cgstPct, sgst_per: r.sgstPct }));
  /** Col of. */
  const colOf = (id) => gridCols.find(c => c.id === id);

  /** Number cell. */
  const numberCell = (row, key, label, extra = '', off = false) => colOf(key)?.locked   // blue (read-only) columns are plain figures, never a box
    ? <span className={cn('block px-1.5 py-1 text-right', extra)}>{isFilled(row) ? row[key] || 0 : ''}</span>
    : <NumberCell value={row[key]} whole={key === 'qty'} disabled={!gridEditable || off}
    onChange={v => updateRow(row.uid, { [key]: v })} className={cn(cell, 'text-right', boxed, extra)} label={`${label} row ${rows.indexOf(row) + 1}`} />;

  /** Runs one of the Add menu's choices and closes the menu. */
  const fromMenu = (action) => () => { action(); setAddMenuOpen(false); };

  return (
    <section aria-label="Line items" className={`${panel} flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden`} onKeyDown={e => enterMovesNext(e, () => addRows(1))}>
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
        <h2 className={sectionTitle}>Purchase bill line items</h2>
        <Count label="Items" value={totals.items} />
        <Count label="Total qty" value={totals.qty} />
        <Count label="Gross" value={`₹ ${money(totals.basic)}`} />
        <Count label="Net" value={`₹ ${money(totals.net)}`} />
        <div className="ml-auto flex items-center gap-1">
          {allowCopyFrom && <button onClick={onCopyFrom} className={ghostButton} title="Copy lines from a Purchase Indent"><FileInput size={14} />Copy from indent</button>}
          <button onClick={lines.loadReorderItems} className={ghostButton} title="Add the items that are below their reorder level">Load reorder items</button>
          <button onClick={onAddItem} className={primaryButton}><PlusCircle size={14} />Add item</button>
          <button onClick={() => setShowTaxColumns(!showTaxColumns)} className={`${iconButton} ${showTaxColumns ? '' : '!text-accent'}`} title={showTaxColumns ? 'Hide tax columns' : 'Show tax columns'} aria-label="Toggle tax columns" aria-pressed={!showTaxColumns}><Settings2 size={16} /></button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-y border-line px-3 py-0.5">
        <div className="relative flex items-center">
          <button onClick={() => addRows(1)} className={iconButton} title="Add blank row (Alt+A)" aria-label="Add blank row"><PlusCircle size={16} /></button>
          <button ref={addMenuRef} onClick={() => setAddMenuOpen(!addMenuOpen)} className={`${iconButton} w-6`} aria-label="More add options" aria-expanded={addMenuOpen} aria-haspopup="menu"><ChevronDown size={14} /></button>
          <DropdownMenu anchorRef={addMenuRef} open={addMenuOpen} onClose={closeAddMenu} align="start" width={192}>
            <button role="menuitem" onClick={fromMenu(() => addRows(1))} className={menuItem}>Add single item</button>
            <button role="menuitem" onClick={fromMenu(() => addRows(5))} className={menuItem}>Add 5 blank rows</button>
            <button role="menuitem" onClick={fromMenu(lines.removeBlankRows)} className={menuItem}>Remove blank rows</button>
          </DropdownMenu>
        </div>
        <button onClick={lines.copyRow} className={iconButton} title="Duplicate selected row" aria-label="Duplicate selected row"><Copy size={16} /></button>
        <button onClick={lines.deleteRow} className={`${iconButton} hover:!text-red-600`} title="Delete selected row" aria-label="Delete selected row"><XCircle size={16} /></button>
        {sep}
        <button onClick={() => lines.moveRow(-1)} disabled={selectedIndex <= 0} className={iconButton} title="Move row up" aria-label="Move row up"><ArrowUpCircle size={16} /></button>
        <button onClick={() => lines.moveRow(1)} disabled={selectedIndex === -1 || selectedIndex >= rows.length - 1} className={iconButton} title="Move row down" aria-label="Move row down"><ArrowDownCircle size={16} /></button>
        {sep}
        <button onClick={onLookup} className={iconButton} title="Item lookup (F4)" aria-label="Item lookup"><Search size={16} /></button>
        <button onClick={lines.refreshQoh} className={iconButton} title="Refresh stock on hand" aria-label="Refresh stock on hand"><RefreshCw size={16} /></button>
        <button onClick={() => fileInput.current?.click()} className={`${iconButton} relative`} title="Attach supplier invoice" aria-label="Attach supplier invoice">
          <Paperclip size={16} />
          {attachments.length > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-accent px-1 text-[9px] font-semibold text-white">{attachments.length}</span>}
        </button>
        <input ref={fileInput} type="file" multiple hidden onChange={e => setAttachments([...attachments, ...Array.from(e.target.files ?? []).map(f => f.name)])} />
        <span className="ml-auto rounded bg-yellow-200 px-2 py-0.5 text-[11px] font-semibold text-red-700">
          {ready ? 'Press F4 to Add Single Item' : 'Enter the bill date, supplier and the PB (invoice) value to add items'}
        </span>
      </div>
      <div className="min-h-[300px] flex-1 overflow-auto lg:min-h-0">
        <table ref={gridRef} onMouseDown={gridDown} onDoubleClick={gridDouble} className={`${GRID_OUTLINE} w-full min-w-[1520px] text-xs`}>
          <thead className={tableHead}>
            <tr>
              {gridCols.map(({ id, caption, code, width }) => <th key={id} className={cn(`${headCell} ${width}`, code && tone(code), id === 'qoh' && fieldTone(false, true))}>{caption}</th>)}
              <LineExtraHeads fields={added} className={headCell} />
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft tabular-nums">
            {rows.map((row, i) => {
              const pr = priced[i] ?? row;   // the row with its formula figures
              /** Text. */
              const text = (v, extra = '') => <td className={`px-2 py-1 text-right ${extra}`}>{isFilled(row) ? v : ''}</td>;
              const grey = 'text-stone-600 dark:text-stone-300';
              // One cell per column, in the order the grid shows them (gridCols).
              const cells = {
                no: <td className="whitespace-nowrap py-1 pl-2 pr-2 text-stone-400"><span className="inline-flex items-center gap-1">
                  <button tabIndex={-1} onClick={e => { e.stopPropagation(); lines.deleteRowByUid(row.uid); }} className={`${iconButton} h-7 w-7 hover:!text-red-600`} aria-label={`Delete row ${i + 1}`} title="Delete this row"><Trash2 size={14} /></button>{i + 1}</span></td>,
                code: <td className="px-1 py-1"><ItemCell disabled={!gridEditable} value={row.code} onType={v => setItem(row.uid, 'code', v)} onPick={item => setItem(row.uid, 'code', item.code)} className={cn(cell, 'font-mono', boxed)} label={`Item code row ${i + 1}`} /></td>,
                name: <td className="px-1 py-1"><ItemCell disabled={!gridEditable} value={row.name} onType={v => setItem(row.uid, 'name', v)} onPick={item => setItem(row.uid, 'code', item.code)} className={`${cell} font-medium text-stone-900 dark:text-stone-50`} label={`Item name row ${i + 1}`} /></td>,
                qoh: <td className="px-2 py-1 text-right text-stone-500">{isFilled(row) ? row.qoh : ''}</td>,
                qty: <td className="px-1 py-1">{numberCell(row, 'qty', 'PB Qty', 'font-semibold')}</td>,
                rate: <td className="px-1 py-1">{numberCell(row, 'rate', 'PB Rate')}</td>,
                amount: text(money(amt(pr)), 'font-semibold text-stone-900 dark:text-stone-50'),
                cgstPct: <td className="px-1 py-1">{numberCell(row, 'cgstPct', 'CGST %', '', opening)}</td>,
                cgst: text(money(cgstOf(pr)), grey),
                sgstPct: <td className="px-1 py-1">{numberCell(row, 'sgstPct', 'SGST %', '', opening)}</td>,
                sgst: text(money(sgstOf(pr)), grey),
                cessPct: <td className="px-1 py-1">{numberCell(row, 'cessPct', 'CESS %', '', opening)}</td>,
                cess: text(money(cessOf(pr)), grey),
                compCess: text(money(compCessOf(pr)), grey),
                gst: text(money(cgstOf(pr) + sgstOf(pr)), grey),
                net: text(money(amt(pr) + cgstOf(pr) + sgstOf(pr) + cessOf(pr) + compCessOf(pr)), 'font-semibold text-stone-900 dark:text-stone-50'),
                mrp: <td className={`py-1 pl-2 pr-4 text-right ${grey}`} title="From Item Master">{row.stock !== null ? money(STOCK_ITEMS[row.stock].rate) : ''}</td>,
              };
              return (
                <tr key={row.uid} onClick={() => setSelectedUid(row.uid)} onFocus={() => setSelectedUid(row.uid)} aria-selected={row.uid === selectedUid} className={`transition-colors ${row.uid === selectedUid ? 'bg-accent-soft' : 'hover:bg-subtle/70'}`}>
                  {gridCols.map(({ id }) => <Fragment key={id}>{cells[id]}</Fragment>)}
                  <LineExtraCells fields={added} line={row} row={i} worked={worked[i]} disabled={!gridEditable} onChange={(key, v) => updateRow(row.uid, { extras: { ...row.extras, [key]: v } })} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div role={note ? 'status' : undefined} className={`${infoBar} rounded-none border-t border-line !py-1.5`}>
        <Info size={14} className="shrink-0 text-stone-400" />
        {note || (selectedRow && isFilled(selectedRow)
          ? `Row ${selectedIndex + 1}: ${selectedRow.name} · stock ${selectedRow.qoh} → ${selectedRow.qoh + selectedRow.qty} after this bill`
          : `Selected row is empty. Pick an item code or name.${attachments.length ? ` Attached: ${attachments.join(', ')}` : ''}`)}
      </div>
    </section>
  );
}

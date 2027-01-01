// The item grid of Sales Invoice: compact ruled rows (as many bill lines as the window holds), the selected line in
// orange like the desktop's lists. Headers sort and resize; holding the left button on the grid drags it sideways.
import { Fragment, useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, ScanLine, Trash2 } from 'lucide-react';
import { GRID_OUTLINE } from '../../hooks/useResizableTable';
import { cn } from '../../lib/utils';
import { iconButton, tableHead } from '../../lib/styles';
import { LineExtraCells, LineExtraHeads } from './LineExtraCells';
import { cgstAmt, discAmt, gross, itemAmt, money, sgstAmt } from './salesLineMaths';

const cellInput = 'w-full min-w-0 rounded border border-transparent bg-transparent px-1.5 py-0 text-right tabular-nums hover:border-line-strong focus:border-accent focus:bg-surface focus:text-stone-900 focus:outline-none dark:focus:text-stone-50';
// The selected line: white on orange, whatever colour its cells and boxes normally have.
const SELECTED = 'bg-[#FF8000] text-white [&_td]:!text-white [&_input:not(:focus)]:!text-white';

/** Hold the left button and drag to move the grid; boxes, buttons and the resize edges keep their own mouse use. */
const panGrid = (e) => {
  if (e.button !== 0 || e.target.closest('input, button, select, textarea, [role="separator"]')) return;
  const box = e.currentTarget;
  const from = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop };
  /** Scrolls with the mouse. */
  const move = (m) => { box.scrollLeft = from.left - (m.clientX - from.x); box.scrollTop = from.top - (m.clientY - from.y); };
  /** Ends the drag. */
  const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
};

/** `rows` are the lines as shown, each with its own index in the bill; `cellKeys(index, col)` handles a box's keys. */
export default function SalesLineGrid({ cols, widths, startResize, resetWidths, sort, onSort, tone, added, worked, rows, empty, selectedId, onSelect, colOf, onRemove, onUpdate, onExtra, cellKeys, focusSearch }) {
  const box = useRef(null);
  // The selected line (the one just added) is kept in sight.
  useEffect(() => { box.current?.querySelector('tr[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [selectedId, rows.length]);
  return (
    <div ref={box} className="flex min-h-0 flex-1 cursor-grab flex-col overflow-auto active:cursor-grabbing" onMouseDown={panGrid}>
      <table className={`${GRID_OUTLINE} table-fixed text-left text-[13px] leading-[18px] [&_tbody_input]:!h-5 [&_tbody_input]:!min-h-0 [&_tbody_td]:!pt-0.5`} style={{ width: cols.reduce((n, { id }) => n + widths[id], added.length * 110), minWidth: '100%' }}>
        <thead className={tableHead}>
          <tr>
            {cols.map(({ id, caption, code }) => (
              <th key={id} style={{ width: widths[id] }} aria-sort={sort.id === id ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                className={cn('relative overflow-hidden whitespace-nowrap px-2 py-1', !['sl', 'item'].includes(id) && 'text-right', code && tone(code))}>
                <button type="button" tabIndex={-1} onClick={() => onSort(id)} title={`Sort by ${caption}`} className="inline-flex items-center gap-1 font-[inherit] hover:underline">
                  {caption}
                  {sort.id === id && (sort.dir === 1 ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />)}
                </button>
                <span role="separator" aria-orientation="vertical" aria-label={`Resize ${caption}`} title="Drag to resize · double-click to reset all"
                  onMouseDown={startResize(id)} onTouchStart={startResize(id)} onDoubleClick={resetWidths}
                  className="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-accent/40" />
              </th>
            ))}
            <LineExtraHeads fields={added} width={110} className="px-2 py-1" />
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(({ line, i }, at) => {
            const low = line.qty >= line.qoh;
            const selected = selectedId === line.id;
            /** A read-only money cell. */
            const num = (v, cls) => <td className={`px-2 py-0 text-right ${cls}`}>{money(v)}</td>;
            /** A Qty / rate / discount box of this line. */
            const box = (col, props) => (
              <input type="number" {...props} data-si-row={i} data-si-col={col} onFocus={e => { e.target.select(); onSelect(line.id); }} onKeyDown={cellKeys(i, col)} />
            );
            // One cell per column, in the order the grid shows them (cols).
            const cell = {
              sl: <td className="whitespace-nowrap px-1.5 py-0 text-stone-400"><span className="inline-flex items-center gap-1"><button tabIndex={-1} onClick={e => { e.stopPropagation(); onRemove(line.id); }} className={`${iconButton} !h-5 !w-5 ${selected ? '!text-white' : 'hover:!text-red-600'}`} aria-label={`Remove ${line.name}`}><Trash2 size={13} /></button>{at + 1}</span></td>,
              item: <td className="truncate px-2 py-0 font-medium text-stone-900 dark:text-stone-50" title={line.name}>{line.name}</td>,
              qoh: <td className={`px-2 py-0 text-right ${low ? 'text-amber-700 dark:text-amber-400' : 'text-stone-500'}`}>{line.qoh}</td>,
              qty: <td className="px-1 py-0 text-right">{box('qty', { min: 1, max: line.qoh, value: line.qty || '', onChange: e => onUpdate(line.id, { qty: Number(e.target.value) }), onBlur: () => line.qty || onUpdate(line.id, { qty: 1 }), className: `${cellInput} font-semibold`, 'aria-label': `Qty for ${line.name}` })}</td>,
              rate: <td className="px-1 py-0 text-right">{box('rate', { min: 0, step: '0.01', value: line.rate || '', readOnly: colOf('rate')?.locked, onChange: e => onUpdate(line.id, { rate: Number(e.target.value) }), className: cellInput, 'aria-label': `${colOf('rate')?.caption ?? 'MRP'} for ${line.name}` })}</td>,
              discPct: <td className="px-1 py-0 text-right">{box('disc', { min: 0, max: 100, value: line.discPct || '', placeholder: '0', readOnly: colOf('discPct')?.locked, onChange: e => onUpdate(line.id, { discPct: Number(e.target.value) }), className: cellInput, 'aria-label': `Discount % for ${line.name}` })}</td>,
              disc: num(discAmt(line), 'text-stone-500'),
              amount: num(gross(line), 'text-stone-700 dark:text-stone-200'),
              total: num(gross(line) - discAmt(line), 'font-semibold text-stone-900 dark:text-stone-50'),
              cgstPct: num(line.cgstPct ?? 0, 'text-stone-500'),
              cgst: num(cgstAmt(line), 'text-stone-500'),
              sgstPct: num(line.sgstPct ?? 0, 'text-stone-500'),
              sgst: num(sgstAmt(line), 'text-stone-500'),
              cessPct: num(0, 'text-stone-400'),
              cess: num(0, 'text-stone-400'),
              compCess: num(0, 'text-stone-400'),
              itemAmt: num(itemAmt(line), 'font-semibold text-stone-900 dark:text-stone-50'),
            };
            return (
              <tr key={line.id} onClick={e => { onSelect(line.id); if (!e.target.closest('input,button,select')) focusSearch(); }} aria-selected={selected} className={`cursor-pointer scroll-mt-8 ${selected ? SELECTED : 'hover:bg-subtle/70'}`}>
                {cols.map(({ id }) => <Fragment key={id}>{cell[id]}</Fragment>)}
                <LineExtraCells fields={added} line={line} row={i} worked={worked[i]} onChange={(key, v) => onExtra(line.id, key, v)} />
              </tr>
            );
          })}
        </tbody>
      </table>
      {empty && (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
          <ScanLine size={28} className="mx-auto mb-2 text-stone-300 dark:text-stone-600" />
          <p className="text-sm font-medium text-stone-700 dark:text-stone-200">No items on this bill</p>
          <p className="mt-0.5 text-xs text-stone-500">Scan a barcode or type an item name and press Enter. Quick pick: F3.</p>
        </div>
      )}
    </div>
  );
}

// The Purchase Indent's item grid, laid out as the desktop's: Item Code and Item Name (either one picks the item), cases,
// bottles, quantity, rate, amounts and MRP, then any column added in the Doc Designer.

import { Fragment } from 'react';
import { Trash2 } from 'lucide-react';
import { LineExtraCells, LineExtraHeads } from '../LineExtraCells';
import { itemRow, rowQty } from './indentRows';
import { GRID_OUTLINE, useResizableTable } from '../../../hooks/useResizableTable';
import { field, iconButton, money, tableBody, tableHead } from '../../../lib/styles';
import { cn } from '../../../lib/utils';

const box = `${field} w-full px-2 py-0.5`;
const figure = `${box} text-right tabular-nums`;

/** Renders the indent grid. `onChange(uid, patch)`, `onRemove(row)`. */
export default function IndentGrid({ cols, rows, items, added, worked, tone, onChange, onRemove }) {
  const byCode = new Map(items.map(i => [i.code, i]));
  const { ref, onMouseDown, onDoubleClick } = useResizableTable('purchase-indent');
  /** What was typed in the code or name box; a full match puts that item on the line. */
  const type = (row, key, value) => {
    const term = value.trim().toLowerCase();
    const item = items.find(i => (key === 'code' ? i.code : i.name).toLowerCase() === term);
    if (!item) return onChange(row.uid, { [key]: value, item_code: '' });
    const { item_code, code, name, rate } = itemRow(item);
    onChange(row.uid, { item_code, code, name, rate });
  };
  /** A whole number of cases or bottles. */
  const whole = (v) => Math.max(0, Math.floor(Number(v)) || 0);
  return (
    <div className="overflow-x-auto">
      <table ref={ref} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} className={`${GRID_OUTLINE} w-full min-w-[1100px] text-xs`}>
        <thead className={tableHead}>
          <tr>
            {cols.map(({ id, caption, code, width }) => <th key={id} className={cn('px-2 py-2', !['no', 'code', 'name'].includes(id) && 'text-right', width, code && tone(code))}>{caption}</th>)}
            <LineExtraHeads fields={added} />
          </tr>
        </thead>
        <tbody className={`${tableBody} tabular-nums`}>
          {rows.map((row, i) => {
            const item = byCode.get(row.item_code);
            const qty = rowQty(row, item);
            const label = (text) => `${text} row ${i + 1}`;
            /** A read-only figure of a line that has an item. */
            const shown = (v) => <td className="px-2 py-1 text-right">{item ? v : ''}</td>;
            const cells = {
              no: <td className="whitespace-nowrap px-2 py-1 text-stone-400"><span className="inline-flex items-center gap-1"><button type="button" tabIndex={-1} onClick={() => onRemove(row)} className={`${iconButton} h-7 w-7 hover:!text-red-600`} aria-label={`Remove row ${i + 1}`}><Trash2 size={13} /></button>{i + 1}</span></td>,
              code: <td className="px-1 py-1"><input list="pi-codes" value={row.code} onChange={e => type(row, 'code', e.target.value)} className={`${box} font-mono`} aria-label={label('Item code')} data-pi-code={row.uid} /></td>,
              name: <td className="px-1 py-1"><input list="pi-names" value={row.name} onChange={e => type(row, 'name', e.target.value)} className={box} aria-label={label('Item name')} /></td>,
              cases: <td className="px-1 py-1"><input type="number" min={0} value={row.cases || ''} placeholder="0" onChange={e => onChange(row.uid, { cases: whole(e.target.value) })} className={figure} aria-label={label('Cases')} data-pi-cases={row.uid} /></td>,
              bottles: <td className="px-1 py-1"><input type="number" min={0} value={row.bottles || ''} placeholder="0" onChange={e => onChange(row.uid, { bottles: whole(e.target.value) })} className={figure} aria-label={label('Bottles')} /></td>,
              qty: <td className="px-2 py-1 text-right font-bold">{item ? qty : ''}</td>,
              rate: <td className="px-1 py-1"><input type="number" min={0} step="0.01" value={row.rate || ''} placeholder="0" onChange={e => onChange(row.uid, { rate: Math.max(0, Number(e.target.value) || 0) })} className={figure} aria-label={label('Rate')} /></td>,
              amount: shown(money(qty * row.rate)),
              net: shown(money(qty * row.rate)),
              mrp: shown(money(item?.mrp ?? 0)),
            };
            return (
              <tr key={row.uid}>
                {cols.map(({ id }) => <Fragment key={id}>{cells[id]}</Fragment>)}
                <LineExtraCells fields={added} line={row} row={i} worked={worked[i]} onChange={(key, v) => onChange(row.uid, { extras: { ...row.extras, [key]: v } })} />
              </tr>
            );
          })}
        </tbody>
      </table>
      <datalist id="pi-codes">{items.map(i => <option key={i.code} value={i.code}>{i.name}</option>)}</datalist>
      <datalist id="pi-names">{items.map(i => <option key={i.code} value={i.name}>{i.code}</option>)}</datalist>
    </div>
  );
}

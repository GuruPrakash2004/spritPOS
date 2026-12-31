// The item grid of the desktop's Sales Return and Quotation: Sl No, Item Code, Item Name, UOM, Qty, Rate, Amount (either the
// code or the name picks the item), then any column added in the Doc Designer.

import { Fragment } from 'react';
import { Trash2 } from 'lucide-react';
import { LineExtraCells, LineExtraHeads } from './LineExtraCells';
import { GRID_OUTLINE, useResizableTable } from '../../hooks/useResizableTable';
import { field, iconButton, money, tableBody, tableHead } from '../../lib/styles';
import { cn } from '../../lib/utils';

const box = `${field} w-full px-2 py-0.5`;
const figure = `${box} text-right tabular-nums`;

/** Renders the grid. `rateOf(row, item)` is the rate a line is priced at; `onChange(uid, patch)`, `onRemove(row)`. */
export default function QtyGrid({ tableKey, cols, rows, items, rateOf, added = [], worked = [], tone = () => '', onChange, onRemove }) {
  const byCode = new Map(items.map(i => [i.code, i]));
  const { ref, onMouseDown, onDoubleClick } = useResizableTable(tableKey);
  /** What was typed in the code or name box; a full match puts that item on the line. */
  const type = (row, key, value) => {
    const term = value.trim().toLowerCase();
    const item = items.find(i => (key === 'code' ? i.code : i.name).toLowerCase() === term);
    onChange(row.uid, item ? { item_code: item.code, code: item.code, name: item.name, rate: '' } : { [key]: value, item_code: '' });
  };
  return (
    <div className="overflow-x-auto">
      <table ref={ref} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} className={`${GRID_OUTLINE} w-full min-w-[760px] text-xs`}>
        <thead className={tableHead}>
          <tr>
            {cols.map(({ id, caption, code, width }) => <th key={id} className={cn('px-2 py-2', ['qty', 'rate', 'amount'].includes(id) && 'text-right', width, code && tone(code))}>{caption}</th>)}
            <LineExtraHeads fields={added} />
          </tr>
        </thead>
        <tbody className={`${tableBody} tabular-nums`}>
          {rows.map((row, i) => {
            const item = byCode.get(row.item_code);
            const label = (text) => `${text} row ${i + 1}`;
            const cells = {
              no: <td className="whitespace-nowrap px-2 py-1 text-stone-400"><span className="inline-flex items-center gap-1"><button type="button" tabIndex={-1} onClick={() => onRemove(row)} className={`${iconButton} h-7 w-7 hover:!text-red-600`} aria-label={`Remove row ${i + 1}`}><Trash2 size={13} /></button>{i + 1}</span></td>,
              code: <td className="px-1 py-1"><input list={`${tableKey}-codes`} value={row.code} onChange={e => type(row, 'code', e.target.value)} className={`${box} font-mono`} aria-label={label('Item code')} data-qty-code={row.uid} /></td>,
              name: <td className="px-1 py-1"><input list={`${tableKey}-names`} value={row.name} onChange={e => type(row, 'name', e.target.value)} className={box} aria-label={label('Item name')} /></td>,
              uom: <td className="px-2 py-1">{item?.uom ?? ''}</td>,
              qty: <td className="px-1 py-1"><input type="number" min={0} step="1" value={row.qty} onChange={e => onChange(row.uid, { qty: e.target.value })} className={figure} aria-label={label('Quantity')} data-qty-qty={row.uid} /></td>,
              rate: <td className="px-1 py-1"><input type="number" min={0} step="0.01" value={row.rate} placeholder={item ? String(rateOf(row, item)) : ''} onChange={e => onChange(row.uid, { rate: e.target.value })} className={figure} aria-label={label('Rate')} /></td>,
              amount: <td className="px-2 py-1 text-right">{item ? money((Number(row.qty) || 0) * rateOf(row, item)) : ''}</td>,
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
      <datalist id={`${tableKey}-codes`}>{items.map(i => <option key={i.code} value={i.code}>{i.name}</option>)}</datalist>
      <datalist id={`${tableKey}-names`}>{items.map(i => <option key={i.code} value={i.name}>{i.code}</option>)}</datalist>
    </div>
  );
}

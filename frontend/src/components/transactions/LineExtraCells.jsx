// The grid headings and cells of the columns added in the Doc Designer's Detail section (lib/lineExtras.js), shared by
// every screen with an item grid.

import LookupSelect from '../common/LookupSelect';
import DateInput from '../common/DateInput';
import { lineValue } from '../../lib/lineExtras';
import { field, fieldTone } from '../../lib/styles';
import { cn } from '../../lib/utils';

/** One `<th>` per added column: red when mandatory, blue when read-only. */
export function LineExtraHeads({ fields, className = 'px-3 py-2', width }) {
  return fields.map(f => (
    <th key={f.key} style={width ? { width } : undefined} className={cn(className, f.type === 'number' && 'text-right', fieldTone(f.required, f.lockedAlways))} title={f.tooltip}>{f.label}</th>
  ));
}

/** One `<td>` per added column of a line. `onChange(key, value)`; `worked` holds the formula values of this line. */
export function LineExtraCells({ fields, line, row, worked, onChange, disabled, className = 'px-1 py-1' }) {
  return fields.map(f => {
    const computed = f.formula ? Object.entries(worked ?? {}).find(([k]) => k.toLowerCase() === f.key.toLowerCase())?.[1] : undefined;
    const value = computed ?? lineValue(line, f);
    const label = `${f.label} row ${row + 1}`;
    const box = cn(field, 'w-full min-w-20 px-2 py-0.5', f.type === 'number' && 'text-right tabular-nums');
    /** Set. */
    const set = (v) => onChange(f.key, v);
    const locked = disabled || f.lockedAlways;
    return (
      <td key={f.key} className={className}>
        {f.type === 'lookup' ? <LookupSelect docId={f.lookup.docId} code={f.lookup.code} value={value} disabled={locked} onChange={set} className={box} />
          : f.type === 'select' ? (
            <select value={value} disabled={locked} onChange={e => set(e.target.value)} className={box} aria-label={label}>
              <option value="" />
              {(f.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : f.type === 'bool' ? <input type="checkbox" checked={!!value && value !== '0'} disabled={locked} onChange={e => set(e.target.checked)} className="h-4 w-4 accent-accent" aria-label={label} />
            : f.type === 'date' ? <DateInput value={String(value).slice(0, 10)} readOnly={locked} onChange={e => set(e.target.value)} className={box} aria-label={label} />
              : <input type="text" inputMode={f.type === 'number' ? 'decimal' : undefined} value={value} readOnly={locked} maxLength={f.type === 'text' ? f.maxLength : undefined}
                  onChange={e => { if (f.type !== 'number' || /^-?\d*\.?\d*$/.test(e.target.value)) set(e.target.value); }} className={box} aria-label={label} />}
      </td>
    );
  });
}

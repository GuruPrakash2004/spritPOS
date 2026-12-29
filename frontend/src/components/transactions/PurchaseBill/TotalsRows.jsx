// The rows of the Purchase Bill's Totals panel: the worked-out amounts, the typed TCS amount, then the fields added to the
// Total section in the Doc Designer (label left, box right, in the designer's order).

import { field, money } from './purchaseBillData';
import { InlineError } from '../../common/FormErrorSummary';
import DefinedExtras from '../../masters/DefinedExtras';
import { ruleHolds, ruleValues, valueOf, withValue } from '../../../lib/designerFields';
import { totalExtras } from '../../../lib/headerSlots';

const box = `${field} w-28 px-2 py-1 text-right tabular-nums`;

/** One designer field of the Total section. Numbers are a plain box (no arrows, the mouse wheel can't change them). */
function TotalField({ f, bill }) {
  const values = ruleValues(bill.form);
  if (f.hideWhen && ruleHolds(f.hideWhen, values)) return null;
  if (f.type !== 'number') return <DefinedExtras compact fields={[f]} form={bill.form} onChange={bill.setForm} errors={bill.errors} idPrefix="pb" />;
  const locked = f.lockedAlways || (f.readonlyWhen && ruleHolds(f.readonlyWhen, values));
  const required = f.required || (f.mandatoryWhen && ruleHolds(f.mandatoryWhen, values));
  const id = `pb-x-${f.key}`;
  /** Keeps what is typed to a number. */
  const type = (v) => { if (/^-?\d*\.?\d*$/.test(v)) bill.setForm(withValue(bill.form, f, v)); };
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <dt><label htmlFor={id} className="text-stone-500 dark:text-stone-400" title={f.tooltip}>{f.label}{required && <span className="text-red-600" aria-hidden="true">*</span>}</label></dt>
        <dd><input id={id} type="text" inputMode="decimal" readOnly={locked} value={valueOf(bill.form, f) ?? ''} onChange={e => type(e.target.value)} onFocus={e => e.target.select()} aria-invalid={!!bill.errors[f.key]} className={box} /></dd>
      </div>
      <InlineError message={bill.errors[f.key]} />
    </div>
  );
}

/** Renders the totals rows. */
export default function TotalsRows({ rows, tcsAmt, setTcsAmt, screen, bill }) {
  return (
    <dl className="space-y-1.5 tabular-nums">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-3">
          <dt className="text-stone-500 dark:text-stone-400">{label}</dt>
          <dd className={value ? 'text-stone-800 dark:text-stone-200' : 'text-stone-400'}>
            {label === 'TCS'
              ? <input type="text" inputMode="decimal" value={tcsAmt} onChange={e => { if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setTcsAmt(e.target.value); }} onFocus={e => e.target.select()} className={box} aria-label="TCS amount" />
              : money(value)}
          </dd>
        </div>
      ))}
      {totalExtras(screen, bill).map(f => <TotalField key={f.key} f={f} bill={bill} />)}
    </dl>
  );
}

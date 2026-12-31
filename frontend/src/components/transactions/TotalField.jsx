// One Doc Designer field of a bill's Total section: label left, box right, a row of the totals list. Numbers are a plain box
// (no arrows, the mouse wheel can't change them).

import { InlineError } from '../common/FormErrorSummary';
import DefinedExtras from '../masters/DefinedExtras';
import { ruleHolds, ruleValues, valueOf, withValue } from '../../lib/designerFields';
import { field } from '../../lib/styles';

const box = `${field} w-28 py-1 text-right tabular-nums`;

/** Renders one total-section field. */
export default function TotalField({ f, bill, idPrefix, boxClass = box }) {
  const values = ruleValues(bill.form);
  if (f.hideWhen && ruleHolds(f.hideWhen, values)) return null;
  if (f.type !== 'number') return <DefinedExtras compact fields={[f]} form={bill.form} onChange={bill.setForm} errors={bill.errors} idPrefix={idPrefix} />;
  const locked = f.lockedAlways || (f.readonlyWhen && ruleHolds(f.readonlyWhen, values));
  const required = f.required || (f.mandatoryWhen && ruleHolds(f.mandatoryWhen, values));
  const id = `${idPrefix}-x-${f.key}`;
  /** Keeps what is typed to a number. */
  const type = (v) => { if (/^-?\d*\.?\d*$/.test(v)) bill.setForm(withValue(bill.form, f, v)); };
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <dt><label htmlFor={id} className="text-stone-500 dark:text-stone-400" title={f.tooltip}>{f.label}{required && <span className="text-red-600" aria-hidden="true">*</span>}</label></dt>
        <dd><input id={id} type="text" inputMode="decimal" readOnly={locked} value={valueOf(bill.form, f) ?? ''} onChange={e => type(e.target.value)} onFocus={e => e.target.select()} aria-invalid={!!bill.errors[f.key]} className={boxClass} /></dd>
      </div>
      <InlineError message={bill.errors[f.key]} />
    </div>
  );
}

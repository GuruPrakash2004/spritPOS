// The rows of the Purchase Bill's Totals panel, each a box as on the desktop screen: the worked-out amounts (read-only, blue
// captions), the typed TCS and Other Amount, then the fields added to the Total section in the Doc Designer (in the designer's order).

import { field, money } from './purchaseBillData';
import TotalField from '../TotalField';
import { totalExtras } from '../../../lib/headerSlots';
import { fieldTone } from '../../../lib/styles';
import { cn } from '../../../lib/utils';

// Every amount box has the same width (cn drops the field style's w-full), so the column lines up.
const box = cn(field, 'w-40 shrink-0 rounded-lg px-3 py-1 text-right leading-5 tabular-nums');

/** Renders the totals rows. */
export default function TotalsRows({ rows, tcsAmt, setTcsAmt, otherAmt, setOtherAmt, screen, bill }) {
  // The two typed rows: what is in each box, how it is kept, and what may be typed (Other Amount may be negative).
  const typed = { TCS: [tcsAmt, setTcsAmt, /^\d*\.?\d{0,2}$/], OTHAMT: [otherAmt, setOtherAmt, /^-?\d*\.?\d{0,2}$/] };
  return (
    <dl className="space-y-1.5 py-1.5 leading-tight tabular-nums">
      {rows.map(([code, label, value]) => (
        <div key={code} className="flex items-center justify-between gap-3">
          <dt className={fieldTone(false, !typed[code]) || 'text-stone-500 dark:text-stone-400'}>{label}</dt>
          <dd>
            {typed[code]
              ? <input type="text" inputMode="decimal" value={typed[code][0]} onChange={e => { if (typed[code][2].test(e.target.value)) typed[code][1](e.target.value); }} onFocus={e => e.target.select()} className={box} aria-label={label} />
              : <input type="text" readOnly tabIndex={-1} value={money(value)} className={box} aria-label={label} />}
          </dd>
        </div>
      ))}
      {totalExtras(screen, bill).map(f => <TotalField key={f.key} f={f} bill={bill} idPrefix="pb" boxClass={box} />)}
    </dl>
  );
}

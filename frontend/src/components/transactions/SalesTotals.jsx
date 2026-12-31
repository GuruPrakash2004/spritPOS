// Sales Invoice's amount breakdown (the desktop's totals grid), with the fields the Doc Designer adds to the Total section.

import TotalField from './TotalField';
import { totalExtras } from '../../lib/headerSlots';
import { money } from '../../lib/styles';

/** Renders the sales totals. */
export default function SalesTotals({ rows, screen, bill }) {
  const extras = totalExtras(screen, bill);
  return (
    <>
      <dl aria-label="Amount breakdown" className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-line px-3 py-2 tabular-nums">
        {rows.map(([code, label, value]) => (
          <div key={code} className="flex justify-between gap-2">
            <dt className={code === 'TOT' ? 'font-medium text-stone-700 dark:text-stone-200' : 'text-stone-500 dark:text-stone-400'}>{label}</dt>
            <dd className={code === 'TOT' ? 'font-semibold text-stone-900 dark:text-stone-50' : value ? 'text-stone-800 dark:text-stone-200' : 'text-stone-400'}>{money(value)}</dd>
          </div>
        ))}
      </dl>
      {extras.length > 0 && <dl className="space-y-1.5">{extras.map(f => <TotalField key={f.key} f={f} bill={bill} idPrefix="si" />)}</dl>}
    </>
  );
}

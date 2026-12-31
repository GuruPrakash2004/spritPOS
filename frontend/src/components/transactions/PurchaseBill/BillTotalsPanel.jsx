// The Purchase Bill's right-hand totals panel: the total rows (scrolling), then the net amount and its words pinned at the
// bottom. It folds away to a narrow strip to give the line items more room.

import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { captionOf } from '../../../lib/captions';
import { numberToWords } from '../../../lib/formatters';
import { cn } from '../../../lib/utils';
import { iconButton, sectionTitle } from '../../../lib/styles';
import { field, money, panel } from './purchaseBillData';
import TotalsRows from './TotalsRows';

/** Renders the totals panel. `disabled` is View mode: the boxes are read-only but the panel can still be folded. */
export default function BillTotalsPanel({ open, onToggle, disabled, rows, net, tcsAmt, setTcsAmt, otherAmt, setOtherAmt, screen, bill }) {
  if (!open) {
    return (
      <button onClick={onToggle} aria-expanded={false} aria-label="Expand totals" title="Show totals"
        className={`${panel} flex items-center justify-center gap-2 p-2 text-xs font-semibold text-stone-600 lg:flex-col dark:text-stone-300`}>
        <ChevronsLeft size={16} /><span className="lg:[writing-mode:vertical-rl]">Totals · ₹ {money(net)}</span>
      </button>
    );
  }
  const netCaption = captionOf(screen, 'GRNDTOT', 'Net amount');
  return (
    <section aria-label="Totals" className={`${panel} flex min-h-0 min-w-0 flex-col px-3 py-2 text-xs`}>
      <div className="mb-1 flex items-center justify-between border-b border-line">
        <h2 className={sectionTitle}>Tax &amp; totals</h2>
        <button onClick={onToggle} className={iconButton} aria-expanded aria-label="Collapse totals" title="Give the line items more room"><ChevronsRight size={16} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <fieldset disabled={disabled} className="m-0 min-w-0 border-0 p-0">
          <TotalsRows rows={rows} tcsAmt={tcsAmt} setTcsAmt={setTcsAmt} otherAmt={otherAmt} setOtherAmt={setOtherAmt} screen={screen} bill={bill} />
          <p className="mt-1 text-[11px] text-stone-500">TCS on liquor purchases u/s 206C(1).</p>
        </fieldset>
      </div>
      <div className="border-t border-line pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-blue-600 dark:text-blue-400">{netCaption}</span>
            <input type="text" readOnly tabIndex={-1} aria-label={netCaption} value={`₹ ${money(net)}`} className={cn(field, 'w-40 shrink-0 py-0.5 text-right !text-lg font-semibold tabular-nums')} />
          </div>
          <div className="mt-1 text-[11px] text-stone-500">{captionOf(screen, 'AMTINWRDS', 'Amount in words')}</div>
          <p className="text-xs italic text-stone-700 dark:text-stone-300">{numberToWords(net)}</p>
      </div>
    </section>
  );
}

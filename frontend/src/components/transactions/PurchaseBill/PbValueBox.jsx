// The desktop's green "PB Value [Balance to Enter]" box: what is still to be entered against the invoice value. It sits in
// the bill details, and beside the title (compact) while the details are hidden.

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { money } from './purchaseBillData';
import { cn } from '../../../lib/utils';

/** Renders the PB Value box. */
export default function PbValueBox({ ready, balanced, balance, net, invValue, compact = false }) {
  return (
    <div role="status" className={cn('rounded-md border text-center', compact ? 'w-full px-2 py-1 sm:w-60' : 'px-4 py-1 self-start',
      !ready ? 'border-stone-300 bg-stone-100 text-stone-600 dark:border-[#2A2A2A] dark:bg-[#1A1A1A] dark:text-stone-300' : balanced ? 'border-emerald-600 bg-emerald-500 text-white' : 'border-emerald-600 bg-[#33E01F] text-stone-900')}>
      <div className="text-xs font-bold">PB Value <span className="font-medium">[Balance to Enter]</span></div>
      <div className={cn('flex items-center justify-center gap-2 font-bold tabular-nums', compact ? 'text-base' : 'text-xl', ready && 'text-red-800')}>
        {balanced && <CheckCircle2 size={20} />}
        {!ready ? <span className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle size={16} />Enter the invoice value; the total must match</span> : balanced ? '0.00 · matches the invoice' : `₹ ${money(balance)}`}
      </div>
      {ready && <div className={cn('opacity-80', compact ? 'text-[10px]' : 'text-[11px]')}>Bill total ₹ {money(net)} of invoice value ₹ {money(Number(invValue))}</div>}
    </div>
  );
}

// The AI balance pill in the Import PDF header: what is left of the AI account's spending limit in rupees with a bar, and a refresh button.
// OpenRouter bills in dollars: the rupee rate is set in Global Settings → Other Settings → AI. No limit on the key shows what has been used.

import { Coins, RefreshCw } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { balanceProblem, rupees } from './importLines';

/** Renders the pill. `balance` is GET /purchase-import/balance (null while loading); `onRefresh` asks again. */
export default function ImportBalance({ balance, onRefresh }) {
  const bad = balanceProblem(balance);
  const rate = balance?.rate;
  const limited = balance && balance.limit != null && balance.remaining != null && balance.limit > 0;
  const pct = limited ? Math.max(0, Math.min(100, (balance.remaining / balance.limit) * 100)) : 0;
  const text = !balance ? 'Checking AI balance…'
    : balance.error ? `AI balance unknown: ${balance.error}`
      : limited ? `AI balance ${rupees(balance.remaining, rate)} of ${rupees(balance.limit, rate)}`
        : balance.remaining != null ? `AI balance ${rupees(balance.remaining, rate)}`
          : balance.usage != null ? `AI account: no limit · used ${rupees(balance.usage, rate)}` : 'AI account: no limit';
  return (
    <div role="status" className={cn('flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold', bad ? 'border-red-300 bg-red-50 text-red-700' : 'border-emerald-300 bg-emerald-50 text-emerald-800')}>
      <Coins size={14} aria-hidden="true" />
      <span>{text}</span>
      {limited && <span className="h-1.5 w-20 overflow-hidden rounded-full bg-emerald-100" aria-hidden="true"><span className="block h-full bg-emerald-600" style={{ width: `${pct}%` }} /></span>}
      <button type="button" onClick={onRefresh} aria-label="Refresh AI balance" title="Refresh" className="rounded p-0.5 hover:bg-emerald-100"><RefreshCw size={13} /></button>
    </div>
  );
}

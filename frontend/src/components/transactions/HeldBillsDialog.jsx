// Held bills: list them by the day they were held, recall one onto the bill, or clear the ones no longer wanted.
// Keyboard: ↑/↓ choose, Enter recalls, Delete removes the chosen one, Esc closes.
import { useEffect, useState } from 'react';
import { Eraser, Trash2, Undo2 } from 'lucide-react';
import Modal from '../common/Modal';
import { useConfirm } from '../common/ConfirmDialog';
import { toastStore } from '../common/toastStore';
import { SkeletonTableRows } from '../common/Skeleton';
import { deleteSalesInvoice, errorText, listSalesInvoices, todayIso } from '../../lib/api';
import { iconButton, money, secondaryButton, tableHead } from '../../lib/styles';

const PERIOD_KEY = 'vlqms_held_period';
// [key, caption, how many days back the oldest bill shown may be, how many the newest must be]
const PERIODS = [['today', 'Today', 0, 0], ['yesterday', 'Yesterday', 1, 1], ['week', 'Last 7 days', 6, 0], ['all', 'All', null, 0]];

/** The date `days` before `iso`, as YYYY-MM-DD. */
const back = (iso, days) => {
  const [y, m, d] = iso.split('-').map(Number);
  const on = new Date(y, m - 1, d - days);
  return `${on.getFullYear()}-${String(on.getMonth() + 1).padStart(2, '0')}-${String(on.getDate()).padStart(2, '0')}`;
};

/** The bills of one period. */
const inPeriod = (bills, key) => {
  const [, , oldest, newest] = PERIODS.find(p => p[0] === key);
  const today = todayIso();
  return oldest === null ? bills : bills.filter(b => b.date >= back(today, oldest) && b.date <= back(today, newest));
};

/** The held bills window; `onRecall(bill)` loads one onto the counter. */
export default function HeldBillsDialog({ onClose, onRecall }) {
  const [bills, setBills] = useState(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState(0);
  const [period, setPeriod] = useState(() => { try { const p = localStorage.getItem(PERIOD_KEY); return PERIODS.some(x => x[0] === p) ? p : 'all'; } catch { return 'all'; } });
  const { confirm, dialog } = useConfirm();
  const shown = inPeriod(bills ?? [], period);
  const selected = Math.max(0, Math.min(at, shown.length - 1));

  /** Load. */
  const load = () => listSalesInvoices('HOLD').then(list => { setBills(list); setAt(0); }).catch(e => setError(errorText(e)));
  useEffect(() => { void load(); }, []);

  /** Choose a period (remembered on this PC). */
  const choose = (key) => {
    setPeriod(key);
    setAt(0);
    try { localStorage.setItem(PERIOD_KEY, key); } catch { /* not remembered */ }
  };

  /** Recall. */
  const recall = async (inv) => {
    if (!(await toastStore.defer('ok', `Held bill ${inv.doc_no} will be recalled when this closes.`, 'Recall cancelled. The bill is still held.'))) return;
    // Held bills never moved stock. The screen holds the bill being made (if any), removes this parked copy and loads its lines.
    try { await onRecall(inv); } catch (e) { setError(errorText(e)); void load(); }
  };

  /** Removes held bills for good, after asking. */
  const remove = async (list) => {
    if (!list.length) return;
    const what = list.length === 1 ? `held bill ${list[0].doc_no}` : `these ${list.length} held bills`;
    if (!(await confirm(`Remove ${what}? A removed held bill can't be brought back.`))) return;
    try {
      for (const b of list) await deleteSalesInvoice(b.doc_no);
    } catch (e) { setError(errorText(e)); }
    await load();
  };

  /** Keys on the list. */
  const keys = (e) => {
    if (!shown.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, Math.min(shown.length - 1, selected + (e.key === 'ArrowDown' ? 1 : -1)))); }
    if (e.key === 'Enter') { e.preventDefault(); void recall(shown[selected]); }
    if (e.key === 'Delete') { e.preventDefault(); void remove([shown[selected]]); }
  };

  const cell = 'border-b border-stone-200 px-3 py-1.5 dark:border-[#2A2A2A]';
  return (
    <Modal title="Held Bills" onClose={onClose} wide dense footer={<button onClick={onClose} className={secondaryButton}>Close</button>}>
      {dialog}
      {error && <p className="mb-2 text-red-600 dark:text-red-400">{error}</p>}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label="Held on" className="flex flex-wrap gap-1.5">
          {PERIODS.map(([key, caption]) => (
            <button key={key} type="button" aria-pressed={period === key} onClick={() => choose(key)}
              className={`${secondaryButton} !h-8 !py-0 text-xs ${period === key ? '!border-accent !bg-accent-soft !text-accent-ink !font-semibold' : '!border-stone-500 !text-stone-600 dark:!border-stone-500 dark:!text-stone-300'}`}>{caption} ({inPeriod(bills ?? [], key).length})</button>
          ))}
        </div>
        <button type="button" onClick={() => void remove(shown)} disabled={!shown.length} title="Remove every held bill listed"
          className={`${secondaryButton} ml-auto !h-8 !py-0 text-xs !border-red-700/60 !text-red-700 disabled:opacity-40 dark:!text-red-400`}><Eraser size={14} />Clear</button>
      </div>
      <p className="mb-2 text-xs text-stone-600 dark:text-stone-400">↑↓ choose a bill · Enter recalls it · Delete removes it · Esc closes</p>
      <table className="w-full border-collapse text-sm text-stone-950 !outline-1 !outline-offset-0 !outline-[#E3D9CD] dark:text-stone-50 dark:!outline-[#2A2A2A]" tabIndex={0} data-autofocus aria-label="Held bills" onKeyDown={keys}>
        <thead className={`${tableHead} [&_th]:!text-stone-900 dark:[&_th]:!text-stone-100`}>
          <tr><th className="px-3 py-2">Held No</th><th className="px-3 py-2">Date</th><th className="hidden px-3 py-2 sm:table-cell">Time</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2 text-right">Items</th><th className="px-3 py-2 text-right">Value</th><th className="px-3 py-2" /></tr>
        </thead>
        <tbody>
          {shown.map((b, i) => (
            <tr key={b.doc_no} aria-selected={i === selected} onClick={() => setAt(i)}
              className={`cursor-pointer ${i === selected ? 'bg-[#FBE8D3] dark:bg-[#33270F]' : 'even:bg-stone-50 dark:even:bg-[#1A1A1A]'}`}>
              <td className={`${cell} font-mono font-semibold`}>{b.doc_no}</td>
              <td className={`${cell} tabular-nums`}>{b.date?.split('-').reverse().join('/')}</td>
              <td className={`${cell} hidden tabular-nums sm:table-cell`}>{b.time ?? ''}</td>
              <td className={cell}>{b.customer}</td>
              <td className={`${cell} text-right tabular-nums`}>{b.lines.length}</td>
              <td className={`${cell} text-right font-semibold tabular-nums`}>₹ {money(b.totals.net)}</td>
              <td className={`${cell} whitespace-nowrap text-right`}>
                <span className="inline-flex items-center gap-1">
                  <button onClick={() => recall(b)} tabIndex={-1} className={`${secondaryButton} !h-7 !border-stone-500 !py-0 text-xs dark:!border-stone-500`}><Undo2 size={12} />Recall</button>
                  <button onClick={() => void remove([b])} tabIndex={-1} className={`${iconButton} !h-7 !w-7 !border !border-red-700/60 !text-red-700/70 hover:!text-red-700 dark:!text-red-400/80`} aria-label={`Remove ${b.doc_no}`}><Trash2 size={14} /></button>
                </span>
              </td>
            </tr>
          ))}
          {bills && !shown.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-stone-500">No held bills{period === 'all' ? '.' : ' in this period.'}</td></tr>}
          {!bills && !error && <SkeletonTableRows rows={4} cols={7} />}
        </tbody>
      </table>
    </Modal>
  );
}

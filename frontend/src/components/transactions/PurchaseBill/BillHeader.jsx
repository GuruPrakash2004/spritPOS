// The Purchase Bill's top card: one always-visible row (PB no., bill date, supplier, address preview) and, under it, the
// collapsible document details: every header and footer box in one grid, then the billing address and the remarks.

import { ChevronsDown, ChevronsUp, MapPin, Search, UserPlus } from 'lucide-react';
import { badge, ghostButton, label as labelClass, pageTitle, secondaryButton } from '../../../lib/styles';
import { cn } from '../../../lib/utils';
import DateInput from '../../common/DateInput';
import SupplierInvoiceSection from './SupplierInvoiceSection';
import PbValueBox from './PbValueBox';
import { field, panel, today } from './purchaseBillData';

const group = 'm-0 min-w-0 border-0 p-0';
// Slimmer boxes and labels than elsewhere, so the whole bill fits one window.
const compact = '[&_input]:py-2 [&_select]:py-2 [&_textarea]:py-2 [&_label]:mb-1';

/** Enter in Remarks goes on to the line items, as from any other box (Shift+Enter starts a new line). */
const toLines = (e) => {
  if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
  const first = document.querySelector('[aria-label="Line items"] input:not(:disabled):not([type="file"])');
  if (!first) return;
  e.preventDefault();
  first.focus();
  first.select();
};

/**
 * The bill's header card. `head` holds how the Doc Designer wants each box (def / label / tone); `pbValue` feeds the
 * balance box; `invoice` holds the supplier invoice values and their setters.
 */
export default function BillHeader({
  view, shownDoc, editing, pbDisplay, open, onToggle, head, screen, bill, allowEditDate, pbDate, setPbDate, supplier,
  suppliers, onSupplier, onPickSupplier, onNewSupplier, billingAddress, setBillingAddress, editingAddress, setEditingAddress, remarks, setRemarks, invoice, pbValue,
}) {
  const cancelled = view && shownDoc?.status === 'CANCELLED';
  const remarksBox = !head.def('remarks').hidden;
  /** Opens the Select Supplier window, unless the designer locks the box. */
  const pick = (seed = '') => { if (!head.def('supplier').locked) onPickSupplier(seed); };
  const typedName = supplier.trim().toLowerCase();
  const exact = suppliers.find(s => s.name.toLowerCase() === typedName || String(s.code).toLowerCase() === typedName);
  /** ↓ opens the window. Enter moves on once the typed name (or code, or part of it) means one supplier, else opens the window on it. */
  const onSupplierKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey && e.key === 'Enter') return;
    if (e.key === 'ArrowDown') { e.preventDefault(); pick(exact ? '' : supplier); return; }
    if (e.key !== 'Enter' || head.def('supplier').locked) return;
    const part = suppliers.filter(s => s.name.toLowerCase().includes(typedName));
    const meant = exact ?? (typedName && part.length === 1 ? part[0] : null);
    if (meant) { onSupplier(meant.name); return; }
    e.preventDefault();
    e.stopPropagation();
    pick(supplier);
  };
  return (
    <section aria-label="Bill details" className={`${panel} ${compact} shrink-0 px-4 py-2.5`}>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className={pageTitle}>Purchase bill</h1>
        {cancelled && <span className={`${badge('danger')} mb-2`}>Cancelled</span>}
        <div className="w-36">
          <label className={labelClass} htmlFor="pb-no">{(view && shownDoc) || editing ? 'PB no.' : 'Next PB no.'}</label>
          <input id="pb-no" value={pbDisplay} readOnly disabled title="Given when the bill is saved" className={`${field} font-mono`} />
        </div>
        <fieldset disabled={view} className={`${group} flex flex-1 basis-96 flex-wrap items-end gap-3`}>
          <div className="w-40">
            <label className={cn(labelClass, head.tone('date'))} htmlFor="pb-date">{head.label('date', true)}</label>
            <DateInput id="pb-date" value={allowEditDate ? pbDate : today()} disabled={!allowEditDate || head.def('date').locked} onChange={e => setPbDate(e.target.value)} className={`${field} tabular-nums`} />
          </div>
          <div className="min-w-80 max-w-2xl flex-[3]">
            <label htmlFor="pb-supplier" className={cn(labelClass, head.tone('supplier'))}>{head.label('supplier', true)}</label>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <input id="pb-supplier" readOnly={head.def('supplier').locked} value={supplier} onChange={e => onSupplier(e.target.value)} onKeyDown={onSupplierKey}
                  autoComplete="off" spellCheck={false} placeholder="Type or search supplier..." title={supplier} className={cn(field, '!pl-4 pr-11')} />
                <button type="button" tabIndex={-1} onClick={() => pick()} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-stone-500 hover:bg-subtle hover:text-accent disabled:pointer-events-none disabled:opacity-40" title="Search suppliers (↓)" aria-label="Search suppliers"><Search size={14} /></button>
              </div>
              <button onClick={onNewSupplier} className={secondaryButton} title="Add a new supplier in Supplier Master (opens in a new tab)"><UserPlus size={14} /><span className="hidden sm:inline">New</span></button>
            </div>
          </div>
          {billingAddress && (
            <p className="flex min-w-0 max-w-48 flex-1 basis-24 items-center gap-1 pb-2 text-xs italic text-stone-600 dark:text-stone-300" title={billingAddress}>
              <MapPin size={12} className="shrink-0 text-red-600" /><span className="truncate">{billingAddress}</span>
            </p>
          )}
        </fieldset>
        {!open && <PbValueBox {...pbValue} compact />}
        <button onClick={onToggle} className={`${ghostButton} ml-auto`} aria-expanded={open}>
          {open ? <ChevronsUp size={14} /> : <ChevronsDown size={14} />}{open ? 'Hide details' : 'Show details'}
        </button>
      </div>

      {open && (
        <fieldset disabled={view} className={`${group} mt-2 border-t border-line pt-2 lg:max-h-[30vh] lg:overflow-y-auto`}>
          <SupplierInvoiceSection screen={screen} bill={bill} head={head} {...invoice} />
          <div className="mt-2 grid gap-3 border-t border-line pt-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.2fr)]">
              <div>
                <div className="mb-0.5 flex items-center justify-between">
                  <span className={`${labelClass} mb-0`}>Billing address</span>
                  <button onClick={() => setEditingAddress(!editingAddress)} className="text-xs font-medium text-accent-ink hover:underline">{editingAddress ? 'Done' : 'Change'}</button>
                </div>
                {editingAddress
                  ? <textarea value={billingAddress} onChange={e => setBillingAddress(e.target.value)} rows={2} className={field} aria-label="Billing address" />
                  : <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-300">{billingAddress || <span className="text-stone-400">—</span>}</p>}
              </div>
              {remarksBox && (
                <div>
                  <label htmlFor="pb-remarks" className={cn(labelClass, head.tone('remarks'))}>{head.label('remarks')}</label>
                  <textarea id="pb-remarks" readOnly={head.def('remarks').locked} value={remarks} onChange={e => setRemarks(e.target.value)} onKeyDown={toLines} rows={1} placeholder="Notes for this purchase bill" className={field} />
                </div>
              )}
            <PbValueBox {...pbValue} />
          </div>
        </fieldset>
      )}
    </section>
  );
}

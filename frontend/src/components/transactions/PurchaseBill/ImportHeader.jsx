// The header table of an "Import PDF" reading, laid out like the Purchase Bill's detail view: a grey BILL column (the PDF name turned sideways, the
// bill number and the bill's name) followed by one column per header field, each a box with its value. Fields the reading did not find say
// "not found - type" and the box can be typed in; the typed values go into the bill (ImportReview applies them with withHeaderEdits). Values come from
// the reading (POST /purchase-import/parse, header) and its lines; nothing is saved here.

import { cn } from '../../../lib/utils';
import { numberToWords } from '../../../lib/formatters';
import { headCell, money } from './purchaseBillData';
import { docCheck } from './importLines';

const TONE = { ok: 'text-emerald-700 dark:text-emerald-400', warn: 'text-amber-700 dark:text-amber-400', bad: 'text-red-700 dark:text-red-400', muted: 'text-stone-500' };
const box = 'w-full min-w-[120px] rounded-md border border-line bg-surface px-2 py-1.5 text-xs outline-none focus:border-accent dark:border-[#2A2A2A] dark:bg-[#141414]';

/** Shows an ISO date (yyyy-mm-dd, as the reading gives it) as dd-mm-yyyy; anything else is shown as it is. */
function displayDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : (iso || '');
}

/** How the bill's party was matched to Supplier Master, in words. */
function supplierStatus(sup) {
  if (!sup?.code) return { text: 'Not in Supplier Master: choose it on the bill', tone: 'bad' };
  const pct = Math.round((sup.confidence || 0) * 100);
  const how = { GSTIN: 'matched by GSTIN', name: 'matched by name', KSBCL: 'recognised as KSBCL', 'similar name': `similar name, ${pct}%` }[sup.how] || 'matched';
  return { text: how, tone: sup.how === 'similar name' && pct < 90 ? 'warn' : 'ok' };
}

/** A tax or charge typed or read from the bill: its value, or "not found - type" when the bill has none. */
function amountCol(label, key, value) {
  const n = Number(value) || 0;
  return { label, key, value: n ? n : '', status: n ? 'On the bill' : 'Not on the bill', tone: n ? 'ok' : 'muted' };
}

/** The header columns for one reading: `parsed` is the reading with the typed values applied (ImportReview). */
function headerColumns(parsed) {
  const h = parsed.header;
  const sup = h.supplier || {};
  const lines = parsed.lines || [];
  const chk = docCheck(parsed);
  const dup = (parsed.warnings || []).some(w => w.startsWith('A purchase bill for supplier invoice'));
  const party = supplierStatus(sup);
  const value = Number(h.supplier_inv_value) || 0;
  const totalValue = lines.reduce((t, l) => t + (Number(l.amount) || 0), 0);
  const aroed = lines.reduce((t, l) => t + (Number(l.aroed) || 0) * (Number(l.qty) || 0), 0);
  const narration = lines.map(l => l.description).filter(Boolean).join(', ');
  const totals = chk.ok === null ? { text: 'No invoice value on the bill', tone: 'muted' }
    : chk.ok ? { text: 'Agrees with the invoice value', tone: 'ok' } : { text: `Differs from the invoice value by ${money(chk.diff)}`, tone: 'bad' };
  const cols = [
    { label: 'Party Name', value: sup.name || h.supplier_name_on_bill, status: party.text, tone: party.tone, sub: h.supplier_name_on_bill && h.supplier_name_on_bill !== sup.name ? `As printed: ${h.supplier_name_on_bill}` : '' },
    { label: 'Party ID', value: sup.code, status: sup.code ? 'Supplier Master code' : 'Choose the supplier on the bill', tone: sup.code ? 'ok' : 'bad' },
    { label: 'GSTIN', key: 'supplier_gstin_on_bill', value: h.supplier_gstin_on_bill, status: !h.supplier_gstin_on_bill ? 'not found - type' : sup.how === 'GSTIN' ? 'Matches Supplier Master' : 'Not matched by GSTIN', tone: !h.supplier_gstin_on_bill ? 'muted' : sup.how === 'GSTIN' ? 'ok' : 'warn' },
    { label: 'Supp Inv. No', key: 'supplier_inv_no', value: h.supplier_inv_no, status: !h.supplier_inv_no ? 'Missing: type it' : dup ? 'Already saved for this supplier' : 'OK', tone: !h.supplier_inv_no || dup ? 'bad' : 'ok' },
    { label: 'Date', key: 'supplier_inv_date', value: displayDate(h.supplier_inv_date), status: h.supplier_inv_date ? 'OK' : 'Missing: type it', tone: h.supplier_inv_date ? 'ok' : 'bad' },
    { label: 'Invoice Value', key: 'supplier_inv_value', value: value || '', status: value ? 'Grand total' : 'not found - type', tone: value ? 'ok' : 'warn' },
    { label: 'Amount in Words', value: value ? numberToWords(value) : '', status: value ? 'Of the invoice value' : '—', tone: 'muted' },
    { label: 'Taxable Total', key: 'taxable', value: Number(h.taxable) || '', status: Number(h.taxable) ? 'Before tax, as on the bill' : 'not found - type', tone: Number(h.taxable) ? 'ok' : 'muted' },
    amountCol('CGST', 'cgst', h.cgst),
    amountCol('SGST', 'sgst', h.sgst),
    amountCol('IGST', 'igst', h.igst),
    amountCol('TCS Value', 'tcs', h.tcs),
  ];
  if (Number(h.cess) > 0) cols.push(amountCol('Cess', 'cess', h.cess));
  cols.push(
    { label: 'Total AROED', value: aroed ? money(aroed) : '', status: aroed ? 'AROED × bottles, from the lines' : 'None on the bill', tone: aroed ? 'ok' : 'muted' },
    { label: 'Total Value', value: lines.length ? money(totalValue) : '', status: totals.text, tone: totals.tone },
    { label: 'Opening Balance', value: '', status: 'Supplier ledger not kept here', tone: 'muted' },
    { label: 'Provisional Closing Balance', value: '', status: 'Needs the opening balance', tone: 'muted' },
    { label: 'Narration', value: narration, status: 'Item names on the bill', tone: 'muted' },
  );
  return cols;
}

/** The header table of one reading. `parsed` is the reading (with typed values applied), `name` its PDF name, `no` its bill number, `edits` the
 * typed text per field and `onEdit(key, text)` takes a typed value. */
export default function ImportHeader({ parsed, name, no, edits = {}, onEdit }) {
  const cols = headerColumns(parsed);
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-separate border-spacing-0 text-xs" aria-label="Bill header">
        <thead>
          <tr className="bg-subtle">
            <th className={cn(headCell, 'sticky left-0 z-[1] w-[110px] text-center')}>Bill</th>
            {cols.map(c => <th key={c.label} className={cn(headCell, 'whitespace-nowrap uppercase')}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr className="align-top">
            <td className="sticky left-0 z-[1] border-r border-line bg-stone-300 px-2 py-2 text-center dark:bg-[#2A2A2A]">
              <span title={name} className="mx-auto block max-h-56 overflow-hidden break-all text-[11px] font-bold text-stone-700 [writing-mode:vertical-rl] rotate-180 dark:text-stone-200">{name || '—'}</span>
              <div className="mt-1 text-[11px] text-stone-600 dark:text-stone-300">Bill {no}</div>
            </td>
            {cols.map(c => (
              <td key={c.label} className="min-w-[150px] max-w-[260px] border-r border-line-soft px-2 py-3">
                {c.key ? (
                  <input
                    aria-label={c.label} value={edits[c.key] ?? (c.value ?? '')} placeholder="not found - type"
                    onChange={e => onEdit?.(c.key, e.target.value)} className={box}
                  />
                ) : (
                  <div className="rounded-md border border-line bg-surface px-2 py-1.5 font-semibold tabular-nums break-words dark:border-[#2A2A2A] dark:bg-[#141414]">{c.value || <span className="font-normal text-stone-400">{c.label === 'Opening Balance' || c.label === 'Provisional Closing Balance' ? '—' : 'not found - type'}</span>}</div>
                )}
                {c.sub && <div className="mt-1 text-[11px] text-stone-500">{c.sub}</div>}
                <div className={cn('mt-1 break-words text-[11px] font-semibold', TONE[c.tone])}>{c.status}</div>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

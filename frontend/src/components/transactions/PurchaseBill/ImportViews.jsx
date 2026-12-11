// The List and Saved bills views of the Import PDF page. List: one row per bill read (supplier, invoice, value, lines, totals check, cost).
// Saved bills: the last readings kept by the server (reopen one without paying the AI again). Both only choose what the Table view shows.

import { cn } from '../../../lib/utils';
import { docCheck, rupees } from './importLines';
import { headCell } from './purchaseBillData';

/** The bills read now: `docs` is [{ key, name, parsed }]; `onOpen(i)` shows bill i in the Table view. */
export function BillList({ docs, rate, onOpen }) {
  if (!docs.length) return <p className="p-6 text-stone-500">No bill has been read yet.</p>;
  return (
    <table className="w-full text-xs">
      <thead className="bg-subtle"><tr>{['File', 'Supplier', 'Invoice no.', 'Date', 'Value', 'Lines', 'Totals', 'Cost', ''].map(h => <th key={h} className={`${headCell} whitespace-nowrap`}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-line-soft">
        {docs.map((d, i) => {
          const c = docCheck(d.parsed); const h = d.parsed.header;
          return (
            <tr key={d.key}>
              <td className="px-2 py-2">{d.name}</td><td className="px-2 py-2">{h.supplier.name || h.supplier_name_on_bill || '—'}</td>
              <td className="px-2 py-2 font-mono">{h.supplier_inv_no || '—'}</td><td className="px-2 py-2 font-mono">{h.supplier_inv_date || '—'}</td>
              <td className="px-2 py-2 tabular-nums">{h.supplier_inv_value || '—'}</td><td className="px-2 py-2 tabular-nums">{d.parsed.lines.length}</td>
              <td className={cn('px-2 py-2 font-semibold', c.ok === null ? 'text-stone-500' : c.ok ? 'text-emerald-700' : 'text-red-700')}>{c.ok === null ? 'No total' : c.ok ? 'Agree' : `Differ by ${c.diff}`}</td>
              <td className="px-2 py-2 tabular-nums">{d.parsed.cost && rate ? rupees(d.parsed.cost, rate) : '—'}</td>
              <td className="px-2 py-2"><button type="button" onClick={() => onOpen(i)} className="font-semibold text-[#64283A] underline dark:text-[#D4A847]">Open</button></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The readings kept by the server: `rows` is GET /purchase-import/results; `onOpen(id)` brings one into the page. */
export function SavedBills({ rows, onOpen }) {
  if (!rows.length) return <p className="p-6 text-stone-500">Nothing kept yet. Every bill the AI reads is kept here, so you can open it again without paying twice.</p>;
  return (
    <table className="w-full text-xs">
      <thead className="bg-subtle"><tr>{['Read on', 'File', 'Supplier', 'Invoice no.', 'Value', 'Lines', ''].map(h => <th key={h} className={`${headCell} whitespace-nowrap`}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-line-soft">
        {rows.map(r => (
          <tr key={r.id}>
            <td className="px-2 py-2 font-mono">{r.saved.slice(0, 16).replace('T', ' ')}</td><td className="px-2 py-2">{r.file_name}</td><td className="px-2 py-2">{r.supplier || '—'}</td>
            <td className="px-2 py-2 font-mono">{r.invoice_no || '—'}</td><td className="px-2 py-2 tabular-nums">{r.value || '—'}</td><td className="px-2 py-2 tabular-nums">{r.lines}</td>
            <td className="px-2 py-2"><button type="button" onClick={() => onOpen(r.id)} className="font-semibold text-[#64283A] underline dark:text-[#D4A847]">Open</button></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

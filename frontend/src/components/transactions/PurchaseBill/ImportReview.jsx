// The review of an "Import PDF" reading (shown by ImportFlow): the AI's reading of a supplier's bill (POST /purchase-import/parse) as a table laid out like
// the bill itself (S.No, item name, size, rate for CB, CBs, Btls, amount, AROED) followed by what it was matched to in Item Master (green = sure,
// amber = a guess to check, red = no item). The counts above it say how many lines the bill has and how many matched / failed. Nothing is saved
// here. Every number on a line can be edited (CBs, Btls, quantity, rates and amount follow each other); picking or confirming an item marks the line
// Checked; a line with no item can be added to Item Master from its bill data; "Add item" adds a line by hand. "Apply to bill" fills the Purchase Bill screen, and the normal Save adds the stock. A line can be skipped; every other line needs an item.

import { useImperativeHandle, useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { primaryButton, secondaryButton } from '../../../lib/styles';
import { cn } from '../../../lib/utils';
import { headCell, money } from './purchaseBillData';
import { canDo } from '../../../lib/api';
import { loadStockItems } from '../../../data/stockData';
import NewItemDialog from './NewItemDialog';
import ImportHeader from './ImportHeader';
import { bpcOf, editLine, importCounts, importProblem, initialLines, lineStatus, manualLine, withHeaderEdits } from './importLines';

const TONE = { auto: 'bg-emerald-100 text-emerald-800', checked: 'bg-emerald-100 text-emerald-800', suggest: 'bg-amber-100 text-amber-800', none: 'bg-red-100 text-red-700' };
const LABEL = { auto: 'Matched', checked: 'Checked', suggest: 'Check', none: 'Failed' };
const cellInput = 'w-full rounded-lg border border-line bg-surface px-2 py-1 text-xs outline-none focus:border-accent';
const th = `${headCell} whitespace-nowrap`;

/** Renders the chip component. */
function Chip({ label, value, tone, note }) {
  return (
    <div className={cn('rounded-xl border px-4 py-2', tone)}>
      <div className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{label}</div>
      <div className="text-xl font-bold tabular-nums leading-tight">{value}{note && <span className="ml-2 text-[11px] font-medium opacity-80">{note}</span>}</div>
    </div>
  );
}

/** Renders the import pdf modal component. */
export default function ImportReview({ parsed: readHeader, name = '', no = 1, items, onApply, applyLabel = 'Apply to bill', ref, details = true, showAdd = true }) {
  const [lines, setLines] = useState(() => initialLines(readHeader));
  const [headerEdits, setHeaderEdits] = useState({});   // the header boxes the user typed in (text as typed)
  const parsed = useMemo(() => withHeaderEdits(readHeader, headerEdits), [readHeader, headerEdits]);
  const [creating, setCreating] = useState(null);   // the line being added to Item Master
  useImperativeHandle(ref, () => ({   // the toolbar of ImportFlow drives these
    addLine: () => setLines(ls => [...ls, manualLine(ls)]),
    removeSkipped: () => setLines(ls => ls.filter(l => !l.skip)),
  }), []);
  const byCode = useMemo(() => new Map(items.map(i => [i.code, i])), [items]);
  /** Bpc. */
  const bpc = (l) => bpcOf(l, byCode.get(l.code)?.bottlesPerCase);
  /** Patch. */
  const patch = (id, p) => setLines(ls => ls.map(l => (l.id === id ? { ...l, ...p } : l)));
  /** Edit. */
  const edit = (l, key, value) => setLines(ls => ls.map(x => (x.id === l.id ? editLine(x, key, value, bpc(x)) : x)));
  /** Pick. */
  const pick = (l, code) => {
    const item = byCode.get(code);
    // a line with no rate yet (added by hand) takes the item's purchase rate
    setLines(ls => ls.map(x => {
      if (x.id !== l.id) return x;
      const next = { ...x, code, checked: !!code };
      return item && !next.rate && item.purchaseRate ? editLine(next, 'rate', item.purchaseRate, bpcOf(next, item.bottlesPerCase)) : next;
    }));
  };
  const problem = importProblem(lines);
  const counts = importCounts(lines);
  const live = lines.filter(l => !l.skip);
  const total = live.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);
  const invValue = Number(parsed.header.supplier_inv_value) || 0;
  const h = parsed.header;
  const canAddItem = canDo('Item Master', 'add');
  /** Num2. */
  const num2 = (key, l, w = 'w-20') => (
    <input
      type="number" min={0} step="any" aria-label={`${key} for S.No ${l.sl_no}`} disabled={l.skip} value={l[key] === 0 ? '' : l[key]} placeholder="0"
      onChange={e => edit(l, key, e.target.value)} className={cn(cellInput, w, 'text-right')}
    />
  );

  return (
    <div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <section aria-label="Header info" className="min-w-0 rounded-xl border border-line">
          <h3 className="border-b border-line bg-subtle px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-[#64283A] dark:text-[#D4A847]">Header info</h3>
          <ImportHeader parsed={parsed} name={name} no={no} edits={headerEdits} onEdit={(key, text) => setHeaderEdits(e => ({ ...e, [key]: text }))} />
        </section>
        <section aria-label="Detailed info" className="min-w-0 rounded-xl border border-line">
          <h3 className="border-b border-line bg-subtle px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-[#64283A] dark:text-[#D4A847]">Detailed info</h3>
          <div className="p-3">

      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Match summary">
        <Chip label="Items on bill" value={counts.onBill} tone="border-line bg-surface" />
        <Chip label="Matched" value={counts.matched} note={counts.toCheck ? `${counts.toCheck} to check` : ''} tone="border-emerald-300 bg-emerald-50 text-emerald-800" />
        <Chip label="Failed to match" value={counts.failed} tone={counts.failed ? 'border-red-300 bg-red-50 text-red-700' : 'border-line bg-surface text-stone-500'} />
        {counts.added > 0 && <Chip label="Added by hand" value={counts.added} tone="border-line bg-surface" />}
        {counts.skipped > 0 && <Chip label="Skipped" value={counts.skipped} tone="border-line bg-surface text-stone-500" />}
      </div>

      {parsed.warnings.map(w => (
        <div key={w} className="mb-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-800" role="alert"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{w}</div>
      ))}
      <datalist id="import-items">{items.map(i => <option key={i.code} value={i.code}>{`${i.name} ${i.pkg}`}</option>)}</datalist>

      <div className="overflow-x-auto">
        <table className={cn('w-full text-xs', details ? 'min-w-[1250px]' : 'min-w-[760px]')}>
          <thead className="bg-subtle text-stone-600 dark:text-stone-300">
            <tr>
              <th className={th}>S.No</th><th className={th}>Item name on the bill</th>{details && <th className={`${th} text-right`}>Size (ml)</th>}
              {details && <th className={`${th} text-right`}>Rate for CB</th>}{details && <th className={`${th} text-right`}>CBs</th>}{details && <th className={`${th} text-right`}>Btls</th>}
              <th className={`${th} text-right`}>Amount</th>{details && <th className={`${th} text-right`}>AROED</th>}
              <th className={th}>Status</th><th className={th}>Matched item (Item Master)</th>
              <th className={`${th} text-right`}>Qty (btls)</th><th className={`${th} text-right`}>Rate / btl</th><th className={th}>Skip</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {lines.map((l) => {
              const status = lineStatus(l);
              const known = byCode.get(l.code);
              return (
                <tr key={l.id} className={cn('align-top', l.skip && 'opacity-40')}>
                  <td className="px-2 py-2 tabular-nums">{l.sl_no}</td>
                  <td className="px-2 py-2">
                    <textarea
                      rows={2} aria-label={`Name for S.No ${l.sl_no}`} disabled={l.skip} value={l.description} placeholder={l.manual ? 'Added by hand' : ''}
                      onChange={e => patch(l.id, { description: e.target.value })} className={cn(cellInput, 'min-w-[180px] max-w-[260px] resize-none')}
                    />
                  </td>
                  {details && <td className="px-2 py-2">{num2('pack_ml', l, 'w-16')}</td>}
                  {details && <td className="px-2 py-2">{num2('rateCb', l, 'w-24')}</td>}
                  {details && <td className="px-2 py-2">{num2('cbs', l, 'w-14')}</td>}
                  {details && <td className="px-2 py-2">{num2('btls', l, 'w-14')}</td>}
                  <td className="px-2 py-2">{num2('amount', l, 'w-24')}</td>
                  {details && <td className="px-2 py-2">{num2('aroed', l, 'w-16')}</td>}
                  <td className="px-2 py-2"><span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', l.skip ? 'bg-stone-200 text-stone-600' : TONE[status])}>{l.skip ? 'Skipped' : LABEL[status]}</span></td>
                  <td className="min-w-[260px] px-2 py-2">
                    <select
                      aria-label={`Item for S.No ${l.sl_no}`} disabled={l.skip} className={cellInput} value={l.candidates.some(c => c.code === l.code) ? l.code : ''}
                      onChange={e => pick(l, e.target.value)}
                    >
                      <option value="">{l.candidates.length ? '— choose —' : '— no close item —'}</option>
                      {l.candidates.map(c => <option key={c.code} value={c.code}>{`${c.name} (${Math.round(c.score * 100)}%)`}</option>)}
                    </select>
                    <input
                      aria-label={`Any other item for S.No ${l.sl_no}`} list="import-items" disabled={l.skip} placeholder="…or type an item code" className={cn(cellInput, 'mt-1')}
                      onChange={e => { const code = e.target.value.trim(); if (byCode.has(code)) pick(l, code); }}
                    />
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-stone-500">
                      {known && <span>{known.code} · {known.name}</span>}
                      {status === 'suggest' && !l.skip && <button className="font-semibold text-emerald-700 underline" onClick={() => patch(l.id, { checked: true })}>Confirm this item</button>}
                      {!l.code && !l.skip && canAddItem && l.description && <button className="font-semibold text-[#64283A] underline dark:text-[#D4A847]" onClick={() => setCreating(l)}>Add to Item Master</button>}
                    </div>
                  </td>
                  <td className="px-2 py-2">{num2('qty', l)}</td>
                  <td className="px-2 py-2">{num2('rate', l, 'w-24')}</td>
                  <td className="px-2 py-2"><input type="checkbox" aria-label={`Skip S.No ${l.sl_no}`} checked={l.skip} onChange={e => patch(l.id, { skip: e.target.checked })} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showAdd && <button type="button" onClick={() => setLines(ls => [...ls, manualLine(ls)])} className={cn(secondaryButton, 'mt-3')}><Plus size={14} /> Add item</button>}
          </div>
        </section>
      </div>

      <div className="mt-3 flex justify-end gap-6 text-xs">
        <span>Lines total <b className="tabular-nums">{money(total)}</b></span>
        {invValue > 0 && <span className={Math.abs(total - invValue) > 1 ? 'text-amber-700' : 'text-emerald-700'}>Invoice value <b className="tabular-nums">{money(invValue)}</b> (difference before tax {money(invValue - total)})</span>}
      </div>

      {creating && (
        <NewItemDialog
          line={creating} rate={creating.rate} onClose={() => setCreating(null)}
          onSaved={async (code) => { await loadStockItems().catch(() => undefined); pick(creating, code); setCreating(null); }}
        />
      )}
      <div className="sticky bottom-0 mt-3 flex items-center justify-end gap-3 border-t border-line bg-surface py-2">
        <span className={cn('mr-auto text-[11px]', problem ? 'text-red-600' : 'text-stone-500')} role={problem ? 'alert' : undefined}>
          {problem || `${live.length} line${live.length === 1 ? '' : 's'} will go onto the bill. Nothing is saved until you press Save on the bill.`}
        </span>
        <button type="button" disabled={!!problem} className={cn(primaryButton, 'disabled:opacity-50')} onClick={() => onApply({ header: h, lines: live })}>{applyLabel}</button>
      </div>
    </div>
  );
}

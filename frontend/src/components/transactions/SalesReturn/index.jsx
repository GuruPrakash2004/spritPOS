// Sales Return, as the desktop's screen: it opens in View mode (New, Close and the record buttons), New or Edit turns the bar
// into Save and Cancel, and the saved return is shown again afterwards. Bottles go back into stock. F4 adds an item, Alt+A a
// blank row, Ctrl+S saves. "Against Invoice" (web only, optional) limits the return to what that bill sold.

import { useEffect, useMemo, useRef, useState } from 'react';
import { PlusCircle } from 'lucide-react';
import WithHistory from '../DocHistoryPanel';
import ItemPickerModal from '../ItemPickerModal';
import QtyGrid from '../QtyGrid';
import { qtyRow, qtyRowsOf, useQtyRows } from '../useQtyRows';
import PrintDialog from '../../print/PrintDialog';
import DateInput from '../../common/DateInput';
import DefinedExtras from '../../masters/DefinedExtras';
import { toastStore } from '../../common/toastStore';
import { useDocHeader } from '../../docs/useDocHeader';
import { errorText, getItems, getNextNumber, getSalesCounters, getSalesPersons, listSalesInvoices, saveStockDocument, todayIso, updateDocument } from '../../../lib/api';
import { applyGridDefinition } from '../../../lib/billGrid';
import { captionOf } from '../../../lib/captions';
import { downloadDocTemplate, readDocLines } from '../../../lib/docExcel';
import { useDocSettings } from '../../../lib/docSettings';
import { enterMovesNext, useShortcuts } from '../../../lib/keys';
import { lineBody, lineFields, lineProblem, workedLines } from '../../../lib/lineExtras';
import { afterSavePlan } from '../../../lib/printing';
import { useColumnTone } from '../../../hooks/useColumnTone';
import { badge, field, label as labelClass, money, pageTitle, panel, secondaryButton } from '../../../lib/styles';

const ENDPOINT = '/transactions/sales-return';
const GRID_COLS = [
  ['no', 'Sl No', null, 'w-16'], ['code', 'Item Code', null, 'w-40'], ['name', 'Item Name', null, 'min-w-64'], ['uom', 'UOM', null, 'w-20'],
  ['qty', 'SR Qty', 'SRQTY', 'w-28'], ['rate', 'SR Rate', 'SRRATE', 'w-32'], ['amount', 'SR Amt', 'SRAMT', 'w-32'],
];
const GRID_KEEP = new Set(['no', 'code', 'name', 'qty', 'rate']);
const OWN_CODES = new Set(['billsystem', 'scid', 'spid', 'totamt']);
const OWN_KEYS = ['date'];
/** The rate a line is priced at: the typed (or saved) one, else the item's MRP. */
const rateOf = (row, item) => (row.rate !== '' ? Number(row.rate) : item?.mrp ?? 0);

/** Renders the sales return screen. */
export default function SalesReturn() {
  const [mode, setMode] = useState('View');
  const [shown, setShown] = useState(null);
  const [date, setDate] = useState(todayIso());
  const [counter, setCounter] = useState('');
  const [person, setPerson] = useState('');
  const [against, setAgainst] = useState('');
  const [remarks, setRemarks] = useState('');
  const [counters, setCounters] = useState([]);
  const [persons, setPersons] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [items, setItems] = useState([]);
  const [nextNo, setNextNo] = useState('');
  const [picking, setPicking] = useState(false);
  const [printNo, setPrintNo] = useState(null);
  const { rows, setRows, change, remove, push, confirm, dialog } = useQtyRows();
  const settings = useDocSettings('sales_return');
  const dateLocked = !settings.allow_edit_date;
  const view = mode === 'View';
  const byCode = useMemo(() => new Map(items.map(i => [i.code, i])), [items]);
  const filled = rows.filter(r => r.item_code);
  /** A line as the totals and formulas see it. */
  const priced = (r) => ({ item_code: r.item_code, qty: Number(r.qty) || 0, rate: rateOf(r, byCode.get(r.item_code)), cases: 0, bottles: Number(r.qty) || 0 });
  const docLines = filled.map(priced);
  const doc = useDocHeader('TrnHdrSR', { skip: OWN_KEYS, lines: docLines, itemOf: code => byCode.get(code), idPrefix: 'sr' });
  const screen = doc.screen;
  const cap = (code, fallback) => captionOf(screen, code, fallback);
  const tone = useColumnTone('TrnHdrSR');
  const cols = useMemo(() => applyGridDefinition(GRID_COLS, screen, GRID_KEEP), [screen]);
  const added = useMemo(() => lineFields(screen), [screen]);
  const worked = workedLines(screen, rows.map(r => ({ ...r, ...priced(r) })), r => byCode.get(r.item_code));
  const extraBoxes = { ...doc, fields: doc.fields.filter(f => !OWN_CODES.has(f.key.toLowerCase())) };
  const total = view && shown ? shown.totals?.net ?? 0 : docLines.reduce((sum, l) => sum + l.qty * l.rate, 0);
  const invoice = invoices.find(i => i.doc_no === against);
  const importOn = Boolean(screen?.flags?.allow_import_export);
  const picker = useRef(null);

  useEffect(() => {
    getItems().then(list => setItems(list.filter(i => i.active))).catch(e => toastStore.add('error', errorText(e)));
    getSalesCounters().then(list => setCounters(list.filter(c => !c.inactive))).catch(() => undefined);
    getSalesPersons().then(setPersons).catch(() => undefined);
    // The invoices of the last year, not every bill ever made.
    const from = new Date(Date.now() - 365 * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    listSalesInvoices('SAVED', from, todayIso()).then(setInvoices).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (mode !== 'New') return;
    getNextNumber('sales_return').then(n => setNextNo(n.doc_no)).catch(() => setNextNo(''));
  }, [mode]);

  /** Puts a saved return (or nothing) into the boxes. */
  const fill = (saved) => {
    setShown(saved);
    setDate(saved?.date ?? todayIso());
    setCounter(saved?.counter ?? '');
    setPerson(saved?.salesperson ?? '');
    setAgainst(saved?.against_invoice ?? '');
    setRemarks(saved?.remarks ?? '');
    setRows(saved ? qtyRowsOf(saved.lines) : []);
    doc.load(saved?.extras);
  };
  /** Back to View mode, showing `saved`. */
  const backToView = (saved) => { setMode('View'); fill(saved ?? null); };
  /** A blank return to enter. */
  const startNew = () => { fill(null); setMode('New'); };
  /** A saved return picked with the record buttons or the List window. */
  const showSaved = (saved) => { if (view) fill(saved); };
  /** The saved return goes onto the screen to be changed; Save keeps its number. */
  const edit = (saved) => {
    const gone = (saved.lines ?? []).find(l => !byCode.has(l.item_code));
    if (gone) return toastStore.add('error', `${saved.doc_no} has an item (${gone.item_code}) that is no longer an active item, so it can't be edited here.`);
    fill(saved);
    setMode('Edit');
  };
  /** Cancel: what was typed is thrown away. */
  const cancel = async () => {
    if (filled.length && !(await confirm(mode === 'Edit' ? `Stop editing ${shown.doc_no}? Your changes are thrown away.` : 'Cancel this sales return? Unsaved entries will be cleared.'))) return;
    backToView(mode === 'Edit' ? shown : null);
  };
  /** F4: pick an item. */
  const openPicker = () => setPicking(true);
  /** The picked item becomes a line. */
  const pick = (picked) => {
    setPicking(false);
    const item = byCode.get(picked.code);
    if (item) push(qtyRow({ item_code: item.code, code: item.code, name: item.name }), 'qty');
  };
  /** Lines from an Excel sheet of item code and quantity. */
  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const next = [], skipped = [];
      for (const r of await readDocLines(file)) {
        const item = byCode.get(r.code) ?? items.find(i => i.code.toUpperCase() === r.code);
        if (!item) skipped.push(`Item code '${r.code}' does not exist or is inactive!`);
        else if (!(r.qty > 0)) skipped.push(`${r.code}: Please enter the qty greater then 0`);
        else next.push(qtyRow({ item_code: item.code, code: item.code, name: item.name, qty: String(r.qty) }));
      }
      setRows(next);
      toastStore.add(skipped.length ? 'error' : 'ok', `${next.length} item(s) imported from Excel.${skipped.length ? ` Skipped: ${skipped.slice(0, 3).join('; ')}` : ''}`);
    } catch (err) { toastStore.add('error', errorText(err)); }
  };

  /** Save, then show the saved return in View mode. */
  const save = async () => {
    const wrong = !filled.length ? 'Add at least one item.'
      : filled.some(r => !(Number(r.qty) > 0)) ? 'Every item needs a quantity above zero.'
        : lineProblem(added, filled) ?? (extraBoxes.fields.length && !doc.check() ? 'Fill the additional details marked in red.' : null);
    if (wrong) return toastStore.add('error', wrong);
    const editing = mode === 'Edit';
    const body = {
      ...doc.body(), date: editing ? shown.date : (dateLocked ? todayIso() : date), against_invoice: against || null, customer: invoice?.customer ?? shown?.customer ?? 'CASH', remarks,
      // "" clears what the saved return had; null leaves it to the invoice it is against.
      counter: counter || (editing && shown.counter ? '' : null), salesperson: person || (editing && shown.salesperson ? '' : null),
      lines: filled.map(r => ({ item_code: r.item_code, cases: 0, bottles: Number(r.qty), ...(r.rate !== '' ? { rate: Number(r.rate) } : {}), ...lineBody(added, r) })),
    };
    const said = editing ? `Sales Return ${shown.doc_no} will be updated when this closes.` : `Sales Return with ${filled.length} items will be saved when this closes.`;
    if (!(await toastStore.defer('ok', said, editing ? 'Update cancelled. Nothing was changed.' : 'Save cancelled. Nothing was changed.'))) return;
    try {
      const saved = await (editing ? updateDocument(`${ENDPOINT}/${shown.doc_no}`, body) : saveStockDocument(ENDPOINT, body));
      toastStore.add('ok', `Sales Return ${saved.doc_no} ${editing ? 'updated' : 'saved'} — ${saved.totals.qty} bottles.`);
      backToView(saved);
      const { plan } = await afterSavePlan('sales_return', settings.after_save, false);
      if (plan === 'dialog' || plan === 'direct' || (plan === 'ask' && await confirm(`Do you want to print Sales Return ${saved.doc_no}?`))) setPrintNo(saved.doc_no);
    } catch (e) { toastStore.add('error', errorText(e)); }
  };

  useShortcuts({
    'Mod+S': () => { if (!view) void save(); },
    F4: () => { if (!view) openPicker(); },
    'Alt+A': () => { if (!view) push(qtyRow()); },
  });

  /** A choice box of the right-hand panel. */
  const choice = (id, caption, value, set, options) => (
    <div>
      <label className={labelClass} htmlFor={id}>{caption}</label>
      <select id={id} value={value} onChange={e => set(e.target.value)} className={`${field} w-full`}>
        <option value="">{view ? '' : '— none —'}</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </div>
  );
  return (
    <WithHistory kind="sales_return" title="sales returns" navigate onNew={startNew} onEdit={edit} onView={showSaved} focusDoc={shown?.doc_no ?? ''}
      options={importOn ? [{ label: 'Excel Template', onClick: () => { void downloadDocTemplate('SR'); } }] : []}
      mode={view ? 'View' : 'Edit'} onSave={() => void save()} onCancel={() => void cancel()} onImport={importOn ? () => picker.current?.click() : undefined} importLabel="Import from Excel">
      <input ref={picker} type="file" hidden accept=".xlsx" onChange={e => void importFile(e)} />
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4" onKeyDown={e => enterMovesNext(e)}>
        {dialog}
        <div className="flex items-center gap-2">
          <h1 className={pageTitle}>Sales Return</h1>
          <span className={badge(view && shown?.status === 'CANCELLED' ? 'danger' : 'accent')}>{view ? (shown?.status === 'CANCELLED' ? 'Cancelled' : 'View') : mode === 'Edit' ? 'Editing' : 'New'}</span>
        </div>
        <fieldset disabled={view} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section aria-label="Return details" className={`${panel} grid content-start gap-4 p-5 sm:grid-cols-2`}>
              <div><label className={labelClass} htmlFor="sr-no">{mode === 'New' ? 'Next SR No.' : 'SR No.'}</label><input id="sr-no" readOnly disabled value={mode === 'New' ? nextNo : shown?.doc_no ?? ''} className={`${field} w-full font-mono`} /></div>
              <div><label className={labelClass} htmlFor="sr-date">Date</label><DateInput id="sr-date" value={mode === 'New' && dateLocked ? todayIso() : date} disabled={dateLocked || mode === 'Edit'} onChange={e => setDate(e.target.value)} className={`${field} w-full tabular-nums`} /></div>
              <div>
                <label className={labelClass} htmlFor="sr-inv">Against Invoice</label>
                <select id="sr-inv" value={against} onChange={e => setAgainst(e.target.value)} className={`${field} w-full font-mono`}>
                  <option value="">{view ? '' : '— none —'}</option>
                  {against && !invoice && <option value={against}>{against}</option>}
                  {invoices.map(i => <option key={i.doc_no} value={i.doc_no}>{i.doc_no} • {i.customer}</option>)}
                </select>
                {!view && invoice && <p className="mt-1 text-xs text-stone-500">Bill had: {invoice.lines.map(l => `${l.item_code} × ${l.qty}`).join(', ')}</p>}
              </div>
              <div><label className={labelClass} htmlFor="sr-rmk">Reason</label><input id="sr-rmk" value={remarks} maxLength={500} onChange={e => setRemarks(e.target.value)} className={`${field} w-full`} /></div>
            </section>
            <section aria-label="Other details" className={`${panel} content-start space-y-3 p-5`}>
              <div><label className={labelClass} htmlFor="sr-sys">{cap('BILLSYSTEM', 'Bill System')}</label><input id="sr-sys" readOnly tabIndex={-1} value={view ? shown?.bill_system ?? '' : 'WEB'} className={`${field} w-full`} /></div>
              {choice('sr-counter', cap('SCID', 'Sales Counter'), counter, setCounter, counters.map(c => [c.code, c.name || c.code]))}
              {choice('sr-person', cap('SPID', 'Sales Person'), person, setPerson, persons.map(p => [p, p]))}
              {extraBoxes.fields.length > 0 && <DefinedExtras compact fields={extraBoxes.fields} form={doc.form} onChange={doc.setForm} errors={doc.errors} idPrefix="sr" />}
            </section>
          </div>

          <section className={`${panel} overflow-hidden`} aria-label="Items">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <button type="button" onClick={openPicker} className={secondaryButton}><PlusCircle size={14} />Add item (F4)</button>
              <span className="ml-auto pr-1 text-xs tabular-nums text-stone-500">{filled.length} items · {docLines.reduce((n, l) => n + l.qty, 0)} qty</span>
            </div>
            <div className="min-h-[320px]"><QtyGrid tableKey="sales-return" cols={cols} rows={rows} items={items} rateOf={rateOf} added={added} worked={worked} tone={tone} onChange={change} onRemove={r => void remove(r)} /></div>
          </section>

          <section aria-label="Totals" className={`${panel} w-full space-y-2 self-end p-4 text-xs lg:w-[380px]`}>
            <div className="flex items-center justify-between gap-3 font-semibold"><span>{cap('TOTAMT', 'Total Amount')}</span><input readOnly tabIndex={-1} aria-label="Total Amount" value={money(total)} className={`${field} w-40 py-1 text-right tabular-nums`} /></div>
          </section>
        </fieldset>
        {picking && <ItemPickerModal onPick={pick} onClose={() => setPicking(false)} />}
        {printNo && <PrintDialog kind="sales_return" docNo={printNo} title={`Print Sales Return (${printNo})`} onClose={() => setPrintNo(null)} />}
      </div>
    </WithHistory>
  );
}

// Purchase Indent, as the desktop's screen: it opens in View mode (New, Close, Options and the record buttons), New or Edit
// turns the bar into Save and Cancel, and the saved indent is shown again afterwards. It moves no stock; a Purchase Bill
// copies its lines. F4 adds an item, Alt+A a blank row, Ctrl+S saves.

import { useEffect, useMemo, useRef, useState } from 'react';
import { PlusCircle, UserPlus } from 'lucide-react';
import WithHistory from '../DocHistoryPanel';
import ItemPickerModal from '../ItemPickerModal';
import PrintDialog from '../../print/PrintDialog';
import DateInput from '../../common/DateInput';
import DefinedExtras from '../../masters/DefinedExtras';
import { toastStore } from '../../common/toastStore';
import { useConfirm } from '../../common/ConfirmDialog';
import { useDocHeader } from '../../docs/useDocHeader';
import IndentGrid from './IndentGrid';
import { GRID_COLS, GRID_KEEP, itemRow, newRow, rowQty, rowsOf, sentLines } from './indentRows';
import { errorText, getItems, getNextNumber, getSuppliers, saveStockDocument, todayIso, updateDocument } from '../../../lib/api';
import { applyGridDefinition } from '../../../lib/billGrid';
import { captionOf } from '../../../lib/captions';
import { downloadDocTemplate, readDocLines } from '../../../lib/docExcel';
import { useDocSettings } from '../../../lib/docSettings';
import { numberToWords } from '../../../lib/formatters';
import { enterMovesNext, useShortcuts } from '../../../lib/keys';
import { lineFields, lineProblem, workedLines } from '../../../lib/lineExtras';
import { afterSavePlan } from '../../../lib/printing';
import { useColumnTone } from '../../../hooks/useColumnTone';
import { badge, field, label as labelClass, money, pageTitle, panel, secondaryButton } from '../../../lib/styles';

const ENDPOINT = '/transactions/purchase-indent';
/** Header / footer / total columns this screen draws itself; anything else the designer adds goes under "Additional details". */
const OWN_CODES = new Set(['billsystem', 'amtinwrds', 'rmks', 'totamt', 'othamt', 'grndtot']);
const OWN_KEYS = ['date', 'supplier', 'remarks', 'other'];

/** Renders the purchase indent screen. */
export default function PurchaseIndent() {
  const [mode, setMode] = useState('View');
  const [shown, setShown] = useState(null);   // the saved indent on screen in View mode, or the one being edited
  const [date, setDate] = useState(todayIso());
  const [supplier, setSupplier] = useState('');
  const [rows, setRows] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [other, setOther] = useState('');
  const [suppliers, setSuppliers] = useState([]);
  const [items, setItems] = useState([]);
  const [nextNo, setNextNo] = useState('');
  const [picking, setPicking] = useState(false);
  const [printNo, setPrintNo] = useState(null);
  const settings = useDocSettings('purchase_indent');
  const dateLocked = !settings.allow_edit_date;
  const { confirm, dialog: confirmDialog } = useConfirm();
  const view = mode === 'View';
  const byCode = useMemo(() => new Map(items.map(i => [i.code, i])), [items]);
  const filled = rows.filter(r => r.item_code);
  const docLines = filled.map(r => ({ item_code: r.item_code, qty: rowQty(r, byCode.get(r.item_code)), rate: r.rate, cases: r.cases, bottles: r.bottles }));
  const doc = useDocHeader('TrnHdrPI', { skip: OWN_KEYS, lines: docLines, itemOf: code => byCode.get(code), idPrefix: 'pi', given: { OTHAMT: Number(other) || 0 } });
  const screen = doc.screen;
  const cap = (code, fallback) => captionOf(screen, code, fallback);
  const tone = useColumnTone('TrnHdrPI');
  const cols = useMemo(() => applyGridDefinition(GRID_COLS, screen, GRID_KEEP), [screen]);
  const added = useMemo(() => lineFields(screen), [screen]);
  const worked = workedLines(screen, rows.map(r => ({ ...r, qty: rowQty(r, byCode.get(r.item_code)) })), r => byCode.get(r.item_code));
  const extraBoxes = { ...doc, fields: doc.fields.filter(f => !OWN_CODES.has(f.key.toLowerCase())) };
  const total = docLines.reduce((sum, l) => sum + l.qty * l.rate, 0);
  const grand = Math.round((total + (Number(other) || 0)) * 100) / 100;
  const supplierRow = suppliers.find(s => s.code === supplier || s.name === supplier);
  const importOn = Boolean(screen?.flags?.allow_import_export);
  const picker = useRef(null);
  const focusNext = useRef('');

  useEffect(() => {
    getSuppliers().then(setSuppliers).catch(e => toastStore.add('error', errorText(e)));
    getItems().then(list => setItems(list.filter(i => i.active))).catch(e => toastStore.add('error', errorText(e)));
  }, []);
  useEffect(() => {
    if (mode !== 'New') return;
    getNextNumber('purchase_indent').then(n => setNextNo(n.doc_no)).catch(() => setNextNo(''));
  }, [mode]);
  useEffect(() => {
    if (focusNext.current) document.querySelector(focusNext.current)?.focus();
    focusNext.current = '';
  });

  /** Puts a saved indent (or nothing) into the boxes. */
  const fill = (saved) => {
    setShown(saved);
    setDate(saved?.date ?? todayIso());
    setSupplier(saved ? (suppliers.find(s => s.code === saved.supplier)?.name ?? saved.supplier ?? '') : '');
    setRows(saved ? rowsOf(saved) : []);
    setRemarks(saved?.remarks ?? '');
    setOther(saved?.totals?.other ? String(saved.totals.other) : '');
    doc.load(saved?.extras);
  };
  /** Back to View mode, showing `saved`. */
  const backToView = (saved) => { setMode('View'); fill(saved ?? null); };
  /** A blank indent to enter. */
  const startNew = () => { fill(null); setMode('New'); };
  /** A saved indent picked with the record buttons or the List window. */
  const showSaved = (saved) => { if (view) fill(saved); };
  /** The saved indent goes onto the screen to be changed; Save keeps its number. */
  const edit = (saved) => {
    const gone = (saved.lines ?? []).find(l => !byCode.has(l.item_code));
    if (gone) return toastStore.add('error', `${saved.doc_no} has an item (${gone.item_code}) that is no longer an active item, so it can't be edited here.`);
    fill(saved);
    setMode('Edit');
  };
  /** Cancel: what was typed is thrown away. */
  const cancel = async () => {
    if (filled.length && !(await confirm(mode === 'Edit' ? `Stop editing ${shown.doc_no}? Your changes are thrown away.` : 'Cancel this purchase indent? Unsaved entries will be cleared.'))) return;
    backToView(mode === 'Edit' ? shown : null);
  };

  /** Change one line. */
  const change = (uid, patch) => setRows(cur => cur.map(r => (r.uid === uid ? { ...r, ...patch } : r)));
  /** Remove a line, asking first when it holds an item. */
  const remove = async (row) => {
    if (row.item_code && !(await confirm(`Are you sure you want to delete the item '${row.name}'?`))) return;
    setRows(cur => cur.filter(r => r.uid !== row.uid));
  };
  /** Add a line; the cursor goes to it. */
  const push = (row, box) => { focusNext.current = `[data-pi-${box}="${row.uid}"]`; setRows(cur => [...cur, row]); };
  /** F4: pick an item (the supplier comes first, as in the desktop). */
  const openPicker = () => { if (!supplier.trim()) return toastStore.add('error', 'Select a supplier first.'); setPicking(true); };
  /** The picked item becomes a line. */
  const pick = (picked) => { setPicking(false); const item = byCode.get(picked.code); if (item) push(itemRow(item), 'cases'); };
  /** Lines from an Excel sheet of item code, quantity and rate. */
  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const read = await readDocLines(file);
      const next = [], skipped = [];
      for (const r of read) {
        const item = byCode.get(r.code) ?? items.find(i => i.code.toUpperCase() === r.code);
        if (!item) skipped.push(`Item code '${r.code}' does not exist or is inactive!`);
        else if (!(r.qty > 0)) skipped.push(`${r.code}: Please enter the qty greater then 0`);
        else next.push(itemRow(item, { bottles: r.qty, rate: r.rate ?? item.purchase_rate ?? 0 }));
      }
      setRows(next);
      toastStore.add(skipped.length ? 'error' : 'ok', `${next.length} item(s) imported from Excel.${skipped.length ? ` Skipped: ${skipped.slice(0, 3).join('; ')}` : ''}`);
    } catch (err) { toastStore.add('error', errorText(err)); }
  };

  /** The first thing that stops a save, or null. */
  const problem = () => {
    if (!supplierRow) return 'Select a supplier.';
    if (!filled.length) return 'Add at least one item.';
    if (filled.some(r => rowQty(r, byCode.get(r.item_code)) <= 0)) return 'Every item needs cases or bottles.';
    return lineProblem(added, filled) ?? (extraBoxes.fields.length && !doc.check() ? 'Fill the additional details marked in red.' : null);
  };
  /** Save, then show the saved indent in View mode. */
  const save = async () => {
    const wrong = problem();
    if (wrong) return toastStore.add('error', wrong);
    const own = doc.body();
    const body = { ...own, date: mode === 'Edit' ? shown.date : (dateLocked ? todayIso() : date), supplier: supplierRow.code, remarks, other: Number(other) || 0, lines: sentLines(filled, added) };
    const editing = mode === 'Edit';
    const said = editing ? `Purchase Indent ${shown.doc_no} will be updated when this closes.` : `Purchase Indent with ${filled.length} items will be saved when this closes.`;
    if (!(await toastStore.defer('ok', said, editing ? 'Update cancelled. Nothing was changed.' : 'Save cancelled. Nothing was changed.'))) return;
    try {
      const saved = await (editing ? updateDocument(`${ENDPOINT}/${shown.doc_no}`, body) : saveStockDocument(ENDPOINT, body));
      toastStore.add('ok', `Purchase Indent ${saved.doc_no} ${editing ? 'updated' : 'saved'} — ${saved.totals.qty} bottles.`);
      backToView(saved);
      const { plan } = await afterSavePlan('purchase_indent', settings.after_save, false);
      if (plan === 'dialog' || plan === 'direct' || (plan === 'ask' && await confirm(`Do you want to print Purchase Indent ${saved.doc_no}?`))) setPrintNo(saved.doc_no);
    } catch (e) { toastStore.add('error', errorText(e)); }
  };

  useShortcuts({
    'Mod+S': () => { if (!view) void save(); },
    F4: () => { if (!view) openPicker(); },
    'Alt+A': () => { if (!view) push(newRow(), 'code'); },
  });

  const money2 = (n) => <input readOnly tabIndex={-1} value={money(n)} className={`${field} w-40 py-1 text-right tabular-nums`} />;
  return (
    <WithHistory kind="purchase_indent" title="purchase indents" navigate onNew={startNew} onEdit={edit} onView={showSaved} focusDoc={shown?.doc_no ?? ''}
      options={importOn ? [{ label: 'Excel Template', onClick: () => { void downloadDocTemplate('PI'); } }] : []}
      mode={view ? 'View' : 'Edit'} onSave={() => void save()} onCancel={() => void cancel()} onImport={importOn ? () => picker.current?.click() : undefined} importLabel="Import from Excel">
      <input ref={picker} type="file" hidden accept=".xlsx" onChange={e => void importFile(e)} />
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4" onKeyDown={e => enterMovesNext(e)}>
        {confirmDialog}
        <div className="flex items-center gap-2">
          <h1 className={pageTitle}>Purchase Indent</h1>
          <span className={badge(view && shown?.status === 'CANCELLED' ? 'danger' : 'accent')}>{view ? (shown?.status === 'CANCELLED' ? 'Cancelled' : 'View') : mode === 'Edit' ? 'Editing' : 'New'}</span>
        </div>
        <fieldset disabled={view} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section aria-label="Indent details" className={`${panel} grid content-start gap-4 p-5 sm:grid-cols-2`}>
              <div><label className={labelClass} htmlFor="pi-no">{mode === 'New' ? 'Next PI No.' : 'PI No.'}</label><input id="pi-no" readOnly disabled value={mode === 'New' ? nextNo : shown?.doc_no ?? ''} className={`${field} w-full font-mono`} /></div>
              <div><label className={labelClass} htmlFor="pi-date">Date</label><DateInput id="pi-date" value={mode === 'New' && dateLocked ? todayIso() : date} disabled={dateLocked || mode === 'Edit'} onChange={e => setDate(e.target.value)} className={`${field} w-full tabular-nums`} /></div>
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="pi-sup">Supplier<span className="ml-0.5 text-red-600" aria-hidden="true">*</span></label>
                <div className="flex gap-2">
                  <input id="pi-sup" list="pi-suppliers" value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="Select or type supplier" className={`${field} w-full`} />
                  <button type="button" onClick={() => window.open('/supplier-master', '_blank', 'noopener')} className={secondaryButton} title="Add a new supplier in Supplier Master (opens in a new tab)"><UserPlus size={14} /><span className="hidden sm:inline">New</span></button>
                </div>
                <datalist id="pi-suppliers">{suppliers.map(s => <option key={s.code} value={s.name} />)}</datalist>
              </div>
              <div className="sm:col-span-2"><span className={labelClass}>Billing Address</span><p className="text-xs leading-relaxed text-stone-700 dark:text-stone-300">{supplierRow?.address || <span className="text-stone-400">—</span>}</p></div>
            </section>
            <section aria-label="Other details" className={`${panel} content-start space-y-3 p-5`}>
              <div><label className={labelClass} htmlFor="pi-sys">{cap('BILLSYSTEM', 'Bill System')}</label><input id="pi-sys" readOnly tabIndex={-1} value={view ? shown?.bill_system ?? '' : 'WEB'} className={`${field} w-full`} /></div>
              {extraBoxes.fields.length > 0 && <DefinedExtras compact fields={extraBoxes.fields} form={doc.form} onChange={doc.setForm} errors={doc.errors} idPrefix="pi" />}
            </section>
          </div>

          <section className={`${panel} overflow-hidden`} aria-label="Items">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <button type="button" onClick={openPicker} className={secondaryButton}><PlusCircle size={14} />Add item</button>
              <span className="ml-auto rounded bg-yellow-200 px-2 py-0.5 text-[11px] font-semibold text-red-700">Press F4 to Add Single Item</span>
              <span className="pr-1 text-xs tabular-nums text-stone-500">{filled.length} items · {docLines.reduce((n, l) => n + l.qty, 0)} qty</span>
            </div>
            <div className="min-h-[320px]"><IndentGrid cols={cols} rows={rows} items={items} added={added} worked={worked} tone={tone} onChange={change} onRemove={r => void remove(r)} /></div>
          </section>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section aria-label="Remarks" className={`${panel} space-y-3 p-4`}>
              <div><div className={labelClass}>{cap('AMTINWRDS', 'Amount In Words')}</div><p className="text-xs italic text-stone-700 dark:text-stone-300">{numberToWords(grand)}</p></div>
              <div><label htmlFor="pi-remarks" className={labelClass}>{cap('RMKS', 'Remarks')}</label><textarea id="pi-remarks" rows={2} maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} className={`${field} w-full`} /></div>
            </section>
            <section aria-label="Totals" className={`${panel} space-y-2 p-4 text-xs`}>
              <div className="flex items-center justify-between gap-3"><span>{cap('TOTAMT', 'Total Amount')}</span>{money2(total)}</div>
              <div className="flex items-center justify-between gap-3"><label htmlFor="pi-other">{cap('OTHAMT', 'Other Amount')}</label><input id="pi-other" inputMode="decimal" value={other} placeholder="0.00" onChange={e => { if (/^-?\d*\.?\d{0,2}$/.test(e.target.value)) setOther(e.target.value); }} className={`${field} w-40 py-1 text-right tabular-nums`} /></div>
              <div className="flex items-center justify-between gap-3 font-semibold"><span>{cap('GRNDTOT', 'Grand Total')}</span>{money2(grand)}</div>
            </section>
          </div>
        </fieldset>
        {picking && <ItemPickerModal onPick={pick} onClose={() => setPicking(false)} />}
        {printNo && <PrintDialog kind="purchase_indent" docNo={printNo} title={`Print Purchase Indent (${printNo})`} onClose={() => setPrintNo(null)} />}
      </div>
    </WithHistory>
  );
}

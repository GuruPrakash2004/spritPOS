// Quotation (legacy document 1282), as the desktop's screen: a priced offer to a customer; it changes no stock. It opens in View
// mode (New, Close, Options → Quotation for the slip, and the record buttons); New or Edit turns the bar into Save and Cancel.
// F4 adds an item, Alt+A a blank row, Ctrl+S saves. Kept in the shop's own tables (POST /transactions/quotation).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, UserPlus } from 'lucide-react';
import ActionBar, { ScreenFrame } from '../common/ActionBar';
import ListModal from '../common/ListModal';
import DateInput from '../common/DateInput';
import { toastStore } from '../common/toastStore';
import ItemPickerModal from '../transactions/ItemPickerModal';
import QtyGrid from '../transactions/QtyGrid';
import { qtyRow, qtyRowsOf, useQtyRows } from '../transactions/useQtyRows';
import BillExtras from '../transactions/BillExtras';
import { useBillExtras } from '../transactions/useBillExtras';
import PrintDialog from '../print/PrintDialog';
import { canDo, cancelQuotation, errorText, getCustomers, getItems, getQuotation, listQuotations, saveQuotation, todayIso, updateQuotation } from '../../lib/api';
import { numberToWords } from '../../lib/formatters';
import { enterMovesNext, useShortcuts } from '../../lib/keys';
import { goHome } from '../../lib/nav';
import { useCaptions } from '../../hooks/useCaptions';
import { badge, field, label as labelClass, money, pageTitle, panel, secondaryButton } from '../../lib/styles';

const COLUMNS = [
  ['no', 'Sl No', 'w-16'], ['code', 'Item Code', 'w-40'], ['name', 'Item Name', 'min-w-64'], ['uom', 'UOM', 'w-20'],
  ['qty', 'QTN Qty', 'w-28', 'QTNQTY'], ['rate', 'QTN Rate', 'w-32', 'QTNRATE'], ['amount', 'QTN Amt', 'w-32', 'QTNAMT'],
];
/** Days ago, as YYYY-MM-DD. */
const days = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
/** Rounded to paise. */
const paise = (n) => Math.round(n * 100) / 100;
/** The rate a line is priced at: the typed one, else the item's MRP. */
const rateOf = (row, item) => (row.rate !== '' ? Number(row.rate) : item?.mrp ?? 0);

/** Renders the quotation screen. */
export default function Quotation() {
  const [mode, setMode] = useState('View');
  const [shown, setShown] = useState(null);
  const [date, setDate] = useState(todayIso());
  const [customer, setCustomer] = useState('CASH');
  const [stype, setStype] = useState('CASH');
  const [card, setCard] = useState('');
  const [remarks, setRemarks] = useState('');
  const [items, setItems] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [printNo, setPrintNo] = useState(null);
  const [all, setAll] = useState(null);   // the last year's quotations, for the record buttons and the List window
  const [listOpen, setListOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const { rows, setRows, change, remove, push, confirm, dialog } = useQtyRows();
  const extras = useBillExtras('TrnHdrQTN', 'q');
  const cap = useCaptions('TrnHdrQTN');
  const view = mode === 'View';
  const byCode = useMemo(() => new Map(items.map(i => [i.code, i])), [items]);
  const filled = rows.filter(r => r.item_code);
  /** A line's amount. */
  const amountOf = (r) => paise((Number(r.qty) || 0) * rateOf(r, byCode.get(r.item_code)));
  const total = view ? shown?.subtotal ?? shown?.total ?? 0 : paise(filled.reduce((sum, r) => sum + amountOf(r), 0));
  const cardAmount = view ? shown?.card_amount ?? 0 : Number(card) || 0;
  const cashAmount = view ? shown?.cash_amount ?? 0 : paise(total - cardAmount);
  const grand = view ? shown?.total ?? 0 : Math.round(total * 2) / 2;   // the designer's Grand Total rounds to 50 paise
  const qty = filled.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  const customerRow = customers.find(c => c.code === customer);
  const address = [customerRow?.address, customerRow?.city].filter(Boolean).join(', ');
  const cols = COLUMNS.map(([id, caption, width, code]) => ({ id, width, code, caption: code ? cap(code, caption) : caption }));

  const reload = useCallback(() => listQuotations(days(365), todayIso()).then(setAll).catch(e => { setAll([]); toastStore.add('error', errorText(e)); }), []);
  useEffect(() => {
    getItems().then(l => setItems(l.filter(i => i.active !== false))).catch(e => toastStore.add('error', errorText(e)));
    getCustomers().then(setCustomers).catch(() => undefined);
    void reload();
  }, [reload]);

  /** Puts a saved quotation (or nothing) into the boxes. */
  const fill = (q) => {
    const cust = q && customers.find(c => (c.name || c.code) === q.customer || c.code === q.customer);
    setShown(q);
    setDate(q?.date ?? todayIso());
    setCustomer(cust ? cust.code : q?.customer || 'CASH');   // a name that is not in Customer Master is kept as it is
    setStype(q?.stype ?? 'CASH');
    setCard(q?.card_amount ? String(q.card_amount) : '');
    setRemarks(q?.remarks ?? '');
    setRows(q ? qtyRowsOf(q.lines) : []);
    if (q) extras.load(q.extras); else extras.refresh();
  };
  /** Back to View mode, showing `q`. */
  const backToView = (q) => { setMode('View'); fill(q ?? null); };
  /** A blank quotation to enter. */
  const startNew = () => { fill(null); setMode('New'); };
  /** The shown quotation goes into the boxes to be changed. */
  const startEdit = () => { fill(shown); setMode('Edit'); };
  /** Cancel entry: what was typed is thrown away. */
  const stop = async () => {
    if (filled.length && !(await confirm(mode === 'Edit' ? `Stop editing ${shown.doc_no}? Your changes are thrown away.` : 'Cancel this quotation? Unsaved entries will be cleared.'))) return;
    backToView(mode === 'Edit' ? shown : null);
  };
  /** Show a saved quotation. */
  const open = (id) => getQuotation(id).then(fill).catch(e => toastStore.add('error', errorText(e)));
  const walk = [...(all ?? [])].reverse();   // oldest first
  const at = shown ? walk.findIndex(q => q.id === shown.id) : -1;
  /** First / Previous / Next / Last. */
  const step = (to) => { if (walk[to]) void open(walk[to].id); };

  /** Save, then show the saved quotation in View mode. */
  const save = async () => {
    if (!filled.length) return toastStore.add('error', 'Add at least one item.');
    if (filled.some(r => !(Number(r.qty) > 0))) return toastStore.add('error', 'Every item needs a quantity above zero.');
    if (cardAmount > total) return toastStore.add('error', 'The Card Amount is more than the total.');
    if (!extras.check()) return toastStore.add('error', 'Fill the additional details marked in red.');
    const editing = mode === 'Edit';
    const body = { ...(extras.fields.length ? { extras: extras.body() } : {}), date, customer, remarks, stype, card_amount: cardAmount,
      lines: filled.map(r => ({ item_code: r.item_code, qty: Number(r.qty), ...(r.rate !== '' ? { rate: Number(r.rate) } : {}) })) };
    if (!(await toastStore.defer('ok', `Quotation${editing ? ` ${shown.doc_no}` : ''} of ₹ ${money(grand)} will be saved when this closes.`, 'Save cancelled. Nothing was changed.'))) return;
    try {
      const q = await (editing ? updateQuotation(shown.id, body) : saveQuotation(body));
      toastStore.add('ok', `Quotation ${q.doc_no} saved — ₹ ${money(q.total)}.`);
      backToView(q);
      void reload();
    } catch (e) { toastStore.add('error', errorText(e)); }
  };
  /** Cancel the shown quotation. */
  const cancelDoc = async () => {
    if (!(await confirm(`Are you sure to CANCEL Quotation ${shown.doc_no}?`))) return;
    if (!(await toastStore.defer('delete', `Quotation ${shown.doc_no} will be cancelled when this closes.`, 'Cancel stopped. The quotation is unchanged.'))) return;
    cancelQuotation(shown.id).then(done => { toastStore.add('ok', `Quotation ${done.doc_no} cancelled.`); fill(done); void reload(); })
      .catch(e => toastStore.add('error', errorText(e)));
  };
  /** Options → Quotation: the desktop's format (fmtQTN) of the quotation on screen, in the print preview. */
  const printShown = () => (shown ? setPrintNo(shown.doc_no) : toastStore.add('error', 'Open a saved quotation first.'));
  /** The picked item becomes a line. */
  const pick = (picked) => {
    setPicking(false);
    const item = byCode.get(picked.code);
    if (item) push(qtyRow({ item_code: item.code, code: item.code, name: item.name }), 'qty');
  };

  useShortcuts({
    'Mod+S': () => { if (!view) void save(); },
    F4: () => { if (!view) setPicking(true); },
    'Alt+A': () => { if (!view) push(qtyRow()); },
  });

  const usable = !!shown && shown.status !== 'CANCELLED';
  const bar = (
    <ActionBar
      mode={view ? 'View' : 'Edit'} onNew={canDo('Quotation', 'add') ? startNew : undefined}
      onEdit={canDo('Quotation', 'edit') ? startEdit : undefined} canEdit={usable} noEditReason="Open a saved one from the list first (a cancelled one can't be edited)"
      onDelete={canDo('Quotation', 'delete') ? () => shown && void cancelDoc() : undefined} canDelete={usable} deleteLabel="Cancel Quotation" noDeleteReason="Open a saved one from the list first (it must not be cancelled already)"
      onSave={() => void save()} onCancel={() => void stop()} onList={() => { setListOpen(true); void reload(); }} onClose={goHome}
      options={[{ label: 'Quotation', onClick: printShown }]}
      nav={{ onFirst: () => step(0), onPrev: () => step(at < 0 ? walk.length - 1 : Math.max(0, at - 1)), onNext: () => step(at < 0 ? 0 : Math.min(walk.length - 1, at + 1)), onLast: () => step(walk.length - 1),
        onFind: () => { setListOpen(true); void reload(); }, atStart: !walk.length || at === 0, atEnd: !walk.length || at === walk.length - 1, label: at >= 0 ? `${at + 1} / ${walk.length}` : '' }}
    />
  );

  /** A read-only amount box. */
  const amount = (code, caption, value) => (
    <div className="flex items-center justify-between gap-3"><span>{cap(code, caption)}</span><input readOnly tabIndex={-1} aria-label={caption} value={money(value)} className={`${field} w-40 py-1 text-right tabular-nums`} /></div>
  );
  return (
    <ScreenFrame bar={bar}>
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4" onKeyDown={e => enterMovesNext(e)}>
        {listOpen && (
          <ListModal title="Quotation" subtitle="Listing of the last 365 days" columns={[{ key: 'doc_no', label: 'Quotation No' }, { key: 'date', label: 'Date' }, { key: 'customer', label: 'Customer' }, { key: 'qty', label: 'Qty', kind: 'number' }, { key: 'total', label: 'Amount', kind: 'money' }, { key: 'status', label: 'Status' }, { key: 'added_by', label: 'Added By' }]} defaultKeys={['doc_no', 'date', 'customer', 'total', 'status']}
            rows={all ?? []} rowKey={r => r.id} loading={all === null} storageKey="quotation" exportName="Quotation" onRefresh={() => void reload()}
            onOpen={r => { if (view) void open(r.id); }} onClose={() => setListOpen(false)} />
        )}
        {dialog}
        <div className="flex items-center gap-2">
          <h1 className={pageTitle}>Quotation</h1>
          <span className={badge(view && shown?.status === 'CANCELLED' ? 'danger' : 'accent')}>{view ? (shown?.status === 'CANCELLED' ? 'Cancelled' : 'View') : mode === 'Edit' ? 'Editing' : 'New'}</span>
        </div>
        <fieldset disabled={view} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section aria-label="Quotation details" className={`${panel} grid content-start gap-4 p-5 sm:grid-cols-2`}>
              <div><label className={labelClass} htmlFor="q-no">QTN No.</label><input id="q-no" readOnly disabled value={mode === 'New' ? '' : shown?.doc_no ?? ''} placeholder={mode === 'New' ? 'Given on save' : ''} className={`${field} w-full font-mono`} /></div>
              <div><label className={labelClass} htmlFor="q-date">Date</label><DateInput id="q-date" value={date} onChange={e => setDate(e.target.value)} className={`${field} w-full tabular-nums`} /></div>
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="q-cust">Customer</label>
                <div className="flex gap-2">
                  <select id="q-cust" value={customer} onChange={e => setCustomer(e.target.value)} className={`${field} w-full`}>
                    <option value="CASH">CASH</option>
                    {customer !== 'CASH' && !customerRow && <option value={customer}>{customer}</option>}
                    {customers.filter(c => c.code !== 'CASH').map(c => <option key={c.code} value={c.code}>{c.name || c.code}</option>)}
                  </select>
                  <button type="button" onClick={() => window.open('/customer-master', '_blank', 'noopener')} className={secondaryButton} title="Add a new customer in Customer Master (opens in a new tab)"><UserPlus size={14} /><span className="hidden sm:inline">New</span></button>
                </div>
              </div>
              <div className="sm:col-span-2"><span className={labelClass}>Billing Address</span><p className="text-xs leading-relaxed text-stone-700 dark:text-stone-300">{address || <span className="text-stone-400">—</span>}</p></div>
            </section>
            <section aria-label="Other details" className={`${panel} content-start space-y-3 p-5`}>
              <div>
                <label className={labelClass} htmlFor="q-stype">{cap('STYPE', 'Sales Type')}</label>
                <select id="q-stype" value={stype} onChange={e => setStype(e.target.value)} className={`${field} w-full`}>
                  {[...new Set(['CASH', 'CARD', stype])].map(v => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div><label className={labelClass} htmlFor="q-sys">{cap('SYSTYPE', 'System Type')}</label><input id="q-sys" readOnly tabIndex={-1} value={view ? shown?.sys_type ?? '' : ''} placeholder={view ? '' : 'Your user, on save'} className={`${field} w-full`} /></div>
              <BillExtras bill={extras} idPrefix="q" />
            </section>
          </div>

          <section className={`${panel} overflow-hidden`} aria-label="Items">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <button type="button" onClick={() => setPicking(true)} className={secondaryButton}><PlusCircle size={14} />Add item (F4)</button>
              <span className="ml-auto pr-1 text-xs tabular-nums text-stone-500">{filled.length} items</span>
            </div>
            <div className="min-h-[300px]"><QtyGrid tableKey="quotation" cols={cols} rows={rows} items={items} rateOf={rateOf} onChange={change} onRemove={r => void remove(r)} /></div>
          </section>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section aria-label="Remarks" className={`${panel} space-y-3 p-4`}>
              <div><label className={labelClass} htmlFor="q-qty">{cap('TOTQTY', 'Total Qty')}</label><input id="q-qty" readOnly tabIndex={-1} value={view ? shown?.qty ?? '' : qty} className={`${field} w-40 tabular-nums`} /></div>
              <div><div className={labelClass}>{cap('AMTINWRDS', 'Amount in Words')}</div><p className="text-xs italic text-stone-700 dark:text-stone-300">{numberToWords(grand)}</p></div>
              <div><label htmlFor="q-rem" className={labelClass}>{cap('RMKS', 'Remarks')}</label><textarea id="q-rem" rows={2} maxLength={250} value={remarks} onChange={e => setRemarks(e.target.value)} className={`${field} w-full`} /></div>
            </section>
            <section aria-label="Totals" className={`${panel} space-y-2 p-4 text-xs`}>
              {amount('TOTAL', 'Total', total)}
              <div className="flex items-center justify-between gap-3"><label htmlFor="q-card">{cap('CRAMT', 'Card Amount')}</label><input id="q-card" inputMode="decimal" placeholder="0.00" value={view ? money(cardAmount) : card} onChange={e => { if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setCard(e.target.value); }} className={`${field} w-40 py-1 text-right tabular-nums`} /></div>
              {amount('CASHAMT', 'Cash Amount', cashAmount)}
              <div className="font-semibold">{amount('GRNDTOT', 'Grand Total', grand)}</div>
            </section>
          </div>
        </fieldset>
        {picking && <ItemPickerModal onPick={pick} onClose={() => setPicking(false)} />}
        {printNo && <PrintDialog kind="quotation" docNo={printNo} title={`Print Quotation (${printNo})`} onClose={() => setPrintNo(null)} />}
      </div>
    </ScreenFrame>
  );
}

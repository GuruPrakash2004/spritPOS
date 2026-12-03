// The three stock transactions built on ItemLinesEntry:
// - PurchaseIndent: order to a supplier; no stock effect; later copied into a Purchase Bill.
// - SalesReturn: optionally against a saved invoice; adds stock.
// - StockDeduction: breakage/leakage/sample/other; reduces stock.

import { useEffect, useState } from 'react';
import ItemLinesEntry from './ItemLinesEntry';
import { errorText, getSuppliers, listSalesInvoices, todayIso, } from '../../lib/api';
import { toastStore } from '../common/toastStore';
import { field, label } from '../../lib/styles';
import { useDocSettings } from '../../lib/docSettings';
import DateInput from '../common/DateInput';

// The three stock transactions built on ItemLinesEntry. Each only adds its own header fields.

/** To lines. */
const toLines = (lines) =>
  lines.map(l => ({ item_code: l.item_code, cases: l.cases, bottles: l.bottles, rate: l.rate }));

// Does not affect stock; its lines are copied into a Purchase Bill with Copy From.
/** Renders the purchase indent component. */
export function PurchaseIndent() {
  const [date, setDate] = useState(todayIso());
  // Transaction Settings: when the date can't be changed, it is today's.
  const dateLocked = !useDocSettings('purchase_indent').allow_edit_date;
  const [supplier, setSupplier] = useState('');
  const [suppliers, setSuppliers] = useState([]);

  useEffect(() => {
    getSuppliers()
      .then(list => { setSuppliers(list); setSupplier(s => s || list[0]?.code || ''); })
      .catch(e => toastStore.add('error', errorText(e)));
  }, []);

  return (
    <ItemLinesEntry
      title="Purchase Indent"
      subtitle="Order raised on a supplier. It does not change stock; copy it into a Purchase Bill when the goods arrive."
      endpoint="/transactions/purchase-indent"
      rateField="purchase_rate"
      rateLabel="PB Rate"
      buildBody={lines => ({ date: dateLocked ? todayIso() : date, supplier, lines: toLines(lines) })}
      onEditLoad={d => { setDate(d.date); setSupplier(d.supplier || ''); }}
      header={<>
        <div><label htmlFor="pi-date" className={label}>Indent Date<span className="ml-0.5 text-red-600" aria-hidden="true">*</span></label><DateInput id="pi-date" value={dateLocked ? todayIso() : date} disabled={dateLocked} onChange={e => setDate(e.target.value)} className={`${field} font-mono`} /></div>
        <div className="w-full min-w-0 sm:w-auto">
          <label htmlFor="pi-sup" className={label}>Supplier<span className="ml-0.5 text-red-600" aria-hidden="true">*</span></label>
          <select id="pi-sup" value={supplier} onChange={e => setSupplier(e.target.value)} className={`${field} w-full sm:w-80`}>
            {suppliers.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </div>
      </>}
    />
  );
}

// Adds stock back; optionally against the original invoice.
/** Renders the sales return component. */
export function SalesReturn() {
  const [date, setDate] = useState(todayIso());
  // Transaction Settings: when the date can't be changed, it is today's.
  const dateLocked = !useDocSettings('sales_return').allow_edit_date;
  const [invoices, setInvoices] = useState([]);
  const [against, setAgainst] = useState('');
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    // The invoices of the last year, not every bill ever made.
    const from = new Date(Date.now() - 365 * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    listSalesInvoices('SAVED', from, todayIso()).then(setInvoices).catch(() => undefined);
  }, []);

  const invoice = invoices.find(i => i.doc_no === against);

  return (
    <ItemLinesEntry
      title="Sales Return"
      subtitle="Bottles returned by a customer go back into stock."
      endpoint="/transactions/sales-return"
      rateField="mrp"
      rateLabel="Rate"
      buildBody={lines => ({ date: dateLocked ? todayIso() : date, against_invoice: against || null, customer: invoice?.customer ?? 'CASH', remarks, lines: toLines(lines) })}
      onEditLoad={d => { setDate(d.date); setAgainst(d.against_invoice || ''); setRemarks(d.remarks || ''); }}
      header={<>
        <div><label htmlFor="sr-date" className={label}>Return Date<span className="ml-0.5 text-red-600" aria-hidden="true">*</span></label><DateInput id="sr-date" value={dateLocked ? todayIso() : date} disabled={dateLocked} onChange={e => setDate(e.target.value)} className={`${field} font-mono`} /></div>
        <div className="w-full min-w-0 sm:w-auto">
          <label htmlFor="sr-inv" className={label}>Against Invoice</label>
          <select id="sr-inv" value={against} onChange={e => setAgainst(e.target.value)} className={`${field} w-full font-mono sm:w-72`}>
            <option value="">— none —</option>
            {invoices.map(i => <option key={i.doc_no} value={i.doc_no}>{i.doc_no} • {i.customer}</option>)}
          </select>
        </div>
        {invoice && <p className="self-center text-xs text-stone-500">Bill had: {invoice.lines.map(l => `${l.item_code} × ${l.qty}`).join(', ')}</p>}
        <div className="w-full min-w-0 sm:w-auto sm:flex-1"><label htmlFor="sr-rmk" className={label}>Reason</label><input id="sr-rmk" value={remarks} onChange={e => setRemarks(e.target.value)} className={`${field} w-full`} /></div>
      </>}
    />
  );
}

const REASONS = ['Breakage', 'Leakage', 'Sample', 'Other'];

// Reduces stock for breakage, leakage and samples.
/** Renders the stock deduction component. */
export function StockDeduction() {
  const [date, setDate] = useState(todayIso());
  // Transaction Settings: when the date can't be changed, it is today's.
  const dateLocked = !useDocSettings('stock_deduction').allow_edit_date;
  const [reason, setReason] = useState(REASONS[0]);
  const [remarks, setRemarks] = useState('');

  return (
    <ItemLinesEntry
      title="Stock Deduction"
      subtitle="Excise breakage, spillage and damage adjustments. Reduces stock."
      endpoint="/transactions/stock-deduction"
      rateField="purchase_rate"
      rateLabel="Purchase Rate"
      buildBody={lines => ({ date: dateLocked ? todayIso() : date, reason, remarks, lines: toLines(lines) })}
      onEditLoad={d => { setDate(d.date); setReason(REASONS.includes(d.reason) ? d.reason : REASONS[0]); setRemarks(d.remarks || ''); }}
      header={<>
        <div><label htmlFor="sd-date" className={label}>Date<span className="ml-0.5 text-red-600" aria-hidden="true">*</span></label><DateInput id="sd-date" value={dateLocked ? todayIso() : date} disabled={dateLocked} onChange={e => setDate(e.target.value)} className={`${field} font-mono`} /></div>
        <div>
          <label htmlFor="sd-reason" className={label}>Reason<span className="ml-0.5 text-red-600" aria-hidden="true">*</span></label>
          <select id="sd-reason" value={reason} onChange={e => setReason(e.target.value)} className={field}>{REASONS.map(r => <option key={r}>{r}</option>)}</select>
        </div>
        <div className="w-full min-w-0 sm:w-auto sm:flex-1"><label htmlFor="sd-rmk" className={label}>Remarks</label><input id="sd-rmk" value={remarks} onChange={e => setRemarks(e.target.value)} className={`${field} w-full`} placeholder="e.g. unloading crate breakage" /></div>
      </>}
    />
  );
}

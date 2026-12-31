// The stock transaction built on ItemLinesEntry (Purchase Indent and Sales Return have their own screens):
// - StockDeduction: breakage/leakage/sample/other; reduces stock.

import { useState } from 'react';
import ItemLinesEntry from './ItemLinesEntry';
import { todayIso, } from '../../lib/api';
import { field, label } from '../../lib/styles';
import { useDocSettings } from '../../lib/docSettings';
import DateInput from '../common/DateInput';

// It only adds its own header fields.

/** To lines. */
const toLines = (lines) =>
  lines.map(l => ({ item_code: l.item_code, cases: l.cases, bottles: l.bottles, rate: l.rate }));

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

// The Purchase Bill's supplier invoice block. Its boxes (Inv No, Inv Date, Inv Value, Purchase Type and any field added in the
// Doc Designer) follow the designer's order, captions and hidden / mandatory / read-only flags.

import { cn } from '../../../lib/utils';
import { panel, field, PURCHASE_TYPES } from './purchaseBillData';
import DateInput from '../../common/DateInput';
import DesignerHeader from '../DesignerHeader';

/** Renders the supplier invoice section. */
export default function SupplierInvoiceSection({ screen, bill, headDef, headLabel, headTone, labelClass, invNo, setInvNo, invDate, setInvDate,
  invValue, setInvValue, purchaseType, setPurchaseType }) {
  /** A box's label. */
  const label = (key, htmlFor) => <label htmlFor={htmlFor} className={cn(labelClass, headTone(key))}>{headLabel(key)}</label>;
  const widgets = {
    supplier_inv_no: !headDef('supplier_inv_no').hidden && <div>
      {label('supplier_inv_no', 'pb-inv-no')}
      <input id="pb-inv-no" readOnly={headDef('supplier_inv_no').locked} value={invNo} onChange={e => setInvNo(e.target.value)} className={`${field} font-mono`} />
    </div>,
    supplier_inv_date: !headDef('supplier_inv_date').hidden && <div>
      {label('supplier_inv_date', 'pb-inv-date')}
      <DateInput id="pb-inv-date" readOnly={headDef('supplier_inv_date').locked} value={invDate} onChange={e => setInvDate(e.target.value)} className={`${field} tabular-nums`} />
    </div>,
    supplier_inv_value: <div>
      {label('supplier_inv_value', 'pb-inv-val')}
      <input id="pb-inv-val" type="number" min={0} step="0.01" readOnly={headDef('supplier_inv_value').locked} value={invValue} onChange={e => setInvValue(e.target.value)} className={`${field} text-right tabular-nums`} />
    </div>,
    purchase_type: !headDef('purchase_type').hidden && <div>
      {label('purchase_type', 'pb-type')}
      {/* the desktop has other types too (Stock Transfer, ...) */}
      <select id="pb-type" value={purchaseType} disabled={headDef('purchase_type').locked} onChange={e => setPurchaseType(e.target.value)} className={field}>
        {[...new Set([...PURCHASE_TYPES, purchaseType])].map(t => <option key={t}>{t}</option>)}
      </select>
    </div>,
  };
  return (
    <section aria-label="Supplier invoice" className={`${panel} flex flex-col gap-4 p-5`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <DesignerHeader screen={screen} widgets={widgets} bill={bill} idPrefix="pb" />
      </div>
      <p className="mt-auto text-[11px] text-stone-500">Items can be added once the bill date, supplier and the invoice value are entered; the bill saves when its total equals the invoice value.</p>
    </section>
  );
}

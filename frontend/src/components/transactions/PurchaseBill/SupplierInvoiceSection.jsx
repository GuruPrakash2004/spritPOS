// The Purchase Bill's detail boxes in one grid: the supplier invoice boxes (Inv No, Inv Date, Inv Value, Purchase Type) and any
// field added in the Doc Designer, header ones in the designer's order, then the footer ones. Captions and hidden /
// mandatory / read-only flags come from the designer.

import { label as labelClass } from '../../../lib/styles';
import { cn } from '../../../lib/utils';
import { footerExtras } from '../../../lib/headerSlots';
import { field, PURCHASE_TYPES } from './purchaseBillData';
import DateInput from '../../common/DateInput';
import DefinedExtras from '../../masters/DefinedExtras';
import DesignerHeader from '../DesignerHeader';

/** Renders the supplier invoice section. */
export default function SupplierInvoiceSection({ screen, bill, head, invNo, setInvNo, invDate, setInvDate, invValue, setInvValue, purchaseType, setPurchaseType }) {
  /** A box's label. */
  const label = (key, htmlFor) => <label htmlFor={htmlFor} className={cn(labelClass, head.tone(key))}>{head.label(key)}</label>;
  const widgets = {
    supplier_inv_no: !head.def('supplier_inv_no').hidden && <div>
      {label('supplier_inv_no', 'pb-inv-no')}
      <input id="pb-inv-no" readOnly={head.def('supplier_inv_no').locked} value={invNo} onChange={e => setInvNo(e.target.value)} className={`${field} font-mono`} />
    </div>,
    supplier_inv_date: !head.def('supplier_inv_date').hidden && <div>
      {label('supplier_inv_date', 'pb-inv-date')}
      <DateInput id="pb-inv-date" readOnly={head.def('supplier_inv_date').locked} value={invDate} onChange={e => setInvDate(e.target.value)} className={`${field} tabular-nums`} />
    </div>,
    supplier_inv_value: <div>
      {label('supplier_inv_value', 'pb-inv-val')}
      <input id="pb-inv-val" type="number" min={0} step="0.01" readOnly={head.def('supplier_inv_value').locked} value={invValue} onChange={e => setInvValue(e.target.value)} className={`${field} text-right tabular-nums`} />
    </div>,
    purchase_type: !head.def('purchase_type').hidden && <div>
      {label('purchase_type', 'pb-type')}
      {/* the desktop has other types too (Stock Transfer, ...) */}
      <select id="pb-type" value={purchaseType} disabled={head.def('purchase_type').locked} onChange={e => setPurchaseType(e.target.value)} className={field}>
        {[...new Set([...PURCHASE_TYPES, purchaseType])].map(t => <option key={t}>{t}</option>)}
      </select>
    </div>,
  };
  const footer = footerExtras(screen, bill, true);   // Total rows are drawn in the totals panel
  return (
    <div aria-label="Supplier invoice" role="group" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
      <DesignerHeader screen={screen} widgets={widgets} bill={bill} idPrefix="pb" />
      {footer.fields.map(f => <DefinedExtras key={f.key} compact fields={[f]} form={bill.form} onChange={bill.setForm} errors={bill.errors} idPrefix="pb" />)}
    </div>
  );
}

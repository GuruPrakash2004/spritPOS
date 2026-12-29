// The extras block of a bill (see useBillExtras.js): nothing when the database added no header column.

import DefinedExtras from '../masters/DefinedExtras';
import { footerExtras } from '../../lib/headerSlots';

/** Renders the bill extras component. */
export default function BillExtras({ bill: all, screen, idPrefix, totalsInPanel = false, title = 'Additional details' }) {
  const bill = footerExtras(screen, all, totalsInPanel);   // Header rows are drawn with the header boxes (DesignerHeader)
  if (!bill.fields.length) return null;
  return (
    <div className="col-span-full space-y-1">
      <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">{title}</div>
      <DefinedExtras compact fields={bill.fields} form={bill.form} onChange={bill.setForm} errors={bill.errors} idPrefix={idPrefix} />
    </div>
  );
}

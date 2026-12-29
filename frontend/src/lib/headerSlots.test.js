// The bill header boxes follow the Doc Designer's Header rows.
import { describe, expect, it } from 'vitest';
import { footerExtras, headerSlots } from './headerSlots';

const screen = { fields: [
  { code: 'TEST', section: 'Header', order: 3 },
  { code: 'SUPPINVDATE', web_key: 'supplier_inv_date', section: 'Header', order: 2 },
  { code: 'SUPPINVNO', web_key: 'supplier_inv_no', section: 'Header', order: 1 },
  { code: 'AMTINWRDS', section: 'Footer', order: 4 },
] };
const extras = [{ key: 'TEST' }, { key: 'AMTINWRDS' }];
const widgets = { supplier_inv_date: 'date box', supplier_inv_no: 'no box', unlisted: 'other box' };

describe('headerSlots', () => {
  it('keeps the designer order, mixes added fields in and puts boxes with no row last', () => {
    expect(headerSlots(screen, widgets, extras).map(s => s.key)).toEqual(['supplier_inv_no', 'supplier_inv_date', 'TEST', 'unlisted']);
  });
  it('leaves out a box that is not to be shown, and shows the own boxes without a definition', () => {
    expect(headerSlots(screen, { ...widgets, supplier_inv_date: false }, extras).map(s => s.key)).not.toContain('supplier_inv_date');
    expect(headerSlots(null, widgets, []).map(s => s.key)).toEqual(Object.keys(widgets));
  });
  it('leaves only the footer fields for Additional details', () => {
    expect(footerExtras(screen, { fields: extras }).fields).toEqual([{ key: 'AMTINWRDS' }]);
  });
});

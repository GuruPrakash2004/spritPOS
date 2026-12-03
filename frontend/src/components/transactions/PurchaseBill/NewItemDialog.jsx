// "Add to Item Master" dialog of the Import PDF review window: a bill line that matched no item becomes a new Item Master record, started from the
// bill's data (name, size, bottles per case, purchase rate; see newItemDefaults.js). The bill has no item code, group or MRP, so the user
// completes them. Saved with the normal master endpoint (POST /masters/items), so every Item Master rule applies; the server's message is shown as is.

import { useEffect, useState } from 'react';
import Modal from '../../common/Modal';
import { toastStore } from '../../common/toastStore';
import { createMaster, errorText, listMaster } from '../../../lib/api';
import { field, primaryButton, secondaryButton } from '../../../lib/styles';
import { newItemDefaults } from './newItemDefaults';

const TYPES = ['IML', 'Beer', 'Wine', 'Others'];
/** Num. */
const num = (v) => Number(v) || 0;

/** Renders the field component. */
function Field({ label, children, required }) {
  return (
    <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-300">
      {label}{required && <span className="text-red-600"> *</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

/** Renders the new item dialog component. */
export default function NewItemDialog({ line, rate, onSaved, onClose }) {
  const [lists, setLists] = useState(null);
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([listMaster('item-groups'), listMaster('uoms'), listMaster('packages'), listMaster('brands')])
      .then(([groups, uoms, packages, brands]) => {
        const l = { groups, uoms, packages, brands };
        setLists(l);
        setF(newItemDefaults(line, rate, l));
      })
      .catch(e => setError(errorText(e)));
  }, [line, rate]);

  /** Set. */
  const set = (k) => (e) => { setF(x => ({ ...x, [k]: e.target.value })); setError(''); };

  /** Save. */
  const save = async () => {
    if (!f.code.trim()) return setError('Enter an item code.');
    if (!f.name.trim()) return setError('Enter the item name.');
    if (!f.group) return setError('Choose an item group.');
    if (!(num(f.mrp) > 0)) return setError('Enter the MRP.');
    const body = {
      code: f.code.trim(), name: f.name.trim(), short_name: '', hsn_code: f.hsn_code.trim(), group: f.group, brand: f.brand, liqtype: f.liqtype, uom: f.uom,
      package: f.package, bottles_per_case: Math.floor(num(f.bottles_per_case)), mrp: num(f.mrp), purchase_rate: num(f.purchase_rate),
      cgst_per: num(f.cgst_per), sgst_per: num(f.sgst_per), qoh: 0, active: true,
    };
    if (!(await toastStore.defer('ok', `${body.name} will be added to Item Master when this closes.`, 'Item not added.'))) return;
    setSaving(true);
    try {
      const saved = await createMaster('items', body);
      onSaved(saved?.code ?? body.code);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Add to Item Master" onClose={onClose}
      footer={(
        <>
          <span className="mr-auto self-center text-[11px] text-red-600" role={error ? 'alert' : undefined}>{error}</span>
          <button onClick={onClose} className={secondaryButton}>Cancel</button>
          <button onClick={save} disabled={!f || saving} className={`${primaryButton} disabled:opacity-50`}>Add item</button>
        </>
      )}
    >
      {!f ? <div className="py-6 text-center text-xs text-stone-500">Loading…</div> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2 rounded-lg bg-subtle px-3 py-2 text-[11px] text-stone-600 dark:text-stone-300">From the bill: {line.description}</div>
          <Field label="Item code" required><input data-autofocus className={field} value={f.code} onChange={set('code')} /></Field>
          <Field label="Item name" required><input className={field} value={f.name} onChange={set('name')} /></Field>
          <Field label="Item group" required>
            <select className={field} value={f.group} onChange={set('group')}>
              <option value="">— choose —</option>
              {lists.groups.filter(g => g.active !== false).map(g => <option key={g.code} value={g.code}>{g.name}</option>)}
            </select>
          </Field>
          <Field label="Item type" required>
            <select className={field} value={f.liqtype} onChange={set('liqtype')}>{TYPES.map(t => <option key={t}>{t}</option>)}</select>
          </Field>
          <Field label="Brand">
            <select className={field} value={f.brand} onChange={set('brand')}>
              <option value="">—</option>
              {lists.brands.map(b => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Package (size)">
            <select className={field} value={f.package} onChange={set('package')}>
              <option value="">—</option>
              {lists.packages.map(p => <option key={p.code} value={p.code}>{p.code}</option>)}
            </select>
          </Field>
          <Field label="UOM" required>
            <select className={field} value={f.uom} onChange={set('uom')}>{lists.uoms.filter(u => u.active !== false && u.code !== '-').map(u => <option key={u.code} value={u.code}>{u.code}</option>)}</select>
          </Field>
          <Field label="Bottles per case"><input type="number" min={0} className={field} value={f.bottles_per_case} onChange={set('bottles_per_case')} /></Field>
          <Field label="MRP" required><input type="number" min={0} step="0.01" className={field} value={f.mrp} onChange={set('mrp')} /></Field>
          <Field label="Purchase rate (per bottle)"><input type="number" min={0} step="0.01" className={field} value={f.purchase_rate} onChange={set('purchase_rate')} /></Field>
          <Field label="HSN code"><input className={field} value={f.hsn_code} onChange={set('hsn_code')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="CGST %"><input type="number" min={0} className={field} value={f.cgst_per} onChange={set('cgst_per')} /></Field>
            <Field label="SGST %"><input type="number" min={0} className={field} value={f.sgst_per} onChange={set('sgst_per')} /></Field>
          </div>
        </div>
      )}
    </Modal>
  );
}

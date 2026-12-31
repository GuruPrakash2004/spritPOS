// Physical Stock Entry (legacy frmTrnPSE): a stock-take. Pick groups / packages / an item, Load the active items with
// their system stock, enter the counted stock (and a new purchase rate / MRP if needed). Save posts the excess as a
// Purchase Bill (supplier KSBCL) and the shortage as a Stock Deduction, or as a Sales Invoice with "Show Reduced Qty
// as Sales". Only changed rows are saved. Show Summary swaps the grid for the Summary Report (PhysicalSummary.jsx).
// Keyboard: Enter moves to the next field (Shift+Enter back); ⌘/Ctrl+S saves.

import { useEffect, useMemo, useState } from 'react';
import { Download, Eraser, FileSpreadsheet } from 'lucide-react';
import { downloadXls } from '../../lib/xlsExport';
import Toast from '../common/Toast';
import MultiSelectDropdown from '../common/MultiSelectDropdown';
import WithHistory from './DocHistoryPanel';
import PhysicalSummary from './PhysicalSummary';
import { InlineError } from '../common/FormErrorSummary';
import { enterMovesNext, useShortcuts } from '../../lib/keys';
import { toastStore } from '../common/toastStore';
import { useConfirm } from '../common/ConfirmDialog';
import { errorText, getItems, getPhysicalStockEntry, getSalesCounters, getSalesPersons, loadPhysicalStock, newIdempotencyKey, savePhysicalStock } from '../../lib/api';
import { field, label, pageSub, pageTitle, panel, secondaryButton, tableBody, tableHead, pageHeader } from '../../lib/styles';
import { groupLabel } from '../../lib/formatters';

/** Num. */
const num = (v) => (v === '' || v == null ? 0 : Number(v));
/** Uniq. */
const uniq = (list, key) => [...new Set(list.map(i => i[key]).filter(Boolean))].sort();

/** Renders the physical stock entry component. */
export default function PhysicalStockEntry() {
  const [catalogue, setCatalogue] = useState([]);
  const [groups, setGroups] = useState([]);
  const [packages, setPackages] = useState([]);
  const [itemText, setItemText] = useState('');
  const [rows, setRows] = useState([]);
  const [asSales, setAsSales] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [counters, setCounters] = useState([]);
  const [counter, setCounter] = useState('');
  const [salesPersons, setSalesPersons] = useState([]);
  const [salesPerson, setSalesPerson] = useState('');
  const [toast, setToast] = useState(null);
  const [problem, setProblem] = useState('');   // a form mistake, shown inline (never as a popup)
  const [key, setKey] = useState(newIdempotencyKey());
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 3000); return () => clearTimeout(t); } }, [toast]);
  useEffect(() => {
    getItems().then(setCatalogue).catch(e => setToast({ kind: 'error', text: errorText(e) }));
    getSalesCounters().then(l => { const a = l.filter(c => !c.inactive); setCounters(a); setCounter(a[0]?.code ?? ''); }).catch(() => {});
    getSalesPersons().then(l => { setSalesPersons(l); setSalesPerson(l[0] ?? ''); }).catch(() => {});
  }, []);

  const groupOptions = useMemo(() => uniq(catalogue, 'group').sort((a, b) => groupLabel(a).localeCompare(groupLabel(b))), [catalogue]);
  const packageOptions = useMemo(() => uniq(catalogue, 'package'), [catalogue]);

  /** Load. */
  const load = () => {
    const text = itemText.trim().toLowerCase();
    const items = text ? catalogue.filter(i => i.code.toLowerCase().includes(text) || i.name.toLowerCase().includes(text)).map(i => i.code) : [];
    if (!groups.length && !packages.length && !items.length) return setProblem('Please Select Alteast One Item / ItemGroup / Package..');
    setProblem('');
    loadPhysicalStock({ groups: groups.join(','), packages: packages.join(','), items: items.join(',') })
      .then(list => { setShowSummary(false); setRows(list.map(r => ({ ...r, physical: String(r.system_qty), pur: r.pur_rate == null ? null : String(r.pur_rate), mrpNew: String(r.mrp) }))); setKey(newIdempotencyKey()); })
      .catch(e => setToast({ kind: 'error', text: errorText(e) }));
  };

  /** Update. */
  const update = (i, patch) => setRows(rs => rs.map((r, x) => (x === i ? { ...r, ...patch } : r)));
  /** Diff. */
  const diff = (r) => num(r.physical) - r.system_qty;
  /** Changed. */
  const changed = (r) => diff(r) !== 0 || (r.pur !== null && num(r.pur) !== r.pur_rate) || num(r.mrpNew) !== r.mrp;
  const dirty = rows.filter(changed);

  /** How many rows from `i` on belong to the same group (its cell spans them). */
  const runOf = (i) => { let n = 1; while (rows[i + n]?.group === rows[i].group) n++; return n; };
  /** Export grid. */
  const exportGrid = async () => {
    if (!rows.length) return;
    if (!(await toastStore.defer('ok', `${rows.length} items will be exported to Excel when this closes.`, 'Export cancelled.'))) return;
    const cols = ['Group', 'Item name', 'Package', 'Pur Rate', 'MRP Rate', 'Physical Stock', 'System Stock', 'Diff'].map(l => ({ key: l, label: l }));
    downloadXls('Physical_Stock_Entry', 'Physical Stock Entry', '', cols, rows.map(r => ({ Group: groupLabel(r.group), 'Item name': r.item_name, Package: r.package, 'Pur Rate': r.pur ?? '', 'MRP Rate': r.mrpNew, 'Physical Stock': num(r.physical), 'System Stock': r.system_qty, Diff: diff(r) })));
  };
  /** Save. */
  const save = async () => {
    setProblem('');
    if (!dirty.length) return setProblem('There are no Changes to Update!');
    if (dirty.some(r => num(r.physical) < 0 || !Number.isInteger(num(r.physical)))) return setProblem('Physical stock must be a whole number, zero or more.');
    if (asSales && dirty.some(r => diff(r) < 0) && !counter) return setProblem('Choose a sales counter for the reduced quantity.');
    const body = {
      reduced_as_sales: asSales, counter: asSales ? counter : null, salesperson: asSales ? salesPerson || null : null,
      lines: dirty.map(r => ({ item_code: r.item_code, physical_qty: num(r.physical), pur_rate: r.pur === null ? null : num(r.pur), mrp: num(r.mrpNew) })),
    };
    const more = dirty.filter(r => diff(r) > 0).length, less = dirty.filter(r => diff(r) < 0).length;
    if (!(await confirm(`${dirty.length} item(s) changed: ${more} with excess (purchase bill), ${less} with shortage (${asSales ? 'sales invoice' : 'stock deduction'}). Save the physical stock entry?`))) return;
    if (!(await toastStore.defer('ok', 'Physical stock entry will be saved when this closes.', 'Save cancelled. Nothing was changed.'))) return;
    savePhysicalStock(body, key).then(doc => {
      const made = [...new Set(doc.lines.flatMap(l => [l.pb_no, l.stkded_no]).filter(Boolean))];
      setToast({ kind: 'ok', text: `Physical stock entry ${doc.doc_no} saved${made.length ? ` (${made.join(', ')})` : ''}.` });
      setRows([]); setKey(newIdempotencyKey());
    }).catch(e => setToast({ kind: 'error', text: errorText(e) }));
  };

  /** Cancel, as the exe's: the loaded rows are thrown away (asked first when something was changed). */
  const cancel = async () => {
    if (dirty.length && !(await confirm('Cancel this physical stock entry? Unsaved counts will be cleared.'))) return;
    setRows([]); setShowSummary(false); setProblem(''); setKey(newIdempotencyKey());
  };

  useShortcuts({ 'Mod+S': () => { void save(); } });

  return (
    <WithHistory kind="physical_stock" title="physical stock entries" fetchDoc={getPhysicalStockEntry} mode={rows.length ? 'Edit' : 'View'} onSave={() => void save()} onCancel={() => void cancel()}>
    <div className="mx-auto flex max-w-7xl flex-col gap-4" onKeyDown={e => enterMovesNext(e)}>
      {toast && <Toast kind={toast.kind} text={toast.text} />}
      {confirmDialog}
      <div className={pageHeader}>
        <div>
          <h1 className={pageTitle}>Physical Stock Entry</h1>
          <p className={pageSub}>Count the stock, enter what is on the shelf; the difference is posted as a purchase bill or stock deduction.</p>
        </div>
      </div>

      <div className={`${panel} flex flex-wrap items-end gap-3 px-5 py-3`}>
        <div>
          <label htmlFor="ps-groups" className={label}>Selected Group</label>
          <MultiSelectDropdown id="ps-groups" value={groups} options={groupOptions} labelOf={groupLabel} onChange={v => { setGroups(v); setProblem(''); }} placeholder="Select groups" className="w-48" />
        </div>
        <div>
          <label htmlFor="ps-pkgs" className={label}>Selected Package</label>
          <MultiSelectDropdown id="ps-pkgs" value={packages} options={packageOptions} onChange={v => { setPackages(v); setProblem(''); }} placeholder="Select packages" className="w-44" />
        </div>
        <div>
          <label htmlFor="ps-item" className={label}>Selected Item (code or name contains)</label>
          <input id="ps-item" value={itemText} onChange={e => { setItemText(e.target.value); setProblem(''); }} className={`${field} w-56`} />
        </div>
        <button type="button" onClick={load} className={secondaryButton}><Download size={14} />Load</button>
      </div>

      {problem && <InlineError message={problem} />}

      <div className={`${panel} max-h-[55vh] overflow-auto ${showSummary ? 'hidden' : ''}`}>
        <table className="w-full text-xs">
          <thead className={`${tableHead} sticky top-0`}>
            <tr>
              <th className="px-3 py-2">Group</th><th className="px-3 py-2">Item name</th><th className="px-3 py-2">Package</th>
              <th className="px-3 py-2 text-right">Pur Rate</th><th className="px-3 py-2 text-right">MRP Rate</th>
              <th className="px-3 py-2 text-right">Physical Stock</th><th className="px-3 py-2 text-right">System Stock</th><th className="px-3 py-2 text-right">Diff</th>
            </tr>
          </thead>
          <tbody className={tableBody}>
            {!rows.length && <tr><td colSpan={8} className="px-4 py-14 text-center text-stone-500">Choose a group, package or item and press Load.</td></tr>}
            {rows.map((r, i) => (
              <tr key={r.item_code} className={changed(r) ? 'bg-amber-50/60 dark:bg-amber-500/5' : ''}>
                {r.group !== rows[i - 1]?.group && <td rowSpan={runOf(i)} className="border-r border-line bg-stone-50 px-3 py-1.5 align-middle dark:bg-white/5">{groupLabel(r.group)}</td>}<td className="px-3 py-1.5">{r.item_name}</td><td className="px-3 py-1.5">{r.package}</td>
                <td className="px-3 py-1.5 text-right">{r.pur === null ? '—' : <input type="number" min={0} step="0.01" value={r.pur} onChange={e => update(i, { pur: e.target.value })} className={`${field} w-24 text-right tabular-nums`} aria-label={`Purchase rate ${r.item_name}`} />}</td>
                <td className="px-3 py-1.5 text-right"><input type="number" min={0} step="0.01" value={r.mrpNew} onChange={e => update(i, { mrpNew: e.target.value })} className={`${field} w-24 text-right tabular-nums`} aria-label={`MRP ${r.item_name}`} /></td>
                <td className="px-3 py-1.5 text-right"><input type="number" min={0} step="1" value={r.physical} onChange={e => update(i, { physical: e.target.value })} className={`${field} w-24 text-right tabular-nums`} aria-label={`Physical stock ${r.item_name}`} /></td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.system_qty}</td>
                <td className={`px-3 py-1.5 text-right font-semibold tabular-nums ${diff(r) < 0 ? 'text-red-600' : diff(r) > 0 ? 'text-emerald-600' : ''}`}>{diff(r) || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showSummary && <PhysicalSummary rows={rows} />}

      <div className={`${panel} flex flex-wrap items-center gap-3 px-5 py-3`}>
        <button type="button" onClick={() => setRows(rs => rs.map(r => ({ ...r, physical: '0' })))} disabled={!rows.length || showSummary} className={secondaryButton}><Eraser size={14} />Clear Physical Stock</button>
        <button type="button" onClick={() => setShowSummary(v => !v)} disabled={!rows.length} className={secondaryButton}>{showSummary ? 'Back to Entry' : 'Show Summary'}</button>
        <label className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400"><input type="checkbox" checked={asSales} onChange={e => { setAsSales(e.target.checked); setProblem(''); }} />Show Reduced Qty as Sales</label>
        {asSales && (<>
          <select value={counter} onChange={e => setCounter(e.target.value)} className={field} aria-label="Sales counter">
            {counters.map(c => <option key={c.code} value={c.code}>{c.name || c.code}</option>)}
          </select>
          <select value={salesPerson} onChange={e => setSalesPerson(e.target.value)} className={field} aria-label="Sales person">
            <option value="">— sales person —</option>
            {salesPersons.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </>)}
        <button type="button" onClick={() => void exportGrid()} disabled={!rows.length} className={`${secondaryButton} ml-auto`}><FileSpreadsheet size={14} />Export to Excel</button>
      </div>
    </div>
    </WithHistory>
  );
}

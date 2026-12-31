// The Purchase Bill's "Select Supplier" window: search by name, code, city or state; a sortable list; ↑↓ move,
// Enter or a click picks.

import { useState } from 'react';
import { Search, Users } from 'lucide-react';
import Modal from '../../common/Modal';
import { field, tableHead } from '../../../lib/styles';

const COLUMNS = [['code', 'Code'], ['name', 'Name'], ['city', 'City'], ['state', 'State']];

/** Renders the supplier picker. `seed` is what was typed on the supplier box to open it. */
export default function SupplierPicker({ suppliers, seed = '', onPick, onClose }) {
  const [term, setTerm] = useState(seed);
  const [sort, setSort] = useState({ key: 'name', down: false });
  const [at, setAt] = useState(0);
  const wanted = term.trim().toLowerCase();
  const rows = suppliers
    .filter(s => !wanted || COLUMNS.some(([key]) => String(s[key] ?? '').toLowerCase().includes(wanted)))
    .sort((a, b) => String(a[sort.key] ?? '').localeCompare(String(b[sort.key] ?? '')) * (sort.down ? -1 : 1));
  const current = Math.min(at, Math.max(rows.length - 1, 0));

  /** Moves the highlight and keeps it in view. */
  const move = (to) => {
    const next = Math.max(0, Math.min(rows.length - 1, to));
    setAt(next);
    document.getElementById(`supplier-row-${next}`)?.scrollIntoView?.({ block: 'nearest' });
  };

  /** ↑↓ choose a supplier, Enter picks it. */
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(current + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(current - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[current]) onPick(rows[current]); }
  };

  return (
    <Modal wide title={<span className="flex items-center gap-2"><Users size={16} />Select Supplier</span>} onClose={onClose}>
      <div className="relative mb-3">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
        <input data-autofocus autoFocus value={term} onChange={e => { setTerm(e.target.value); setAt(0); }} onKeyDown={onKeyDown}
          aria-label="Search supplier" placeholder="Search by name, code, city..." className={`${field} !pl-9`} />
      </div>
      <div className="h-[50vh] overflow-auto rounded-lg border border-line">
        <table className="w-full text-xs">
          <thead className={tableHead}>
            <tr>
              {COLUMNS.map(([key, caption]) => (
                <th key={key} aria-sort={sort.key === key ? (sort.down ? 'descending' : 'ascending') : 'none'} className="px-3 py-2 text-left">
                  <button type="button" className="uppercase tracking-[0.04em]" onClick={() => { setSort(s => ({ key, down: s.key === key && !s.down })); setAt(0); }}>
                    {caption} <span aria-hidden="true">{sort.key === key ? (sort.down ? '↓' : '↑') : '↕'}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {rows.map((s, i) => (
              <tr key={`${s.code}|${s.name}`} id={`supplier-row-${i}`} onClick={() => onPick(s)} aria-selected={i === current}
                className={`cursor-pointer ${i === current ? 'bg-accent-soft' : 'hover:bg-subtle/70'}`}>
                <td className="px-3 py-2.5 font-medium">{s.code}</td>
                <td className="px-3 py-2.5">{s.name}</td>
                <td className="px-3 py-2.5 text-stone-500">{s.city}</td>
                <td className="px-3 py-2.5 text-stone-500">{s.state}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-4 text-center text-xs text-stone-500">No supplier matches.</p>}
      </div>
    </Modal>
  );
}

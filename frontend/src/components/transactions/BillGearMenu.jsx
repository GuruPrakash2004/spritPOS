// Sales Invoice: the gear beside OK. Holds Quick pick (F3), Template (Alt+T), the grid's Columns, the Default
// quantity tick and the order of the bill's lines. The keys work with the menu shut.
import { useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import DropdownMenu, { menuItem } from '../common/DropdownMenu';
import Kbd from '../common/Kbd';
import { readDefaultQty, writeDefaultQty } from '../../lib/defaultQty';
import { secondaryButton } from '../../lib/styles';

/** The gear and its choices; a panel that is open is ticked and its choice closes it. */
export default function BillGearMenu({ quickOpen, tplOpen, onQuick, onTemplate, onColumns, newestFirst, onOrder }) {
  const [open, setOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState(readDefaultQty);
  const button = useRef(null);
  const row = `${menuItem} flex items-center justify-between gap-3`;
  return (
    <>
      <button ref={button} type="button" tabIndex={-1} onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Bill options" title="Quick pick, Template, Columns, Default quantity"
        className={`${secondaryButton} !h-8 !py-0 ${quickOpen || tplOpen ? '!border-accent !bg-accent-soft !text-accent-ink' : ''}`}>
        <Settings size={16} />
      </button>
      <DropdownMenu anchorRef={button} open={open} onClose={() => setOpen(false)} width={208}>
        <button type="button" role="menuitemcheckbox" aria-checked={quickOpen} onClick={onQuick} className={row}><span>{quickOpen ? '✓ ' : ''}Quick pick</span><Kbd combo="F3" /></button>
        <button type="button" role="menuitemcheckbox" aria-checked={tplOpen} onClick={onTemplate} className={row}><span>{tplOpen ? '✓ ' : ''}Template</span><Kbd combo="Alt+T" /></button>
        <button type="button" role="menuitem" onClick={onColumns} className={row}>Columns</button>
        <label className={`${menuItem} flex items-center gap-2`}>
          <input type="checkbox" checked={quickAdd} onChange={e => { writeDefaultQty(e.target.checked); setQuickAdd(e.target.checked); }} className="h-4 w-4 accent-[#64283A] dark:accent-[#D4A847]" />
          Default quantity
        </label>
        {[['Ascending', false], ['Descending', true]].map(([text, newest]) => (
          <label key={text} className={`${menuItem} flex items-center gap-2`} title={newest ? 'Last added item on top' : 'First added item on top'}>
            <input type="checkbox" checked={newestFirst === newest} onChange={() => onOrder(newest)} className="h-4 w-4 accent-[#64283A] dark:accent-[#D4A847]" />
            {text}
          </label>
        ))}
      </DropdownMenu>
    </>
  );
}

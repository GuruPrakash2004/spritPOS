// The item code / item name box of a Purchase Bill line: typing opens the item grid under it (the same one the other
// item pickers use) instead of the browser's own full-screen dropdown. ↑↓ choose, Enter or a click picks and the cursor
// goes to PB Qty, Esc closes.

import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import ItemPickGrid from '../ItemPickGrid';
import { searchItems } from '../../../data/itemSearch';

/** Renders one item box. `onType` gets the typed text, `onPick` the chosen item. */
export default function ItemCell({ value, onType, onPick, disabled, className, label }) {
  const listId = useId();
  const [box, setBox] = useState(null);   // the input's place on screen while the list is open
  const [at, setAt] = useState(0);
  const matches = box && value.trim() ? searchItems(value, 100, true) : [];   // a purchase takes items with no stock too
  const open = matches.length > 0;
  const current = Math.min(at, matches.length - 1);

  /** Chooses an item and moves on to its quantity. */
  const pick = (item, input) => {
    setBox(null);
    onPick(item);
    const row = input?.closest('tr');
    window.setTimeout(() => { const qty = row?.querySelector('[aria-label^="PB Qty"]'); qty?.focus(); qty?.select(); }, 0);   // selected: typing replaces the 1
  };

  /** ↑↓ / Enter / Esc on the open list. */
  const onKeyDown = (e) => {
    if (!open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setAt(Math.max(0, Math.min(matches.length - 1, current + (e.key === 'ArrowDown' ? 1 : -1))));
    else if (e.key === 'Enter') pick(matches[current], e.currentTarget);
    else if (e.key === 'Escape') setBox(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  /** Where the list goes: under the box, or above it when there is more room there; never off the right edge. */
  const place = () => {
    const width = Math.min(760, window.innerWidth - 16);
    const below = window.innerHeight - box.bottom;
    const side = below >= 300 || below >= box.top ? { top: box.bottom + 2 } : { bottom: window.innerHeight - box.top + 2 };
    return { position: 'fixed', left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)), width, ...side };
  };

  return (
    <>
      <input value={value} disabled={disabled} autoComplete="off" spellCheck={false} className={className} aria-label={label}
        role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        onChange={e => { onType(e.target.value); setAt(0); setBox(e.target.getBoundingClientRect()); }}
        onBlur={() => setBox(null)} onKeyDown={onKeyDown} />
      {open && createPortal(
        <div style={place()} className="z-[60] shadow-2xl" onMouseDown={e => e.preventDefault()}>
          <ItemPickGrid id={listId} items={matches} at={current} showStock showRate className="max-h-64"
            onPick={item => pick(item, document.querySelector(`[aria-controls="${listId}"]`))} />
        </div>,
        document.body,
      )}
    </>
  );
}

// Sales Invoice: the gear's "Default quantity" tick. Ticked, a picked item goes straight onto the bill with quantity 1 and
// the cursor stays in the item box; unticked, the cursor goes to Qty first. Kept in this browser only.

const KEY = 'vlqms_si_default_qty';

/** True while the tick is on. */
export function readDefaultQty() {
  try { return !!JSON.parse(localStorage.getItem(KEY) ?? 'null')?.on; } catch { return false; }
}

/** Remembers the tick. */
export function writeDefaultQty(on) {
  try { localStorage.setItem(KEY, JSON.stringify({ on })); } catch { /* not remembered */ }
}

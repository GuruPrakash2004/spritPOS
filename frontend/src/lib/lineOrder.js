// Sales Invoice: the order of the bill's lines (the gear's Ascending / Descending). Ascending: first added on top.
// Descending: last added on top. Kept in this browser only.

const KEY = 'vlqms_si_newest_first';

/** True for Descending. */
export function readNewestFirst() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

/** Remembers the choice. */
export function writeNewestFirst(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* not remembered */ }
}

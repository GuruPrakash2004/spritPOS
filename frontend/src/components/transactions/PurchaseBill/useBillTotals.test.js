// The Purchase Bill total is the desktop's: TOT + OTHAMT with the paise kept (no round-off to the rupee).
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useBillTotals } from './useBillTotals';

/** Builds one bill line with the given quantity and rate. */
const row = (qty, rate) => ({ uid: 1, stock: null, code: 'X1', name: 'Test item', qoh: 0, qty, rate, cgstPct: 0, sgstPct: 0, cessPct: 0, compCess: 0 });

/** Runs the bill totals hook on the given rows and invoice value. */
function run(rows, invValue, otherAmt = '0') {
  return renderHook(() => useBillTotals({
    rows, screen: null, opening: false, editing: null, view: false, tcsAmt: '0', otherAmt, invValue,
    supplier: 'KSBCL', pbDate: '2026-12-03', allowEditDate: true,
  })).result.current;
}

describe('Purchase Bill total (legacy: no round-off)', () => {
  it('keeps the paise: the total is the lines and the bill balances to zero against the invoice', () => {
    const t = run([row(2, 1000.49)], '2000.98');
    expect(t.totals.net).toBe(2000.98);
    expect(t.balance).toBeCloseTo(0, 2);
    expect(t.balanced).toBe(true);
  });

  it('adds the Other Amount, which may be negative', () => {
    expect(run([row(2, 1000.49)], '2001.00', '0.02').balanced).toBe(true);
    expect(run([row(2, 1000.49)], '2000.00', '-0.98').totals.net).toBe(2000);
  });

  it('shows the real difference when the invoice value does not match (no rounding hides it)', () => {
    const t = run([row(2, 1000.49)], '2001.00');
    expect(t.totals.net).toBe(2000.98);
    expect(t.balance).toBeCloseTo(0.02, 2);
    expect(t.balanced).toBe(false);
  });
});

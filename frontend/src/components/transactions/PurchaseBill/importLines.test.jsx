import { describe, expect, it } from 'vitest';
import { balanceProblem, docCheck, editLine, exportRows, importCounts, importProblem, initialLines, manualLine, rupees } from './importLines';

const parsed = {
  lines: [
    { description: 'A', qty: 24, rate: 770, match: { item_code: 'OM-750', status: 'auto', candidates: [] } },
    { description: 'B', qty: 6, rate: 100, match: { item_code: 'RC-750', status: 'suggest', candidates: [] } },
    { description: 'C', qty: 6, rate: 100, match: { item_code: '', status: 'none', candidates: [] } },
  ],
};

describe('Import PDF review', () => {
  it('starts matched lines with their item and failed lines empty', () => {
    expect(initialLines(parsed).map(l => l.code)).toEqual(['OM-750', 'RC-750', '']);
  });
  it('counts the bill lines, matched (with those to check), failed and skipped', () => {
    const ls = initialLines(parsed);
    expect(importCounts(ls)).toEqual({ onBill: 3, added: 0, matched: 2, toCheck: 1, failed: 1, skipped: 0 });
    // picking an item for the failed line, and changing the guessed one, makes both sure matches
    expect(importCounts([ls[0], { ...ls[1], code: 'KF-650', checked: true }, { ...ls[2], code: 'MM-750', checked: true }])).toEqual({ onBill: 3, added: 0, matched: 3, toCheck: 0, failed: 0, skipped: 0 });
    expect(importCounts([ls[0], ls[1], { ...ls[2], skip: true }])).toEqual({ onBill: 3, added: 0, matched: 2, toCheck: 1, failed: 0, skipped: 1 });
  });
  it('blocks Apply while a line has no item, naming its S.No; allows it once picked or skipped', () => {
    const ls = initialLines(parsed);
    expect(importProblem(ls)).toBe('Pick an item for S.No 3, or skip it.');
    expect(importProblem([ls[0], ls[1], { ...ls[2], code: 'RC-750' }])).toBe('');
    expect(importProblem([ls[0], ls[1], { ...ls[2], skip: true }])).toBe('');
  });
  it('names the line that has no quantity', () => {
    const ls = initialLines(parsed).map(l => ({ ...l, code: 'X' }));
    expect(importProblem([ls[0], { ...ls[1], qty: 0 }, ls[2]])).toBe('S.No 2 needs a quantity.');
  });
  it('refuses a bill with every line skipped', () => {
    expect(importProblem(initialLines(parsed).map(l => ({ ...l, skip: true })))).toMatch(/skipped/);
  });
  it('editing CBs works out the bottles and the amount; editing the quantity splits it back', () => {
    const l = { ...initialLines(parsed)[0], cbs: 1, btls: 0, qty: 12, rate: 100, rateCb: 1200, amount: 1200 };
    const a = editLine(l, 'cbs', '2', 12);
    expect([a.qty, a.amount]).toEqual([24, 2400]);
    const b = editLine(a, 'qty', '30', 12);
    expect([b.cbs, b.btls, b.amount]).toEqual([2, 6, 3000]);
    expect(editLine(b, 'rateCb', '2400', 12).rate).toBe(200);
  });
  it('a hand-added line starts empty, numbered after the bill, and counts as added', () => {
    const ls = initialLines(parsed);
    const m = manualLine(ls);
    expect(m.sl_no).toBe(4);
    expect(importCounts([...ls, m]).added).toBe(1);
    expect(importProblem([...ls.map(l => ({ ...l, code: 'X' })), m])).toBe('Pick an item for S.No 4, or skip it.');
  });
  it('a line the user picked an item for counts as checked, not a guess', () => {
    const ls = initialLines(parsed);
    expect(importCounts([ls[0], { ...ls[1], checked: true }, ls[2]]).toCheck).toBe(0);
  });
});

describe('Importer page checks', () => {
  const doc = (value, amounts, extra = {}) => ({ header: { supplier_inv_value: value, tcs: 0, cess: 0, supplier: { name: 'S' }, ...extra }, lines: amounts.map(a => ({ amount: a, match: { item_code: 'X' } })) });
  it('the arithmetic dot: agree, differ, or no total on the bill', () => {
    expect(docCheck(doc(1000, [600, 400])).ok).toBe(true);
    expect(docCheck(doc(1000, [600, 300]))).toEqual({ ok: false, diff: 100 });
    expect(docCheck(doc(0, [600])).ok).toBeNull();
    expect(docCheck(doc(1010, [600, 400], { tcs: 10 })).ok).toBe(true);
  });
  it('the AI balance blocks reading with a reason; an unknown balance or no spending limit does not', () => {
    expect(balanceProblem(null)).toBe('');
    expect(balanceProblem({ configured: true, remaining: 3 })).toBe('');
    expect(balanceProblem({ configured: true, remaining: null })).toBe('');
    expect(balanceProblem({ configured: true, remaining: 0 })).toMatch(/no balance/);
    expect(balanceProblem({ configured: false })).toMatch(/not set up/);
  });
  it('shows dollars as rupees at the shop rate', () => {
    expect(rupees(1.98, 88)).toBe('₹174.24');
    expect(rupees(0.01, 90)).toBe('₹0.90');
  });
  it('the Excel rows repeat the header on every line', () => {
    const rows = exportRows({ header: { supplier: { name: 'KSBCL' }, supplier_inv_no: 'A1', supplier_inv_date: '1/1/26' }, lines: [{ sl_no: 1, description: 'X', match: { item_code: 'C' } }, { sl_no: 2, description: 'Y', match: { item_code: 'D' } }] });
    expect(rows.map(r => [r.Supplier, r['Invoice no.'], r['S.No']])).toEqual([['KSBCL', 'A1', 1], ['KSBCL', 'A1', 2]]);
  });
});

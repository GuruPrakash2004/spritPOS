import { describe, expect, it } from 'vitest';
import { editLine, importCounts, importProblem, initialLines, manualLine } from './importLines';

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

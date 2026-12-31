// Designer-added grid columns: which fields they are, what a line sends, and what is refused.
import { describe, expect, it } from 'vitest';
import { lineBody, lineFields, lineProblem, lineValue, workedLines } from './lineExtras';

const screen = {
  doc_id: 1,
  inputs: { line: { QTY: 'qty', MRP: 'item.mrp' } },
  fields: [
    { code: 'BATCH', caption: 'Batch No', type: 'Text', section: 'Detail', order: 2, line_extra: true, mandatory: true },
    { code: 'MRPVAL', caption: 'MRP Value', type: 'Numeric', section: 'Detail', order: 1, line_extra: true, formula: '#QTY# * #MRP#' },
    { code: 'SRQTY', caption: 'Qty', section: 'Detail', order: 0 },
  ],
};

describe('added line columns', () => {
  const fields = lineFields(screen);

  it('takes only the added columns, in the designer order', () => {
    expect(fields.map(f => [f.key, f.label])).toEqual([['MRPVAL', 'MRP Value'], ['BATCH', 'Batch No']]);
  });

  it('sends what was typed or saved, never a worked-out column', () => {
    expect(lineValue({ extras: { batch: 'A1' } }, fields[1])).toBe('A1');
    expect(lineBody(fields, { extras: { BATCH: 'A1' } })).toEqual({ extras: { BATCH: 'A1' } });
    expect(lineBody([], { extras: { BATCH: 'A1' } })).toEqual({});
  });

  it('names the line with a blank mandatory box', () => {
    expect(lineProblem(fields, [{ extras: { BATCH: 'A1' } }, {}])).toBe('Row 2: Enter the Batch No');
  });

  it('works out a formula column from the line', () => {
    const [row] = workedLines(screen, [{ qty: 3, item_code: 'X' }], () => ({ mrp: 10 }));
    expect(Object.values(row)).toContain(30);
  });
});

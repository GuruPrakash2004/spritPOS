// Excel import of document lines: the first row must be Item Code / Qty / Rate; duplicate items are skipped.
import { describe, expect, it } from 'vitest';
import { readDocLines } from './docExcel';
import { xlsxFile } from '../test/xlsxFile';

/** An .xlsx file of the given comma-separated lines. */
const file = (...lines) => xlsxFile(lines, 'lines.xlsx');

describe('readDocLines', () => {
  it('reads item, qty and rate and skips a repeated item', async () => {
    const rows = await readDocLines(file('Item Code,Qty,Rate', 'vin-750,12,640', 'VIN-750,3,640', 'RC-750,6,'));
    expect(rows).toEqual([{ code: 'VIN-750', qty: 12, rate: 640 }, { code: 'RC-750', qty: 6, rate: null }]);
  });
  it('accepts ItemCode as one word, as the exe\'s own template writes it', async () => {
    expect((await readDocLines(file('ItemCode,Qty,Rate', 'A1,2,5')))[0]).toMatchObject({ code: 'A1', qty: 2 });
  });
  it('takes only .xlsx', async () => {
    await expect(readDocLines(new File(['Item Code,Qty,Rate'], 'lines.csv'))).rejects.toThrow('is not an .xlsx file');
  });
  it('refuses any other first row with the exe\'s message', async () => {
    await expect(readDocLines(file('Code,Quantity,Price', 'A1,2,5'))).rejects.toThrow('Please Select the valid template');
  });
});

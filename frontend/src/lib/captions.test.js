// The Doc Designer's captions: used when the designer has one, the web's wording otherwise; hidden total rows are left out.
import { describe, expect, it } from 'vitest';
import { captionOf, captionedRows } from './captions';

const screen = { fields: [{ code: 'TOTCGST', caption: 'Total CGST Amount' }, { code: 'TCS', caption: 'TCS' }, { code: 'TOTCESS', caption: 'Cess', hidden: true }] };

describe('designer captions', () => {
  it('uses the designer caption, and follows a changed one', () => {
    expect(captionOf(screen, 'totcgst', 'CGST')).toBe('Total CGST Amount');
    expect(captionOf({ fields: [{ code: 'TOTCGST', caption: 'CGST Total' }] }, 'TOTCGST', 'CGST')).toBe('CGST Total');
  });

  it('keeps the web wording without a definition or a real caption', () => {
    expect(captionOf(null, 'TOTCGST', 'CGST')).toBe('CGST');
    expect(captionOf(screen, 'TCS', 'TCS amount')).toBe('TCS amount');
  });

  it('labels total rows and drops the hidden ones', () => {
    expect(captionedRows(screen, [['TOTCGST', 'CGST', 1], ['TOTCESS', 'Cess', 2]])).toEqual([['TOTCGST', 'Total CGST Amount', 1]]);
  });
});

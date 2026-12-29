// Tests for stock sheets (Compare Stock): the columns are found from the headers, and the comparison gives the desktop statuses.
import { describe, expect, it } from 'vitest'
import { compareSheets, guessColumns, sheetItems, toSheet } from './stockSheet'

describe('stock sheets', () => {
  it('finds the closing qty and value columns (not litres) under a title row', () => {
    const sheet = toSheet('old.xlsx', [['Stock Balance'], ['Item Code', 'Item Name', 'Op Qty', 'Cl Qty', 'Cl Litres', 'Cl Value'], ['VIN-750', 'Vintage', '9', '10', '7.5', '8000']])
    const cols = guessColumns(sheet)
    expect(cols).toEqual({ header: 1, code: 0, name: 1, qty: 3, value: 5 })
    expect(sheetItems(sheet, cols)).toEqual([{ key: 'vin-750', code: 'VIN-750', name: 'Vintage', qty: 10, value: 8000 }])
  })

  it('skips total rows and adds up repeated items', () => {
    const sheet = toSheet('new.xlsx', [['ItemCode', 'ItemName', 'ClosingQty', 'Value'], ['VIN-750', 'Vintage', '1,000', '10'], ['VIN-750', 'Vintage', '5', '1'], ['Total', '', '1005', '11']])
    expect(sheetItems(sheet, guessColumns(sheet))).toEqual([{ key: 'vin-750', code: 'VIN-750', name: 'Vintage', qty: 1005, value: 11 }])
  })

  it('says when a sheet is empty', () => {
    expect(() => toSheet('empty.xlsx', [])).toThrow(/No records found/)
  })

  it('gives the desktop statuses', () => {
    /** It. */
    const it = (code, qty, value) => ({ key: code.toLowerCase(), code, name: code, qty, value })
    const rows = compareSheets([it('A', 5, 50), it('B', 2, 20), it('C', 1, 10), it('D', 1, 10)], [it('A', 5, 50), it('B', 3, 30), it('C', 1, 12), it('E', 1, 1)])
    const by = Object.fromEntries(rows.map(r => [r.code, r]))
    expect(by.A.status).toBe('OK')
    expect(by.B).toMatchObject({ status: 'Qty Mismatch Value Mismatch', qtyDiff: 1, valueDiff: 10 })
    expect(by.C.status).toBe('Value Mismatch')
    expect(by.D.status).toBe('Item Not found (New)')
    expect(by.E.status).toBe('Item Not found (Old)')
    expect(rows[rows.length - 1].status).toBe('OK')
  })
})

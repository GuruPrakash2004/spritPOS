// A real .xlsx file holding the given rows, for the tests of the import screens.
import * as XLSX from '@e965/xlsx';

/** `rows` is an array of arrays (cells), or of comma-separated strings without quoted commas. */
export function xlsxFile(rows, name = 'sheet.xlsx') {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows.map(r => (Array.isArray(r) ? r : r.split(',')))), 'Sheet1');
  return new File([XLSX.write(book, { type: 'array', bookType: 'xlsx' })], name);
}

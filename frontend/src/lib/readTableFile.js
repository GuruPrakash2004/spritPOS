// Reads the spreadsheet a user picks for an import into rows of text (an array of arrays). Only .xlsx is taken.
// The Excel reader is loaded only when needed. Everything is read in the browser; nothing is sent anywhere.

/** Rows of the file's first sheet, every cell as text. Throws an Error with a message for the user when it can't be read. */
export async function readTableFile(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error(`${file.name} is not an .xlsx file. Save it as .xlsx in Excel and pick it again.`);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4B) throw new Error('not a workbook');   // an .xlsx is a zip ("PK"); a renamed text file is not
    const XLSX = await import('@e965/xlsx');
    const book = XLSX.read(bytes, { type: 'array' });
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet) throw new Error('empty');
    return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: false })
      .map(r => r.map(c => String(c ?? '')))
      .filter(r => r.some(c => c.trim() !== ''));
  } catch {
    throw new Error(`${file.name} could not be read as an .xlsx file. Open it in Excel, save it again and pick it.`);
  }
}

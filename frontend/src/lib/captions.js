// Labels taken from the Doc Designer: a screen asks by the desktop's field name (TOTCGST, PBQTY ...) and gets the
// designer's caption, so a caption changed there shows on the web once the definition is read again. Without a definition,
// or without a caption for that field, the web's own wording (the fallback) stays.

/** The designer's row of a field in a screen definition (GET /designer/screen/{id}), by its column name. */
export const designerField = (screen, code) => screen?.fields?.find(f => String(f.code).toLowerCase() === String(code).toLowerCase());

/** The designer's caption of a field, else `fallback` (a caption that only repeats the column name doesn't count). */
export function captionOf(screen, code, fallback) {
  const text = String(designerField(screen, code)?.caption ?? '').trim();
  return text && text.toLowerCase() !== String(code).toLowerCase() ? text : fallback;
}

/** Total rows `[code, fallback, value]` with the designer's captions, without the fields it hides. */
export const captionedRows = (screen, rows) => rows
  .filter(([code]) => !designerField(screen, code)?.hidden)
  .map(([code, fallback, value]) => [code, captionOf(screen, code, fallback), value]);

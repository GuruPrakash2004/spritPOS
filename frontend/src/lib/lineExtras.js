// Columns added in the Doc Designer's Detail section of a document with an item grid: what each column is, what a line
// holds for it, what is sent with the line, and the value of a column the designer works out with a formula.
// The server marks these fields `line_extra` in the screen definition; a line keeps what was typed in `line.extras`.

import { extraProblem, toFieldConfig } from './designerFields';
import { compute, isSupported } from './formulas';

/** The added columns of a document, in the designer's order, as field configs. */
export const lineFields = (screen) => (screen?.fields ?? [])
  .filter(f => f.line_extra)
  .sort((a, b) => a.order - b.order)
  .map(f => ({ ...toFieldConfig(f, screen.doc_id), lockedAlways: !!f.readonly || !!f.formula, formula: f.formula || undefined }));

/** What a line holds for a column: the typed (or saved) value, else the designer's default. */
export function lineValue(line, f) {
  const key = Object.keys(line?.extras ?? {}).find(k => k.toLowerCase() === f.key.toLowerCase());
  return (key ? line.extras[key] : f.default) ?? '';
}

/** `{extras}` for one line of the request body; nothing when the document has no added column. */
export const lineBody = (fields, line) => {
  const typed = (fields ?? []).filter(f => !f.formula);
  return typed.length ? { extras: Object.fromEntries(typed.map(f => [f.key, lineValue(line, f)])) } : {};
};

/** The first mistake among the lines' added columns ("Row 2: Enter the Batch"), or null. */
export function lineProblem(fields, lines) {
  for (const [i, line] of lines.entries()) {
    for (const f of fields) {
      if (f.lockedAlways) continue;
      const wrong = extraProblem(f, { extras: { [f.key]: lineValue(line, f) } });
      if (wrong) return `Row ${i + 1}: ${wrong}`;
    }
  }
  return null;
}

/** Per line, the columns that have a formula, worked out as the server does. `itemOf(line)` is the item's master row. */
export function workedLines(screen, lines, itemOf) {
  const added = lineFields(screen).filter(f => f.formula && isSupported(f.formula));
  if (!added.length) return [];
  const spec = screen.inputs?.line ?? {};
  const rows = lines.map(line => ({
    ...(line.extras ?? {}),
    ...Object.fromEntries(Object.entries(spec).map(([col, src]) => [col, src.startsWith('item.') ? itemOf?.(line)?.[src.slice(5)] : line[src]])),
  }));
  return compute(screen.fields, {}, rows, { SVTSYSNAME: 'WEB' }).rows;
}

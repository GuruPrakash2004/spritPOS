// Which boxes a bill's header block holds and in what order: the Doc Designer's Header rows decide. A row the web app has its own
// box for (`web_key`, e.g. supplier_inv_no) shows that box; any other row is drawn from the designer as an extra field. A field
// added in the designer therefore appears in place after "Refresh from Doc Designer", with no change to the screen.

/** The designer's Header rows, in its order. */
const headerRows = (screen) => (screen?.fields ?? [])
  .filter(f => String(f.section || 'Header').toLowerCase() === 'header')
  .sort((a, b) => a.order - b.order);

/**
 * @param {object|null} screen the designer's definition of the bill's header table
 * @param {object} widgets the web app's own boxes by web key; a falsy value is a box that is not to be shown
 * @param {object[]} extras the extra field configs (useBillExtras)
 * @returns {{ key: string, widget?: object, extra?: object }[]} what to draw, in order; boxes with no designer row come last
 */
export function headerSlots(screen, widgets, extras) {
  const slots = [];
  const listed = new Set();
  for (const row of headerRows(screen)) {
    if (row.web_key && row.web_key in widgets) {
      listed.add(row.web_key);
      if (widgets[row.web_key]) slots.push({ key: row.web_key, widget: widgets[row.web_key] });
    } else {
      const extra = extras.find(e => e.key === row.code);
      if (extra) slots.push({ key: extra.key, extra });
    }
  }
  for (const [key, widget] of Object.entries(widgets)) if (!listed.has(key) && widget) slots.push({ key, widget });
  return slots;
}

/** The codes of the designer's rows in one section. */
const codesIn = (screen, section) => new Set((screen?.fields ?? [])
  .filter(f => String(f.section || 'Header').toLowerCase() === section)
  .map(f => f.code));

/** The bill's extras that are Total rows, in the designer's order: drawn inside the totals panel. */
export function totalExtras(screen, bill) {
  const order = new Map((screen?.fields ?? []).map(f => [f.code, f.order]));
  const total = codesIn(screen, 'total');
  return bill.fields.filter(f => total.has(f.key)).sort((a, b) => order.get(a.key) - order.get(b.key));
}

/** The bill's extras drawn under "Additional details": not Header rows, nor Total rows when the screen draws those in its totals panel. */
export function footerExtras(screen, bill, totalsInPanel = false) {
  const header = codesIn(screen, 'header');
  const total = totalsInPanel ? codesIn(screen, 'total') : new Set();
  return { ...bill, fields: bill.fields.filter(f => !header.has(f.key) && !total.has(f.key)) };
}

// The rows of the Purchase Bill's Totals panel, taken from the bill's worked-out totals.

import { captionedRows } from '../../../lib/captions';

/** The Total section's rows `[field name, label, value]`, in the desktop's order, with the Doc Designer's captions. */
export const totalRowsOf = (screen, totals) => captionedRows(screen, [
  ['TOTAMT', 'Basic amount', totals.basic], ['TCS', 'TCS', totals.tcs], ['TOTCGST', 'CGST', totals.cgst], ['TOTSGST', 'SGST', totals.sgst],
  ['TOTCESS', 'Cess', totals.cess], ['TOTCOMPCESS', 'Comp. cess', totals.compCess],
  ['TOT', 'Total amount', Math.round((totals.net - totals.other) * 100) / 100], ['OTHAMT', 'Other amount', totals.other],
]);

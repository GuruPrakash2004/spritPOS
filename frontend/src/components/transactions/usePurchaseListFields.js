// The Purchase Bill's List window shows the desktop's own fields (every TrnHdrPB column, captions from the Doc
// Designer), read while the window is open.

import { useEffect, useState } from 'react';
import { getPurchaseBillListFields } from '../../lib/api';
import { useCaptions } from '../../hooks/useCaptions';

const EXTRA = [{ key: 'status', label: 'Status' }, { key: 'qty', label: 'Qty', kind: 'number' }, { key: 'added_by', label: 'Added By' }];

const USUAL = ['PBNO', 'PBDate', 'SUPPNAME', 'GRNDTOT'];   // ticked when the desktop has saved none

/** Returns `{ columns, defaults, values }` for the window; undefined while being read; null otherwise (not Purchase Bill, no database). */
export function usePurchaseListFields(on, fromDate, docs) {
  const cap = useCaptions(on ? 'TrnHdrPB' : '');
  const [found, setFound] = useState(undefined);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    getPurchaseBillListFields({ from_date: fromDate })
      .then(data => { if (live) setFound(data?.columns?.length ? data : null); })
      .catch(() => { if (live) setFound(null); });   // the web's own columns stay
    return () => { live = false; };
  }, [on, fromDate, docs]);   // `docs`: read again when the list is refreshed
  if (!on) return null;
  if (!found) return found;
  return {
    columns: [...found.columns.map(c => ({ key: c.key, kind: c.kind, label: cap(c.key, c.key) })), ...EXTRA],
    defaults: [...(found.defaults.length ? found.defaults : USUAL), 'status'],
    values: found.rows,
  };
}

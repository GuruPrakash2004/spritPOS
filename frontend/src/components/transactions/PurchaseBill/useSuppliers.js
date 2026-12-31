// The Purchase Bill's supplier list (Supplier Master: name, code and address, else city), reloaded when the tab is
// returned to, so a supplier just added in another tab can be picked.

import { useEffect, useState } from 'react';
import { errorText, getSuppliers } from '../../../lib/api';

/** The list's rows from the master's records. */
const rowsOf = (list) => list.filter(x => x.active).map(x => ({ name: x.name, code: x.code, city: x.city ?? '', state: x.state ?? '', address: [x.address, x.city].filter(Boolean).join(', ') }));

/** Use suppliers. A failed first load is reported through `setToast`. */
export function useSuppliers(setToast) {
  const [suppliers, setSuppliers] = useState([]);
  useEffect(() => {
    getSuppliers().then(list => setSuppliers(rowsOf(list))).catch(e => setToast({ kind: 'error', text: errorText(e) }));
  }, [setToast]);
  useEffect(() => {
    /** Reload. */
    const reload = () => { void getSuppliers().then(list => setSuppliers(rowsOf(list))).catch(() => undefined); };
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, []);
  return suppliers;
}

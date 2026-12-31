// The header columns the database / Doc Designer added to a bill (Sales Invoice: TrnHdrSINV, Purchase Bill: TrnHdrPB).
//
// The fields follow the current definition: after "Refresh from Doc Designer" the open bill shows them at once, keeping what
// was typed (values are held by column name). Values ride in `extras` and go to the server with the bill.

import { useCallback, useMemo, useState } from 'react';
import { useScreenFields } from '../../hooks/useScreenFields';
import { defaultFor, extraProblem, ruleHolds, ruleValues, valueOf } from '../../lib/designerFields';

// `omit`: a pattern matched against a field's column name and caption; matching fields are not drawn or sent
// (Sales Invoice leaves out "Amount In Words" and "Remarks", which the desktop's bill screen does not show).
/** Dropped. */
const dropped = (omit, list) => (omit ? list.filter(f => !omit.test(`${f.key} ${f.label ?? ''}`)) : list);

/** The designer's default values (FldDefStdDefault) a new document starts with, later ones seeing the earlier ones. */
const startValues = (fields) => fields.reduce((values, f) => {
  const v = defaultFor(f, values);
  return v === undefined ? values : { ...values, [f.key]: v };
}, {});

/** Use bill extras. */
export function useBillExtras(table, idPrefix, omit) {
  const live = useScreenFields(`table:${table}`);
  const [typed, setForm] = useState({ extras: {} });
  const [errors, setErrors] = useState({});
  const fields = useMemo(() => dropped(omit, live.fields), [live.fields, omit]);
  // What is on screen: the defaults, with whatever has been typed (or cleared) laid over them.
  const form = useMemo(() => ({ extras: { ...startValues(fields), ...typed.extras } }), [fields, typed]);
  /** Clears the typed values for the next bill. */
  const refresh = useCallback(() => { setForm({ extras: {} }); setErrors({}); }, []);

  /** Check the extras (mandatory / number / length); true when fine. Sets the inline errors otherwise. */
  const check = () => {
    const out = {};
    for (const f of fields) { const wrong = extraProblem(f, form); if (wrong) out[f.key] = wrong; }
    setErrors(out);
    const first = Object.keys(out)[0];
    if (first) document.getElementById(`${idPrefix}-x-${first}`)?.focus();   // the cursor goes to the first mistake
    return !first;
  };
  // A held bill sends only what has been filled in (it is not finished); a saved one sends every field.
  /** Body. */
  const body = (hold = false) => Object.fromEntries(fields
    .filter(f => !f.lockedAlways && !(f.hideWhen && ruleHolds(f.hideWhen, ruleValues(form))))
    .map(f => [f.key, valueOf(form, f) ?? ''])
    .filter(([, v]) => !hold || String(v).trim() !== ''));

  /** Put a recalled held bill's extras back (the server names columns as the table spells them). */
  const load = (saved) => {
    const lower = Object.fromEntries(Object.entries(saved ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    setForm({ extras: Object.fromEntries(fields.map(f => [f.key, lower[f.key.toLowerCase()] ?? ''])) });   // a saved bill shows what it holds, not the defaults
  };

  return { fields, form, setForm, errors, check, body, load, refresh };
}

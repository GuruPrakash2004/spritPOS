// Physical Stock Entry's Summary Report (the exe's Show Summary): counted and system stock per group and package, in bottles,
// litres and cases + loose bottles, with a total row under each group, and its Excel export.

import { Fragment, useMemo } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { toastStore } from '../common/toastStore';
import { downloadXls } from '../../lib/xlsExport';
import { groupLabel } from '../../lib/formatters';
import { panel, secondaryButton, tableBody, tableHead } from '../../lib/styles';

const COLUMNS = ['Group', 'Package', 'Physical Stock (Bottles)', 'System Stock (Bottles)', 'Difference', 'Physical Stock (Ltrs)', 'System Stock (Ltrs)', 'Physical Stock Cases', 'System Stock Cases'];

/** "3 Cases,11 Bottles". */
const casesText = (cases, loose) => [cases ? `${cases} ${cases > 1 ? 'Cases' : 'Case'}` : '', loose ? `${loose} ${loose > 1 ? 'Bottles' : 'Bottle'}` : ''].filter(Boolean).join(',');

/** The counted rows summed by group, then package. */
function summarise(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.group)) groups.set(r.group, new Map());
    const packs = groups.get(r.group);
    const s = packs.get(r.package) || { package: r.package, phys: 0, sys: 0, physL: 0, sysL: 0, physCases: 0, sysCases: 0, physLoose: 0, sysLoose: 0 };
    const counted = Number(r.physical) || 0;
    s.phys += counted; s.sys += r.system_qty;
    s.physL += counted * r.litres_per_bottle; s.sysL += r.system_qty * r.litres_per_bottle;
    if (r.bottles_per_case > 0) {   // frmTrnPSE.btnShowSumm: whole cases and the loose bottles left over, per item
      const pc = Math.floor(counted / r.bottles_per_case), sc = Math.floor(r.system_qty / r.bottles_per_case);
      s.physCases += pc; s.sysCases += sc; s.physLoose += counted - pc * r.bottles_per_case; s.sysLoose += r.system_qty - sc * r.bottles_per_case;
    }
    packs.set(r.package, s);
  }
  return [...groups].map(([group, packs]) => ({ group, packs: [...packs.values()] }));
}

/** A package's cells after the group, in column order. */
const cellsOf = (s) => [s.package, s.phys, s.sys, s.phys - s.sys, s.physL.toFixed(3), s.sysL.toFixed(3), casesText(s.physCases, s.physLoose), casesText(s.sysCases, s.sysLoose)];

/** Renders the summary report of the loaded rows. */
export default function PhysicalSummary({ rows }) {
  const summary = useMemo(() => summarise(rows), [rows]);
  /** Export to Excel. */
  const exportSummary = async () => {
    if (!(await toastStore.defer('ok', 'The summary will be exported to Excel when this closes.', 'Export cancelled.'))) return;
    const data = summary.flatMap(g => g.packs.map(s => Object.fromEntries([groupLabel(g.group), ...cellsOf(s)].map((v, i) => [COLUMNS[i], v]))));
    downloadXls('Physical_Stock_Summary', 'Physical Stock Summary Report', `as on ${new Date().toLocaleDateString('en-GB')}`, COLUMNS.map(l => ({ key: l, label: l })), data);
  };
  return (
    <section className={`${panel} max-h-[55vh] overflow-auto`} aria-label="Summary Report">
      <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs font-bold">Summary Report
        <button type="button" onClick={() => void exportSummary()} className={secondaryButton}><FileSpreadsheet size={14} />Export to Excel</button></div>
      <table className="w-full text-xs">
        <thead className={`${tableHead} sticky top-0`}>
          <tr>{COLUMNS.map((c, i) => <th key={c} className={`px-3 py-2 ${i > 1 ? 'text-right' : ''}`}>{c}</th>)}</tr>
        </thead>
        <tbody className={tableBody}>
          {summary.map(g => (
            <Fragment key={g.group}>
              {g.packs.map((s, i) => (
                <tr key={s.package}>
                  {i === 0 && <td rowSpan={g.packs.length} className="border-r border-line bg-stone-50 px-3 py-1.5 align-middle dark:bg-white/5">{groupLabel(g.group)}</td>}
                  {cellsOf(s).map((v, x) => <td key={x} className={`px-3 py-1.5 ${x ? 'text-right tabular-nums' : ''}`}>{v}</td>)}
                </tr>
              ))}
              <tr className="bg-stone-200 font-bold dark:bg-white/10">
                <td className="px-3 py-1.5" colSpan={2}>{groupLabel(g.group)} total</td>
                {[g.packs.reduce((a, s) => a + s.phys, 0), g.packs.reduce((a, s) => a + s.sys, 0), g.packs.reduce((a, s) => a + s.phys - s.sys, 0)].map((v, x) => <td key={x} className="px-3 py-1.5 text-right tabular-nums">{v}</td>)}
                <td colSpan={4} />
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  );
}

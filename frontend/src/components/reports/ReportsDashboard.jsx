// Customised Reports (module key "Reports Dashboard"): the list of legacy report names, with
// Generate & View, Export XLS, Email and Print. Data comes from GET /reports/custom
// (backend/app/routers/custom_reports.py); Email asks the backend to build and send the .xlsx
// (ReportEmailDialog). Period mistakes show inline under the dates; server results as popups.

import { useEffect, useState } from 'react';
import { Mail, Download, Eye, Plus, X, Loader2, Printer } from 'lucide-react';
import { badge, field, fieldError, ghostButton, iconButton, label, pageHeader, pageSub, pageTitle, panel, primaryButton, secondaryButton, sectionTitle, tableBody, tableHead, tableRow } from '../../lib/styles';
import { toast } from '../common/toastStore';
import { InlineError } from '../common/FormErrorSummary';
import { errorText, getCustomReportFilters, getCustomReportFilterValues, getCustomReportRights, listMaster, renderCustomReportPrint, runCustomReport, todayIso } from '../../lib/api';
import { downloadXls, } from '../../lib/xlsExport';
import { useCompanyProfile } from '../../hooks/useCompanyProfile';
import ReportPrintModal from '../print/ReportPrintModal';
import ReportEmailDialog, { } from './ReportEmailDialog';
import DateInput from '../common/DateInput';

/** To dmy. */
const toDmy = (iso) => iso.split('-').reverse().join('/');





// Filter On choices that pick a master record; the date choices use From / To instead.
const MASTER_FILTERS = {
  'Ledger Name': { param: 'ledger', path: 'ledgers' },
  'Supplier Name': { param: 'supplier', path: 'suppliers' },
  'Item Group': { param: 'group', path: 'item-groups' },
} ;

/** Master filter. */
const masterFilter = (on) => MASTER_FILTERS[on ];

/** Fmt cell. */
const fmtCell = (v, col) => {
  if (typeof v === 'number') return v.toLocaleString('en-IN', { maximumFractionDigits: col.key === 'litres' ? 3 : 2 });
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return toDmy(v);
  return v ?? '';
};

/** Renders the reports dashboard component. */
const ReportsDashboard = () => {
  const { company } = useCompanyProfile();
  const [selectedReport, setSelectedReport] = useState('Expense Ledger Report');
  const [filterOn, setFilterOn] = useState('Exp Date');
  const [activeFilters, setActiveFilters] = useState([]);
  // Inline mistakes: the period (under From/To) and the Filter On value / Add filter row.
  const [dateError, setDateError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [masters, setMasters] = useState({});
  // The report's own filter fields (the desktop's FilterReq fields): a field to pick values of, and whether it takes a period.
  const [defFields, setDefFields] = useState([]);
  const [hasDate, setHasDate] = useState(true);
  const [choices, setChoices] = useState(null);   // null = a built-in report: the fixed Filter On list
  const [defValues, setDefValues] = useState({});

  // Load the value list the first time a master-based Filter On is picked.
  useEffect(() => {
    const mf = masterFilter(filterOn);
    if (!mf || masters[filterOn]) return;
    listMaster(mf.path)
      .then(list => setMasters(m => ({ ...m, [filterOn]: list })))
      .catch(e => toast.error(errorText(e)));
  }, [filterOn, masters]);

  useEffect(() => {
    getCustomReportFilters(selectedReport).then(r => {
      setDefFields(r.fields);
      setHasDate(r.has_date);
      // A report the database defines offers only the filters it can apply.
      const own = r.defined ? r.choices ?? [] : null;
      setChoices(own);
      if (own) setFilterOn(own[0] ?? (r.fields[0] ? `fld:${r.fields[0].field}` : ''));
    }).catch(() => undefined);
  }, [selectedReport]);

  const defField = filterOn.startsWith('fld:') ? defFields.find(f => `fld:${f.field}` === filterOn) : null;
  useEffect(() => {
    if (!defField || defValues[defField.field]) return;
    getCustomReportFilterValues(selectedReport, defField.field)
      .then(list => setDefValues(v => ({ ...v, [defField.field]: list })))
      .catch(e => toast.error(errorText(e)));
  }, [defField, selectedReport, defValues]);

  // Reports this user may run (Admin Master (Security) → Report rights); null until loaded = show all.
  // Only reports the server has and this user may not run are hidden ("not available yet" ones stay listed).
  const [hiddenReports, setHiddenReports] = useState(new Set());
  const [serverGroups, setServerGroups] = useState({});
  useEffect(() => {
    getCustomReportRights()
      .then(r => { setHiddenReports(new Set(r.known.filter(n => !r.allowed.includes(n)))); setServerGroups(r.groups ?? {}); })
      .catch(() => undefined);
  }, []);

  // Default period: this month so far.
  const [fromDate, setFromDate] = useState(() => `${todayIso().slice(0, 8)}01`);
  const [toDate, setToDate] = useState(todayIso);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [emailRequest, setEmailRequest] = useState(null);

  const builtInCategories = [
    {
      cat: 'Expense Report',
      reports: ['Expense Ledger Report', 'Expense Report']
    },
    {
      cat: 'Purchase Report',
      reports: [
        '1.GRN Wise Purchase Report',
        '2.Day Wise Group Wise Purchase Report',
        '3.Supplier Bill Wise Purchase Report',
        'Item Wise Purchase Report-Day Wise',
        'Item Wise Purchase Report-Bill Wise',
        'Item Wise Purchase Report-Month Wise',
        'ItemWise Purchase Report',
        'MRP RATES',
        'Purchase Report- Item Wise Summary',
        'Purchase Report-MonthWise Summary'
      ]
    },
    {
      cat: 'Sales Report',
      reports: [
        '1.Deleted Invoice Report',
        '2.Sales-Item Wise Report',
        '3.Item wise Sales Report - Bill Wise',
        'Cancelled Invoice report',
        'Item wise Sales Report - Day Wise',
        'Item wise Sales Report - Month Wise',
        'Sales - Bill Wise Report',
        'Sales - Counter Wise Report',
        'Sales - Day Wise Report',
        'Sales - Group Wise Report',
        'Sales - Hourly Report',
        'Sales - Item Wise Report',
        'Sales - Month Wise Report',
        'Sales - PackageItem Wise Report',
        'Sales - Sales Person Wise Report',
        'Sales Other Payment',
        'Sales Return - Day Wise Report',
        'Sales Return Report'
      ]
    }
  ];

  // Reports the shop's database defines (the desktop's Customised Reports) are listed under their own group; a report
  // the app has built in but the database doesn't define keeps its built-in place.
  /** Report categories. */
  const reportCategories = (() => {
    const byGroup = new Map();
    for (const [name, group] of Object.entries(serverGroups)) if (group) byGroup.set(group, [...(byGroup.get(group) ?? []), name]);
    if (!byGroup.size) return builtInCategories;
    const order = ['Expense Report', 'Purchase Report', 'Sales Report'];
    const cats = [...byGroup.entries()].sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b))
      .map(([cat, reports]) => ({ cat, reports: reports.sort((x, y) => x.localeCompare(y)) }));
    const known = new Set(cats.flatMap(c => c.reports));
    const extra = builtInCategories.map(c => ({ ...c, reports: c.reports.filter(n => !known.has(n) && !(n in serverGroups)) })).filter(c => c.reports.length);
    return [...cats, ...extra];
  })();

  // The period's mistake, shown under From/To (and the cursor goes to the faulty date).
  /** Check period. */
  const checkPeriod = () => {
    const problem = !fromDate || !toDate ? 'Pick both From and To dates' : fromDate > toDate ? 'From Date cannot be after To Date' : '';
    setDateError(problem);
    if (problem) document.getElementById(!fromDate || fromDate > toDate ? 'cr-from' : 'cr-to')?.focus();
    return !problem;
  };

  const canFilter = !choices || choices.length > 0 || defFields.length > 0;

  /** Add filter. */
  const addFilter = () => {
    if (!checkPeriod()) return;
    const mf = masterFilter(filterOn);
    if (defField) {
      if (!filterValue) { setFilterError(`Pick a ${defField.caption} to filter on`); return document.getElementById('cr-val')?.focus(); }
      if (activeFilters.some(f => f.code === `${defField.field}|${filterValue}`)) return setFilterError('That filter is already applied');
      setFilterError('');
      return setActiveFilters([...activeFilters, { on: defField.caption, val: filterValue, param: 'ff', code: `${defField.field}|${filterValue}` }]);
    }
    if (mf && !filterValue) {
      setFilterError(`Pick a ${filterOn} to filter on`);
      return document.getElementById('cr-val')?.focus();
    }
    const val = mf
      ? masters[filterOn]?.find(m => m.code === filterValue)?.name ?? filterValue
      : `${toDmy(fromDate)} to ${toDmy(toDate)}`;
    if (activeFilters.some(f => f.on === filterOn && f.val === val)) return setFilterError('That filter is already applied');
    setFilterError('');
    setActiveFilters([...activeFilters, mf ? { on: filterOn, val, param: mf.param, code: filterValue } : { on: filterOn, val }]);
  };

  /** Filter codes. */
  const filterCodes = (param) => activeFilters.filter(f => f.param === param && f.code).map(f => f.code );

  /** Open email. */
  const openEmail = () => {
    if (!checkPeriod()) return;
    setEmailRequest({ name: selectedReport, from_date: fromDate, to_date: toDate,
      ledger: filterCodes('ledger'), supplier: filterCodes('supplier'), group: filterCodes('group'), ff: filterCodes('ff') });
  };

  /** Fetch report. */
  const fetchReport = async () => {
    if (!checkPeriod()) return null;
    // Reuse what is on screen when nothing has changed since Generate.
    const params = new URLSearchParams({ name: selectedReport, from_date: fromDate, to_date: toDate });
    activeFilters.forEach(f => { if (f.param && f.code) params.append(f.param, f.code); });
    const filterKey = params.toString();
    if (result?.filterKey === filterKey) return result;
    setBusy(true);
    try {
      const res = { ...(await runCustomReport(filterKey)), filterKey };
      setResult(res);
      return res;
    } catch (e) {
      toast.error(errorText(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  /** Generate. */
  const generate = async () => {
    const res = await fetchReport();
    if (res) toast.ok(`${res.rows.length} row${res.rows.length === 1 ? '' : 's'} found`);
  };

  /** Export xls. */
  const exportXls = async () => {
    const res = await fetchReport();
    if (!res) return;
    if (!res.rows.length) return toast.error('Nothing to export for this period.');
    if (!(await toast.later('ok', `${res.name} will be exported to XLS when this closes.`, 'Export cancelled.'))) return;
    downloadXls(`${res.name} ${res.from_date} to ${res.to_date}`, `${company?.name || 'Company'} - ${res.name}`,
      `Period: ${toDmy(res.from_date)} to ${toDmy(res.to_date)}`, res.columns, res.rows);
    toast.ok(`${res.name} exported to XLS`);
  };

  /** Remove filter. */
  const removeFilter = (idx) => {
    setActiveFilters(activeFilters.filter((_, i) => i !== idx));
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className={pageHeader}>
        <div>
          <h1 className={pageTitle}>Customised Reports</h1>
          <p className={pageSub}>Audit and MIS reporting across purchase, sales, stock and expenses.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={openEmail} className={secondaryButton}><Mail size={14} />Email</button>
          <button onClick={exportXls} disabled={busy} className={secondaryButton}><Download size={14} />Export XLS</button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Report catalogue */}
        <nav aria-label="Reports" className={`${panel} max-h-[640px] overflow-y-auto p-2`}>
          {reportCategories.map(g => ({ ...g, reports: g.reports.filter(r => !hiddenReports.has(r)) })).filter(g => g.reports.length).map(group => (
            <div key={group.cat} className="mb-2 last:mb-0">
              <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-stone-500 dark:text-stone-400">{group.cat}</div>
              {group.reports.map(rep => (
                <button
                  key={rep}
                  onClick={() => { setSelectedReport(rep); setChoices(null); setDefFields([]); setHasDate(true); setDefValues({}); setActiveFilters([]); setFilterError(''); setFilterOn('Exp Date'); }}
                  aria-current={selectedReport === rep ? 'true' : undefined}
                  className={`block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    selectedReport === rep
                      ? 'bg-accent-soft font-semibold text-accent-ink'
                      : 'text-stone-600 hover:bg-subtle hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-50'
                  }`}
                >
                  {rep}
                </button>
              ))}
            </div>
          ))}
        </nav>

        {/* Filters */}
        <div className={`${panel} divide-y divide-line`}>
          <div className="px-5 py-4">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">Selected report</div>
            <h2 className="mt-0.5 text-base font-semibold text-stone-900 dark:text-stone-50">{selectedReport}</h2>
          </div>

          <div className="space-y-4 p-5">
            <div className={`grid grid-cols-1 gap-4 ${masterFilter(filterOn) || defField ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3'}`}>
              {canFilter && (
              <div>
                <label htmlFor="cr-on" className={label}>Filter on</label>
                <select id="cr-on" value={filterOn} onChange={(e) => { setFilterOn(e.target.value); setFilterValue(''); }} className={field}>
                  {(choices ?? ['Exp Date', 'Bill Date', 'Ledger Name', 'Supplier Name', 'Item Group']).map(o => <option key={o}>{o}</option>)}
                  {defFields.map(f => <option key={f.field} value={`fld:${f.field}`}>{f.caption}</option>)}
                </select>
              </div>
              )}
              {defField && (
                <div>
                  <label htmlFor="cr-val" className={label}>{defField.caption}</label>
                  <select id="cr-val" value={filterValue} onChange={(e) => { setFilterValue(e.target.value); setFilterError(''); }}
                    className={`${field} ${filterError && !filterValue ? fieldError : ''}`}>
                    <option value="">{defValues[defField.field] ? `Select ${defField.caption}…` : 'Loading…'}</option>
                    {defValues[defField.field]?.map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                  {!filterValue && <InlineError message={filterError} />}
                </div>
              )}
              {masterFilter(filterOn) && (
                <div>
                  <label htmlFor="cr-val" className={label}>{filterOn}</label>
                  <select id="cr-val" value={filterValue} onChange={(e) => { setFilterValue(e.target.value); setFilterError(''); }}
                    className={`${field} ${filterError && !filterValue ? fieldError : ''}`}>
                    <option value="">{masters[filterOn] ? `Select ${filterOn}…` : 'Loading…'}</option>
                    {masters[filterOn]?.map(m => <option key={m.code} value={m.code}>{m.name}</option>)}
                  </select>
                  {!filterValue && <InlineError message={filterError} />}
                </div>
              )}
              {hasDate && (<>
              <div>
                <label htmlFor="cr-from" className={label}>From</label>
                <DateInput id="cr-from" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setDateError(''); }}
                  aria-invalid={!!dateError} className={`${field} tabular-nums ${dateError ? fieldError : ''}`} />
              </div>
              <div>
                <label htmlFor="cr-to" className={label}>To</label>
                <DateInput id="cr-to" value={toDate} onChange={(e) => { setToDate(e.target.value); setDateError(''); }}
                  aria-invalid={!!dateError} className={`${field} tabular-nums ${dateError ? fieldError : ''}`} />
                <InlineError message={dateError} />
              </div>
              </>)}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canFilter && <button onClick={addFilter} className={secondaryButton}><Plus size={14} />Add filter</button>}
              {activeFilters.map((f, i) => (
                <span key={i} className={`${badge('neutral')} py-1 pl-2 pr-1 text-xs`}>
                  <span className="text-stone-500">{f.on}:</span>
                  <span className="font-medium">{f.val}</span>
                  <button onClick={() => removeFilter(i)} className="ml-0.5 rounded p-0.5 text-stone-500 hover:bg-surface hover:text-red-600" aria-label={`Remove filter ${f.on}`}><X size={12} /></button>
                </span>
              ))}
              {filterError && (filterValue || !masterFilter(filterOn)) && <InlineError message={filterError} />}
              {activeFilters.length === 0 && <span className="text-xs text-stone-500">No filters. The whole period is shown.</span>}
              {activeFilters.length > 0 && (
                <button onClick={() => setActiveFilters([])} className={`${ghostButton} ml-auto hover:!text-red-600`}>Clear all</button>
              )}
            </div>
          </div>

          <div className="flex justify-end bg-subtle/60 px-5 py-3">
            <button onClick={generate} disabled={busy} className={primaryButton}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />}Generate report
            </button>
          </div>
        </div>
      </div>

      {result && (
        <section aria-label="Report results" className={`${panel} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
            <h2 className={sectionTitle}>{result.name}</h2>
            <div className="flex items-center gap-2 text-xs text-stone-500">
              <span className="tabular-nums">{result.header || `${toDmy(result.from_date)} – ${toDmy(result.to_date)}`}</span>
              <span className={badge('neutral')}>{result.rows.length} row{result.rows.length === 1 ? '' : 's'}</span>
              {result.rpt && <button onClick={() => setShowPrintModal(true)} disabled={!result.rows.length} className={iconButton} aria-label="Print report" title={result.rows.length ? 'Print report' : 'Nothing to print for this period'}><Printer size={14} /></button>}
              <button onClick={exportXls} className={iconButton} aria-label="Export XLS" title="Export XLS"><Download size={14} /></button>
            </div>
          </div>
          {/* Wide reports scroll sideways inside the card so the page itself never scrolls horizontally on mobile. */}
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full whitespace-nowrap text-left text-xs">
              <thead className={tableHead}>
                <tr>
                  {result.columns.map(c => (
                    <th key={c.key} className={`px-4 py-2.5 ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={tableBody}>
                {result.rows.map((row, i) => (
                  <tr key={i} className={`${tableRow} text-stone-700 dark:text-stone-200 ${row._subtotal ? 'bg-subtle font-semibold' : ''}`}>
                    {result.columns.map(c => (
                      <td key={c.key} className={`px-4 py-2 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>{fmtCell(row[c.key], c)}</td>
                    ))}
                  </tr>
                ))}
                {result.rows.length === 0 && (
                  <tr>
                    <td colSpan={result.columns.length} className="px-4 py-12 text-center text-stone-500">
                      No transactions in this period.
                    </td>
                  </tr>
                )}
              </tbody>
              {result.rows.length > 0 && result.columns.some(c => c.total) && (
                <tfoot className="sticky bottom-0 bg-[#F5F1E9] font-semibold dark:bg-[#101010]">
                  <tr>
                    {result.columns.map((c, i) => (
                      <td key={c.key} className={`px-4 py-2 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                        {c.total ? fmtCell(result.rows.reduce((sum, row) => sum + (!row._subtotal && typeof row[c.key] === 'number' ? (row[c.key] ) : 0), 0), c) : i === 0 ? 'Total' : ''}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {emailRequest && (
        <ReportEmailDialog request={emailRequest} defaultTo={company?.email ?? ''} onClose={() => setEmailRequest(null)} />
      )}

      {showPrintModal && result && result.rpt && (
        <ReportPrintModal
          title={`Print: ${result.name}`}
          formats={[result.rpt]}
          render={(_rpt, printer) => renderCustomReportPrint({ name: result.name, from_date: result.from_date, to_date: result.to_date,
            ledger: filterCodes('ledger'), supplier: filterCodes('supplier'), group: filterCodes('group'), ff: filterCodes('ff') }, printer)}
          onClose={() => setShowPrintModal(false)}
        />
      )}
    </div>
  );
};

export default ReportsDashboard;
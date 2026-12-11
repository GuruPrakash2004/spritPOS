// Pieces of the "Transfer Data to Google Sheets" box: the progress block and the table-by-table report, in the app's own look (lib/styles).

import { mmss } from './format';

/** What a finished table did, in words. */
function describe(r, checkOnly) {
  if (r.Skipped) return 'not copied';
  if (checkOnly) return 'database only';
  if (r.Mode === 'unchanged') return 'nothing changed';
  if (r.Mode === 'delta') return `+${r.Added} new, ${r.Changed} updated, ${r.Removed} removed`;
  if (r.Mode === 'full') return `full refresh${r.Reason ? ` (${r.Reason})` : ''}`;
  return '-';
}

/** The progress: the animated boxes, the numbers, the bar and the step list. job.Steps is what the server reports. */
export function Progress({ job }) {
  const running = job.Status === 'running';
  let total = 0, done = 0, finished = 0, rows = 0, active = 0;
  job.Steps.forEach(s => {
    const weight = s.Rows + 300;   // weight = rows + a fixed cost per table, so small tables still move the bar
    if (s.State !== 'skip') { total += weight; active++; }
    if (s.State === 'ok' || s.State === 'bad') { done += weight; finished++; rows += s.Rows; }
  });
  const fraction = !running && job.Status === 'done' ? 1 : total ? done / (total * 1.05) : 0;
  const percent = Math.round(Math.min(1, fraction) * 100);
  const eta = !running ? '-' : done ? `~${mmss(((total * 1.05 - done) * job.ElapsedSeconds) / done)}` : 'estimating';
  const tone = running ? 'bg-[#64283A] dark:bg-[#D4A847]' : job.Ok ? 'bg-emerald-600' : 'bg-red-600';
  return (
    <section className="space-y-2 rounded-xl border border-[#E3D9CD] bg-[#F9F5EE] p-3 dark:border-[#2A2A2A] dark:bg-[#1A1A1A]" aria-live="polite">
      <div className="text-xs font-semibold text-[#29231F] dark:text-stone-50">{(job.CheckOnly ? 'Database check: ' : '') + job.Phase}</div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[#70675F] dark:text-stone-400">
        <span>Elapsed <b className="text-[#29231F] dark:text-stone-100">{mmss(job.ElapsedSeconds)}</b></span>
        {running && <span>Time left <b className="text-[#29231F] dark:text-stone-100">{eta}</b></span>}
        <span>Tables <b className="text-[#29231F] dark:text-stone-100">{finished} / {active}</b></span>
        <span>Rows <b className="text-[#29231F] dark:text-stone-100">{rows.toLocaleString()}</b></span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#E3D9CD] dark:bg-[#2A2A2A]" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${percent}%` }} />
      </div>
      {running && (
        <ol className="max-h-40 space-y-0.5 overflow-auto text-[11px]">
          {job.Steps.map(s => (
            <li key={s.Tab} title={s.Note || undefined}
              className={`flex justify-between gap-3 ${s.State === 'ok' ? 'text-emerald-700' : s.State === 'bad' ? 'text-red-700' : s.State === 'skip' ? 'text-stone-400' : 'text-[#70675F] dark:text-stone-400'}`}>
              <span>{`${s.Tab} (${Number(s.Rows).toLocaleString()} rows)`}</span>
              <span>{s.State === 'skip' ? 'skipped' : s.State === 'ok' || s.State === 'bad' ? `${s.Seconds}s` : ''}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** One table's line in the report; open it for what changed and its checks. */
function ReportRow({ r, checkOnly }) {
  const kind = r.Skipped ? 'skip' : r.Ok ? 'ok' : 'bad';
  const warned = kind === 'ok' && r.Warnings.length > 0;
  const note = r.Skipped ? 'skipped' : kind === 'bad' ? 'failed' : r.Warnings.length ? `${r.Warnings.length} ${r.Warnings.length === 1 ? 'warning' : 'warnings'}` : '';
  const passed = r.Checks.filter(c => c.Ok).length;
  const markTone = warned ? 'bg-amber-100 text-amber-800' : kind === 'ok' ? 'bg-emerald-100 text-emerald-800' : kind === 'bad' ? 'bg-red-100 text-red-700' : 'bg-stone-200 text-stone-600';
  const noteTone = kind === 'bad' ? 'text-red-700' : warned ? 'text-amber-700' : 'text-stone-500';
  return (
    <li>
      <details open={kind === 'bad' || undefined}>
        <summary className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs hover:bg-[#FAF6EF] dark:hover:bg-[#1C1C1C]">
          <i className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold not-italic ${markTone}`} role="img" aria-label={kind === 'ok' ? 'OK' : kind === 'bad' ? 'Failed' : 'Skipped'}>
            {kind === 'bad' ? '✗' : kind === 'skip' ? '–' : warned ? '!' : '✓'}
          </i>
          <span className="font-semibold text-[#29231F] dark:text-stone-100">{r.Tab}</span>
          <span className={`text-[11px] ${noteTone}`}>{note}</span>
          <span className="ml-auto text-[11px] text-[#70675F] dark:text-stone-400">{r.Skipped ? '-' : `${Number(r.Rows).toLocaleString()} rows`}</span>
        </summary>
        <ul className="space-y-0.5 px-9 pb-2 text-[11px] text-[#70675F] dark:text-stone-400">
          {!r.Skipped && <li>{`${checkOnly ? 'Checked: ' : 'Change: '}${describe(r, checkOnly)} · ${passed} of ${r.Checks.length} checks passed`}</li>}
          {r.Checks.map(c => <li key={c.Name} className={c.Ok ? '' : 'text-red-700'}>{`${c.Ok ? '✓ ' : '✗ '}${c.Name}${c.Detail ? ` (${c.Detail})` : ''}`}</li>)}
          {r.Warnings.map(w => <li key={w} className="text-amber-700">{`! ${w}`}</li>)}
          {r.Skipped && <li className="text-amber-700">{r.Reason}</li>}
        </ul>
      </details>
    </li>
  );
}

/** The table-by-table report, folded unless something failed. */
export function Report({ job }) {
  if (!job.Results.length) return null;
  const failed = job.Results.filter(r => !r.Skipped && !r.Ok).length;
  const skipped = job.Results.filter(r => r.Skipped).length;
  const good = job.Results.length - failed - skipped;
  const warnings = job.Results.reduce((n, r) => n + r.Warnings.length, 0);
  const parts = [`${good} OK`];
  if (failed) parts.push(`${failed} failed`);
  if (skipped) parts.push(`${skipped} skipped`);
  if (warnings) parts.push(`${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`);
  return (
    <details className="overflow-hidden rounded-xl border border-[#E3D9CD] dark:border-[#2A2A2A]" open={failed > 0 || undefined}>
      <summary className="flex cursor-pointer items-center justify-between bg-[#F3EEE6] px-3 py-2 text-xs font-semibold text-[#70675F] dark:bg-[#1A1A1A] dark:text-stone-300">
        <span>Table details</span><span className={failed ? 'text-red-700' : 'text-emerald-700'}>{parts.join(' · ')}</span>
      </summary>
      <ul className="divide-y divide-[#EEE7DD] dark:divide-[#2A2A2A]">{job.Results.map(r => <ReportRow key={r.Tab} r={r} checkOnly={job.CheckOnly} />)}</ul>
    </details>
  );
}

// "Transfer Data to Google Sheets", built into the app, in the app's own look (lib/styles).
// Talks to /analytics/api/transfer/*. Closing the screen does not stop a running transfer: coming back shows the progress.
import { useCallback, useEffect, useRef, useState } from 'react';
import { analyticsCall } from './analyticsApi';
import { Table2 } from 'lucide-react';
import { pageIconTile, panel, primaryButton, secondaryButton } from '../../lib/styles';
import { Progress, Report } from './transferParts';

const FORCE_CONFIRM_MS = 5000;

/** The transfer screen. onOpenSettings (optional) opens the sheet settings; highlight pulses the Transfer button. */
export default function TransferPanel({ onOpenSettings, onOpenDashboard, highlight = false }) {
  const [info, setInfo] = useState(null);
  const [job, setJob] = useState(null);
  const [msg, setMsg] = useState({ kind: '', text: '' });
  const [armed, setArmed] = useState(false);
  const [pulse, setPulse] = useState(highlight);
  const alive = useRef(true);
  const armTimer = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const state = await analyticsCall('transfer/state');
      if (!alive.current) return;
      setInfo(state);
      setMsg(state.Error_ ? { kind: 'bad', text: state.Error_ } : { kind: '', text: '' });
      setJob(state.Job || null);
    } catch (e) { if (alive.current) setMsg({ kind: 'bad', text: e.message }); }
  }, []);

  useEffect(() => {
    alive.current = true;
    const first = setTimeout(refresh, 0);
    return () => { alive.current = false; clearTimeout(first); clearTimeout(armTimer.current); };
  }, [refresh]);

  const running = job?.Status === 'running';
  useEffect(() => {
    if (!running) return undefined;
    const timer = setTimeout(async () => {
      try {
        const next = await analyticsCall('transfer/progress');
        if (!alive.current) return;
        if (!next) { setMsg({ kind: 'bad', text: 'The application restarted during the run. Run it again; that is safe.' }); refresh(); return; }
        setJob(next);
        if (next.Status !== 'running') refresh();
      } catch (e) { if (alive.current) setMsg({ kind: 'bad', text: `Could not read the progress: ${e.message} Trying again...` }); }
    }, 1000);
    return () => clearTimeout(timer);
  }, [running, job, refresh]);

  /** Start a transfer (force = rebuild every tab; checkOnly = read the database only). */
  const start = async (force, checkOnly) => {
    setPulse(false); setArmed(false); setMsg({ kind: '', text: '' });
    try {
      const r = await analyticsCall('transfer/start', { force, checkOnly });
      if (!r.Ok) setMsg({ kind: 'bad', text: r.Message });
      setJob(await analyticsCall('transfer/progress'));
    } catch (e) { setMsg({ kind: 'bad', text: e.message }); }
  };
  /** The "Force full refresh" link asks for a second click within five seconds. */
  const forceClicked = () => {
    if (armed) { clearTimeout(armTimer.current); start(true, false); return; }
    setArmed(true);
    armTimer.current = setTimeout(() => setArmed(false), FORCE_CONFIRM_MS);
  };

  const setup = info && !info.Error_ ? info.Setup : null;
  const ready = !!setup && setup.Problems.length === 0;
  const blocked = !info || !!info.Error_;
  const finishedOk = !!job && !running && !job.CheckOnly && job.Ok;
  const link = 'text-xs font-semibold text-[#64283A] underline hover:opacity-80 disabled:no-underline disabled:opacity-40 dark:text-[#D4A847]';
  const tone = { ok: 'border-emerald-300 bg-emerald-50 text-emerald-800', bad: 'border-red-300 bg-red-50 text-red-700', '': 'border-[#E3D9CD] bg-[#F3EEE6] text-[#70675F]' };
  return (
    <section className={`${panel} space-y-3 p-4`} aria-label="Transfer Data to Google Sheets">
      <div className="flex items-center gap-3">
        <span className={`${pageIconTile} !h-9 !w-9`}><Table2 size={16} /></span>
        <div>
          <h2 className="text-sm font-semibold text-[#29231F] dark:text-stone-50">Transfer Data to Google Sheets</h2>
          <p className="text-[11px] text-[#70675F] dark:text-stone-400">{info ? (info.Error_ ? 'Not available' : `${info.Database} (${info.Instance}) → Google Sheet`) : 'Loading...'}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${primaryButton}${pulse ? ' animate-pulse ring-2 ring-[#B08A45]' : ''}`} disabled={running || !ready} title={ready ? '' : 'The connection settings are not finished.'}
          onClick={() => start(false, false)}>Transfer to Google Sheets</button>
        <button type="button" className={secondaryButton} disabled={running || blocked} title="Reads and checks the database only. Nothing is sent to Google."
          onClick={() => start(false, true)}>Check data</button>
        <button type="button" className={`${link} ml-auto`} disabled={running || !ready} onClick={forceClicked}>{armed ? 'Click again to rebuild every tab' : 'Force full refresh'}</button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#70675F] dark:text-stone-400">
        <span>{info && !info.Error_ ? `Last transfer: ${info.LastRun || 'never'}` : ''}</span>
        {setup?.CanManage && onOpenSettings && <button type="button" className={link} onClick={onOpenSettings}>Open Settings</button>}
      </div>
      {msg.text && <div className={`rounded-xl border px-3 py-2 text-xs font-semibold ${tone[msg.kind] || tone['']}`} role="status">{msg.text}</div>}
      {setup && setup.Problems.length > 0 && (
        <ul className="list-disc space-y-0.5 rounded-xl border border-amber-300 bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-900">
          {setup.Problems.map(p => <li key={p}>{p}</li>)}
          {!setup.CanManage && <li>Ask the Admin to finish the settings.</li>}
        </ul>
      )}
      {job && <Progress job={job} />}
      {job && !running && <div className={`rounded-xl border px-3 py-2 text-xs font-semibold ${job.Ok ? tone.ok : tone.bad}`}>{job.Message}</div>}
      {finishedOk && (
        <div className="flex flex-wrap gap-2">
          {onOpenDashboard && <button type="button" className={primaryButton} onClick={onOpenDashboard}>Open Analytical Dashboard</button>}
          {info?.SheetUrl && <a className={secondaryButton} href={info.SheetUrl} target="_blank" rel="noopener noreferrer">See Google Sheet</a>}
        </div>
      )}
      {job && <Report job={job} />}
    </section>
  );
}

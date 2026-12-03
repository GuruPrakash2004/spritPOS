// The analytics module (served at /analytics, see backend/app/routers/analytics.py) shown INSIDE the app's own layout, in a frame.
//  - AnalyticalDashboard: the sidebar screen under Dashboard. The frame grows to the dashboard's full height (the module reports it with an
//    md-height message), so the app's own page scroll is the only scroll bar.
//  - GoogleSheetsPanel: "Transfer Data to Google Sheets", a tab of Global Settings (Administrator only; the server refuses anyone else).
// The server signs a one-time link for the signed-in user (?embed=1 hides the module's own top bar). A loading animation covers the frame until
// the dashboard has drawn (or the page has loaded), and the link is asked for at once, so nothing waits for a click.

import { useEffect, useState } from 'react';
import { errorText, getAnalyticsLink, getAnalyticsStatus } from '../../lib/api';
import { cn } from '../../lib/utils';
import { pageSub, pageTitle } from '../../lib/styles';

const DRAWN = 700;   // the dashboard reports at least this height once its cards and charts are on screen

/** Renders the loader component. */
function Loader({ label }) {
  return (
    <div role="status" aria-live="polite" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 rounded-2xl bg-[#FFFCF7]/95 dark:bg-[#141414]/95">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#E3D9CD] border-t-[#64283A] dark:border-[#2A2A2A] dark:border-t-[#D4A847]" aria-hidden="true" />
      <p className="text-sm font-semibold text-[#64283A] dark:text-[#D4A847]">{label}</p>
      <div className="grid w-64 grid-cols-3 gap-2" aria-hidden="true">
        {[0, 1, 2].map(i => <div key={i} className="h-10 animate-pulse rounded-lg bg-[#E3D9CD] dark:bg-[#2A2A2A]" style={{ animationDelay: `${i * 150}ms` }} />)}
      </div>
    </div>
  );
}

/** Renders the frame component. */
function Frame({ page, fixedHeight, label }) {
  const [src, setSrc] = useState('');
  const [problem, setProblem] = useState('');
  const [height, setHeight] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    getAnalyticsLink(page, true).then(r => { if (alive) setSrc(r.url); }).catch(e => { if (alive) setProblem(errorText(e)); });
    return () => { alive = false; };
  }, [page]);

  useEffect(() => {
    /** On message. */
    const onMessage = (e) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'md-height' || !Number.isFinite(e.data.height)) return;
      setHeight(e.data.height);
      if (e.data.height >= DRAWN) setReady(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (problem) return <div role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{problem}</div>;
  const style = fixedHeight ? { height: fixedHeight, minHeight: 480 } : { height: height >= DRAWN ? height : 'calc(100vh - 12rem)', minHeight: 480 };
  return (
    <div className="relative mt-4">
      {!ready && <Loader label={label} />}
      <iframe title="Analytics" src={src || undefined} scrolling={fixedHeight ? 'auto' : 'no'} style={style}
        onLoad={() => { if (fixedHeight) setReady(true); }}
        className={cn('w-full rounded-2xl border border-[#E3D9CD] bg-[#FFFCF7] dark:border-[#2A2A2A] dark:bg-[#141414]', !ready && 'opacity-0')} />
    </div>
  );
}

/** Renders the analytical dashboard component. */
export function AnalyticalDashboard() {
  return (
    <div className="p-4 sm:p-6">
      <h1 className={pageTitle}>Analytical Dashboard</h1>
      <p className={pageSub}>Sales, purchases and stock, from a Google Sheet copy of this shop's data.</p>
      <Frame page="dashboard" label="Loading your dashboard…" />
    </div>
  );
}

/** Renders the google sheets panel component. */
export function GoogleSheetsPanel() {
  const [status, setStatus] = useState(undefined);
  useEffect(() => { getAnalyticsStatus().then(setStatus); }, []);
  const last = status?.lastRun;
  const chip = 'rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide';
  return (
    <section aria-label="Transfer Data to Google Sheets">
      <p className={pageSub}>Copies sales, purchases, stock and masters to the shop's Google Sheet, which the Analytical Dashboard reads. Administrator only.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {status === undefined ? null : status
          ? <span className={cn(chip, 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300')}>Running</span>
          : <span className={cn(chip, 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300')}>Module not running</span>}
        {last?.status && <span className={cn(chip, 'bg-[#F3EEE6] text-[#70675F] dark:bg-[#2A2A2A] dark:text-stone-300')}>Last transfer: {last.status} {last.finished_on}</span>}
      </div>
      <Frame page="transfer" fixedHeight="calc(100vh - 17rem)" label="Opening the transfer page…" />
    </section>
  );
}

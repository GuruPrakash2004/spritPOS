// The Analytical Dashboard screen, built into the app (no frame): sales, purchases and stock drawn from the shop's Google Sheet copy.
// The skeleton below has the ids the drawing code (./dashboard/*.js, ported from the module's dashboard.js) fills in; React draws it once
// and never touches what the drawing code puts inside. The look is the module's own (MdScope + src/styles/analytics).
import { useEffect, useRef, useState } from 'react';
import { openSheetSetup } from '../../lib/nav';
import { pageSub, pageTitle } from '../../lib/styles';
import MdScope from './MdScope';
import { analyticsMe } from './analyticsApi';
import TransferPanel from './TransferPanel';
import { startDashboard } from './dashboard/frame';
import '../../styles/analytics/dashboard.themed.css';
import '../../styles/analytics/dashboard-page.css';

/** The empty page the drawing code fills: views, filters, crumbs, heading, messages, body and the hover tip. */
function Skeleton() {
  return (
    <div className="an-wrap md-page" id="anRoot">
      <div className="an-views" id="anViews" role="tablist" />
      <div className="an-filters" id="anFilters" hidden>
        <div className="md-filterlist" id="anFilterList" />
        <button type="button" className="an-btn" id="anRefresh" hidden title="Read the Google Sheet again now">Refresh</button>
      </div>
      <nav className="an-crumbs" id="anCrumbs" aria-label="Where you are" />
      <div className="an-head">
        <div className="an-headtext">
          <div className="an-title" id="anTitle">Loading...</div>
          <div className="an-sub" id="anSub" />
        </div>
        <div className="an-asof" id="anAsOf" />
      </div>
      <div id="anApprovals" hidden />
      <div id="anMessages" aria-live="polite" />
      <div id="anBody" />
      <div className="an-tip" id="anTip" role="tooltip" hidden />
    </div>
  );
}

/** The sidebar screen under Dashboard. */
export function AnalyticalDashboard() {
  const [canManage, setCanManage] = useState(null);   // null until the module says whether this user may open the setup screens
  useEffect(() => {
    let alive = true;
    analyticsMe().then(me => { if (alive) setCanManage(!!(me?.IsAdmin || me?.CanTransfer)); }).catch(() => { if (alive) setCanManage(false); });
    return () => { alive = false; };
  }, []);
  const [pulse, setPulse] = useState(false);   // the guide's "Transfer" button points at the transfer box on this page
  const transferBox = useRef(null);
  useEffect(() => {
    if (canManage === null) return undefined;
    /** The guide's buttons: Transfer stays on this page, the sheet link opens Global Settings → Google Sheets. */
    const openSetup = (part) => {
      if (part !== 'transfer') { openSheetSetup(part); return; }
      setPulse(true);
      transferBox.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    };
    return startDashboard({ canManage, openSetup });
  }, [canManage]);
  return (
    <div className="p-4 sm:p-6">
      <h1 className={pageTitle}>Analytical Dashboard</h1>
      <p className={pageSub}>Sales, purchases and stock, from a Google Sheet copy of this shop's data.</p>
      {canManage && (
        <div ref={transferBox} className="mt-4">
          <TransferPanel highlight={pulse} onOpenSettings={() => openSheetSetup('settings')} />
        </div>
      )}
      <MdScope className="mt-4 rounded-2xl"><Skeleton /></MdScope>
    </div>
  );
}

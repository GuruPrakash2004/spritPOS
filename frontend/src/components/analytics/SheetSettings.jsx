// The Analytical Dashboard's settings (Global Settings → Google Sheets), in the app's own look (lib/styles): the Connection tab
// (which Google Sheet, encryption, cache, colour, daily transfer) and the Access log tab. Administrator only; the server checks too.
import { useCallback, useEffect, useRef, useState } from 'react';
import { analyticsCall } from './analyticsApi';
import { parseSheet, sheetUrl } from './sheetLink';
import { field, label, panel, primaryButton, secondaryButton, tableBody, tableHead, tableRow } from '../../lib/styles';

const TABS = [['connection', 'Connection'], ['log', 'Access log']];
const note = 'text-[11px] text-stone-500 dark:text-stone-400';
const msgTone = { ok: 'border-emerald-300 bg-emerald-50 text-emerald-800', bad: 'border-red-300 bg-red-50 text-red-700', '': 'border-[#E3D9CD] bg-[#F3EEE6] text-[#70675F]' };

/** Text that copies itself to the clipboard when clicked, with a short "Copied" note. */
function Copyable({ text }) {
  const [state, setNote] = useState({ text: '', bad: false });
  const copy = async () => {
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch { /* fall back below */ }
    if (!ok) {   // older browsers and plain http pages
      const area = document.createElement('textarea');
      area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
      document.body.appendChild(area); area.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      area.remove();
    }
    setNote({ text: ok ? 'Copied' : "Couldn't copy. Select the text and press Ctrl+C.", bad: !ok });
    setTimeout(() => setNote({ text: '', bad: false }), 2000);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="rounded-lg border border-[#DCD1C5] bg-[#F3EEE6] px-2.5 py-1.5 font-mono text-xs text-[#29231F] hover:border-[#B08A45] dark:border-[#2A2A2A] dark:bg-[#1A1A1A] dark:text-stone-100" title="Click to copy" onClick={copy}>{text}</button>
      <span className={`text-[11px] font-semibold ${state.bad ? 'text-red-700' : 'text-emerald-700'}`} aria-live="polite">{state.text}</span>
    </div>
  );
}

/** What the box holds, in words: the sheet's ID with a link, a mistake, or what saving an empty box does. */
function SheetInfo({ read, saved }) {
  if (read.error) return <div className="mt-1.5 text-xs font-semibold text-red-700" aria-live="polite">{read.error}</div>;
  if (!read.id) return <div className={`mt-1.5 ${note}`} aria-live="polite">{saved ? 'Saving an empty box disconnects the sheet.' : ''}</div>;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#70675F] dark:text-stone-400" aria-live="polite">
      <span>Sheet ID:</span><code className="rounded bg-[#F3EEE6] px-1.5 py-0.5 font-mono text-[11px] dark:bg-[#1A1A1A]">{read.id}</code>
      <a className="font-semibold text-[#64283A] underline dark:text-[#D4A847]" href={sheetUrl(read.id)} target="_blank" rel="noopener noreferrer">Open sheet</a>
      {read.id !== saved && (
        <div className="basis-full rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-amber-900">New sheet, not saved yet. Share it with the account below as Editor and keep General access "Restricted". Press Test connection, then Save. After saving, run Transfer Data to Google Sheets to fill it.</div>
      )}
    </div>
  );
}

/** The Connection tab. `data` is what the server sent; `say` shows a message; `reload` reads the settings again. */
function Connection({ data, say, reload, highlight }) {
  const s = data.Sheet;
  const [sheet, setSheet] = useState(s.SpreadsheetId ? sheetUrl(s.SpreadsheetId) : '');
  const [encrypt, setEncrypt] = useState(!!s.Encrypt);
  const [cache, setCache] = useState(data.CacheMinutes);
  const [colour, setColour] = useState(data.HeaderColor);
  const [daily, setDaily] = useState(data.DailyAt || '');
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(highlight);
  const box = useRef(null);
  useEffect(() => { if (highlight && box.current) { box.current.focus(); box.current.scrollIntoView({ block: 'center' }); } }, [highlight]);
  const read = parseSheet(sheet);
  const m = data.Model || {};

  /** Run a change, show the answer and read the settings again when it worked. */
  const change = async (route, args) => {
    setBusy(true); say('', 'Working...');
    try {
      const r = await analyticsCall(route, args);
      if (r.Ok) await reload();
      say(r.Ok ? 'ok' : 'bad', r.Message);
    } catch (e) { say('bad', e.message); }
    setBusy(false);
  };
  /** Test what is in the box, leaving the screen as it is, so an unsaved link is not lost. */
  const test = async () => {
    if (read.error) { say('bad', read.error); return; }
    setBusy(true); say('', 'Working...');
    try { const r = await analyticsCall('settings/test', { sheet }); say(r.Ok ? 'ok' : 'bad', r.Message); } catch (e) { say('bad', e.message); }
    setBusy(false);
  };
  const save = () => change('settings/save', { sheet, encrypt, cacheMinutes: parseInt(cache, 10) || 0, headerColor: colour, dailyAt: daily });
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-[#29231F] dark:text-stone-50">{`Google Sheet of ${data.Database}`}</h3>
      <p className={note}>Used by Transfer Data to Google Sheets. Use a separate sheet for each application or company, and keep its sharing "Restricted".</p>
      <div>
        <label className={label} htmlFor="rsSheet">Google Sheet link or ID</label>
        <input id="rsSheet" ref={box} type="text" className={`${field} max-w-2xl${pulse ? ' ring-2 ring-[#B08A45] animate-pulse' : ''}`} autoComplete="off" spellCheck={false}
          placeholder="Paste the sheet's link, or its ID" value={sheet} aria-invalid={!!read.error}
          onChange={e => { setSheet(e.target.value); setPulse(false); }} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
        <SheetInfo read={read} saved={s.SpreadsheetId} />
      </div>
      <label className="flex items-center gap-2 text-xs text-[#29231F] dark:text-stone-100"><input type="checkbox" checked={encrypt} onChange={e => setEncrypt(e.target.checked)} /><span>Encrypt the sensitive columns in the sheet (recommended)</span></label>
      {!encrypt && <div className="max-w-2xl rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">Off: bank and identity numbers are readable by anyone who can open the sheet.</div>}
      <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
        <div>
          <label className={label} htmlFor="rsCache">Minutes to keep data</label>
          <input id="rsCache" type="number" min="1" max="1440" className={field} value={cache} onChange={e => setCache(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="rsColour">Header row colour</label>
          <input id="rsColour" type="color" className={`${field} h-[34px] p-1`} value={colour} onChange={e => setColour(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="rsDaily">Daily transfer at</label>
          <input id="rsDaily" type="time" className={field} value={daily} onChange={e => setDaily(e.target.value)} />
        </div>
      </div>
      <p className={note}>Minutes to keep data: how long the dashboard keeps data before reading the sheet again. Daily transfer: leave empty to switch it off.</p>
      <p className={note}>{m.trained_at
        ? `Forecast and recommendations were last learned on ${m.trained_at.replace('T', ' ')} from ${m.rows} rows (${m.first_month} to ${m.last_month}).${m.backtest ? ` Back-test: about ${m.backtest.mape}% off on the last ${m.backtest.months} months.` : ''}`
        : 'Forecast and recommendations are learned when the dashboard is opened after a transfer. Press Refresh on the dashboard to learn again.'}</p>
      {s.ServiceAccountEmail && (<div><div className={label}>Share the sheet with this account as Editor</div><Copyable text={s.ServiceAccountEmail} /></div>)}
      {s.Problems.length > 0 && <ul className="list-disc pl-5 text-xs text-red-700">{s.Problems.map(p => <li key={p}>{p}</li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButton} disabled={busy} onClick={save}>Save</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={test}>Test connection</button>
        {s.CanCreateKey && <button type="button" className={secondaryButton} disabled={busy} onClick={() => change('settings/create-key', {})}>Create encryption key</button>}
      </div>
      <p className={note}>Test connection checks the sheet in the box, even before it is saved. Where the key files are kept is set in config/settings.toml on the server.</p>
    </div>
  );
}

/** The Access log tab: the latest 200 entries, searchable. */
function AccessLog() {
  const [items, setItems] = useState(null);
  const [problem, setProblem] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { analyticsCall('audit').then(r => setItems(r.Items)).catch(e => setProblem(e.message)); }, []);
  const needle = q.trim().toLowerCase();
  const shown = (items || []).filter(x => !needle || `${x.At} ${x.User} (${x.UserId}) ${x.Action} ${x.Detail}`.toLowerCase().includes(needle));
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-[#29231F] dark:text-stone-50">Latest 200 entries</h3>
      <p className={note}>Settings changes, transfers, PIN activity, confidential details shown, access requests and decisions.</p>
      <input type="search" className={`${field} max-w-md`} placeholder="Search these entries (name, action, details)" aria-label="Search the access log" value={q} onChange={e => setQ(e.target.value)} />
      {problem ? <div className="text-xs text-red-700">{problem}</div> : items === null ? <div className="text-xs text-stone-500">Loading...</div> : items.length === 0 ? <p className={note}>Nothing logged yet.</p> : (
        <div className="max-h-[420px] overflow-auto rounded-xl border border-[#E3D9CD] dark:border-[#2A2A2A]">
          <table className="w-full text-xs">
            <thead><tr>{['When', 'Who (user ID)', 'What', 'Details'].map(h => <th className={`${tableHead} px-3 py-2`} key={h}>{h}</th>)}</tr></thead>
            <tbody className={tableBody}>{shown.map((x, i) => <tr key={i} className={tableRow}><td className="whitespace-nowrap px-3 py-1.5">{x.At}</td><td className="px-3 py-1.5">{`${x.User} (${x.UserId})`}</td><td className="px-3 py-1.5">{x.Action}</td><td className="px-3 py-1.5">{x.Detail}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** The settings screen. highlight="sheet" focuses and pulses the sheet-link box. */
export default function SheetSettings({ highlight = '' }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('connection');
  const [msg, setMsg] = useState({ kind: '', text: '' });
  const say = useCallback((kind, text) => setMsg({ kind, text }), []);
  const load = useCallback(async () => {
    const result = await analyticsCall('settings/get');
    if (result.Error_) { setData(null); say('bad', result.Error_); return; }
    setData(result);
  }, [say]);
  useEffect(() => { const first = setTimeout(() => load().catch(e => say('bad', e.message)), 0); return () => clearTimeout(first); }, [load, say]);
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#70675F] dark:text-stone-400">Where the data goes and who did what. Application: <b>{data?.Database || '...'}</b></p>
      <div role="tablist" className="flex gap-1 border-b border-[#E3D9CD] dark:border-[#2A2A2A]">
        {TABS.map(([key, title]) => (
          <button key={key} type="button" role="tab" aria-selected={key === tab} onClick={() => { setTab(key); say('', ''); }}
            className={`-mb-px border-b-2 px-4 py-2 text-xs font-semibold ${key === tab ? 'border-[#64283A] text-[#64283A] dark:border-[#D4A847] dark:text-[#D4A847]' : 'border-transparent text-stone-500'}`}>{title}</button>
        ))}
      </div>
      {msg.text && <div className={`rounded-xl border px-3 py-2 text-xs font-semibold ${msgTone[msg.kind] || msgTone['']}`} role="status">{msg.text}</div>}
      <section className={`${panel} p-4`} role="tabpanel">
        {tab === 'log' ? <AccessLog /> : data ? <Connection data={data} say={say} reload={load} highlight={highlight === 'sheet'} /> : !msg.text && <span className="text-xs text-stone-500">Loading...</span>}
      </section>
    </div>
  );
}

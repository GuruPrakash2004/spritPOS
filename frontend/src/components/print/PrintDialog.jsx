// Print window for a saved document, driven by the Doc Designer's print options (lib/printing.js).
//
// - Lists the document's print options (UtlOption) with the user's own last pick, else the designer's default, selected;
//   with no option designed it lists the FMTSINV*.rpt files, as the desktop's invoice screen does (the pick is remembered).
// - Click a format and it is shown on the right: Crystal Reports lays the report out through the server and the PDF is
//   shown as it prints (the report's own page size). Nothing is redrawn here, so what prints is the .rpt itself.
// - Print prints what is shown (the browser's print dialog); Print directly sends the report to the chosen printer
//   (the option's own printer unless another is picked) without showing it; Email sends it as a PDF.
// Keyboard: the Print button has focus when it opens (Enter prints); ↑/↓ choose the format; Ctrl/⌘+Enter prints
// directly; Esc closes (useDialogKeys).
import { useEffect, useRef, useState } from 'react';
import { Download, Mail, Printer, Send } from 'lucide-react';
import Modal from '../common/Modal';
import { toast, toastStore } from '../common/toastStore';
import { downloadPrintAgent, errorText, getPrintBridge, renderPrint } from '../../lib/api';
import { field, label as labelClass, primaryButton, secondaryButton } from '../../lib/styles';
import {
  emailPrint, fetchPrintOptions, setPrintPreference, saveFormat, savedFormat,

} from '../../lib/printing';
import { printFrame, sheetStyle, usePdfPreview } from './usePdfPreview';
import { detectAgent, PC_PREFIX, printDocumentOnThisPc, rememberPrinter, savedPrinter } from '../../lib/localPrint';



// A printer is either one of THIS PC (value "pc:Name", through the Print Agent, lib/localPrint.js) or one of the server (its plain name).

/** Renders the print dialog component. */
export default function PrintDialog({ kind, docNo, title, onClose, initialFormat = '' }

) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [to, setTo] = useState('');
  const [printers, setPrinters] = useState([]);
  const [picked, setPicked] = useState(null);
  const [agent, setAgent] = useState(null);   // the Print Agent on this PC: {host, default, printers} or null
  const frame = useRef(null);
  const mainRef = useRef(null);

  useEffect(() => {
    fetchPrintOptions(kind).then(o => {
      setInfo(o);
      const usable = o.options.filter(x => x.available);
      // A format picked before (Re-Print Bill's Print Format) opens selected when this document has it.
      const wanted = initialFormat && (o.designed ? usable.some(x => x.name === initialFormat) : o.files.includes(initialFormat)) ? initialFormat : '';
      const pick = wanted || (o.designed
        ? (usable.find(x => x.name === o.preferred)?.name ?? usable.find(x => x.name === o.default)?.name ?? usable[0]?.name ?? o.default ?? o.options[0]?.name ?? '')
        : (o.files.find(f => f === savedFormat(kind)) ?? o.files[0] ?? ''));
      setChosen(pick);
    }).catch(e => setError(errorText(e)));
    getPrintBridge().then(b => setPrinters(b.printers ?? [])).catch(() => { /* the preview says why */ });
    void detectAgent(true).then(setAgent);
  }, [kind]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Until the Print Agent is found, look again every few seconds: right after its one-time setup the list of this PC's printers appears by itself.
  useEffect(() => {
    if (agent) return undefined;
    const t = setInterval(() => { void detectAgent(true).then(a => { if (a) setAgent(a); }); }, 4000);
    return () => clearInterval(t);
  }, [agent]);

  const choices = !info ? [] : info.designed
    ? info.options.map(o => ({ key: o.name, label: o.name, option: o }))
    : info.files.map(f => ({ key: f, label: f.replace(/\.rpt$/i, ''), rpt: f }));
  const current = choices.find(c => c.key === chosen);
  /** Target. */
  const target = (c) => (c?.option ? { option: c.option.name } : { rpt: c?.rpt });

  // The printer for Print directly: the one picked for this format; else, with the Print Agent on this PC, the printer picked last
  // here or this PC's default; else the option's own (Doc Designer), else the one picked last on this PC.
  const pcPrinters = agent?.printers ?? [];
  const lastPicked = savedPrinter();
  const pcDefault = lastPicked.startsWith(PC_PREFIX) && pcPrinters.includes(lastPicked.slice(PC_PREFIX.length))
    ? lastPicked : agent?.default ? `${PC_PREFIX}${agent.default}` : '';
  const printer = picked && picked.key === current?.key ? picked.value : (pcDefault || current?.option?.printer || lastPicked);
  /** Set printer. */
  const setPrinter = (value) => setPicked({ key: current?.key ?? '', value });

  const ready = !!current && !!info?.bridge_configured && current.option?.available !== false;
  const { url, loading, error: previewError, size } = usePdfPreview(
    ready ? `${docNo}|${chosen}` : '',
    () => renderPrint({ kind, doc_no: docNo, action: 'preview', ...target(current) }),
  );

  /** Remember. */
  const remember = () => {
    if (!info?.designed) saveFormat(kind, current.key);
    else if (current?.option && current.option.name !== info.preferred) setPrintPreference(kind, current.option.name).catch(() => { /* a remembered pick is a convenience */ });
  };

  /** Print shown. */
  const printShown = () => {
    if (!current || !url) return;
    remember();
    printFrame(frame, url);
  };

  // The agent as a ZIP already set to this page's address: unzip it on this PC and run install.cmd once.
  /** Get agent. */
  const getAgent = async () => {
    try {
      const url = URL.createObjectURL(await downloadPrintAgent(window.location.origin));
      const a = document.createElement('a');
      a.href = url; a.download = 'vLQMS-Print-Agent-Setup.cmd';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.ok('Open the downloaded Setup file once. This window finds the agent by itself.');
    } catch (e) { toast.error(errorText(e)); }
  };

  /** Print direct. */
  const printDirect = async () => {
    if (!current || !printer || busy) return;
    const onPc = printer.startsWith(PC_PREFIX);
    const shown = onPc ? `${printer.slice(PC_PREFIX.length)} (this PC)` : printer;
    if (!(await toastStore.defer('ok', `${docNo} will be sent to ${shown} when this closes.`, 'Print cancelled. Nothing was sent.'))) return;
    remember();
    setBusy(true);
    try {
      let r;
      if (onPc) r = await printDocumentOnThisPc({ kind, doc_no: docNo, ...target(current) }, printer.slice(PC_PREFIX.length));
      else r = await (await renderPrint({ kind, doc_no: docNo, action: 'direct', printer, ...target(current) })).json();
      rememberPrinter(printer);
      toast.ok(`${docNo} sent to ${onPc ? shown : (r.printer || printer)} (${r.copies} ${r.copies === 1 ? 'copy' : 'copies'}).`);
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /** Send email. */
  const sendEmail = async () => {
    if (!current) return;
    const addresses = to.split(/[;,\s]+/).filter(Boolean);
    if (!(await toastStore.defer('ok', `${docNo} will be e-mailed as a PDF when this closes.`, 'Email cancelled. Nothing was sent.'))) return;
    setBusy(true);
    try {
      const r = await emailPrint({ kind, doc_no: docNo, ...target(current) }, addresses);
      toast.ok(`Email sent to ${r.to.join(', ')}.`);
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /** On key down. */
  const onKeyDown = (e) => {
    if (emailing || !choices.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const usable = choices.filter(c => c.option?.available !== false);
      const i = usable.findIndex(c => c.key === chosen);
      if (usable.length) setChosen(usable[(i + (e.key === 'ArrowDown' ? 1 : usable.length - 1)) % usable.length].key);
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void printDirect();
    }
  };

  return (
    <Modal
      title={title ?? `Print ${info?.doc_name || ''} ${docNo}`.trim()}
      onClose={onClose}
      wide
      footer={emailing ? <>
        <button onClick={() => setEmailing(false)} className={secondaryButton}>Back</button>
        <button onClick={sendEmail} disabled={busy || !to.trim()} className={primaryButton}><Mail size={14} />Send email</button>
      </> : <>
        <button onClick={onClose} className={secondaryButton}>Close</button>
        <button onClick={() => setEmailing(true)} disabled={!current || busy} className={secondaryButton}><Mail size={14} />Email</button>
        <button onClick={printDirect} disabled={!current || !printer || busy} className={secondaryButton}
          title={printer ? `Prints on ${printer} without showing it (Ctrl+Enter)` : 'Choose a printer first'}><Send size={14} />Print directly</button>
        <button ref={mainRef} onClick={printShown} disabled={!url || loading || busy} className={primaryButton} data-autofocus
          title="Opens this computer's print window: choose any printer connected to this PC"><Printer size={14} />Print</button>
      </>}
    >
      <div onKeyDown={onKeyDown}>
        {error && <p role="alert" className="mb-2 text-red-600 dark:text-red-400">{error}</p>}
        {!info && !error && <p className="text-stone-500">Loading print formats…</p>}
        {info && !choices.length && (
          <p className="text-stone-600 dark:text-stone-300">
            No print format is set up for this document. Add one in the Doc Designer (Print options), or put its .rpt file in the Rpts folder.
          </p>
        )}
        {info && !info.bridge_configured && (
          <p role="alert" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-50 p-2 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            The Crystal Reports bridge is not set up on this server, so reports cannot be laid out yet (see backend/tools/rptbridge/README.md).
          </p>
        )}
        {emailing ? (
          <div>
            <label htmlFor="pd-to" className={labelClass}>Send {docNo} to</label>
            <input id="pd-to" value={to} onChange={e => setTo(e.target.value)} placeholder="name@example.com" autoFocus className={field}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void sendEmail(); } }} />
            <p className="mt-1.5 text-[11px] text-stone-500">Addresses fixed in the Doc Designer for this option are added. The report goes as a PDF.</p>
          </div>
        ) : choices.length > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="sm:w-56 sm:shrink-0">
              <fieldset>
                <legend className={labelClass}>{info?.designed ? 'Print format' : 'Print format (.rpt file)'}</legend>
                <div role="radiogroup" className="space-y-1">
                  {choices.map(c => (
                    <label key={c.key} className={`flex cursor-pointer flex-col gap-0.5 rounded-lg border px-3 py-2 ${c.key === chosen
                      ? 'border-[#64283A] bg-[#64283A]/5 dark:border-[#D4A847] dark:bg-[#D4A847]/10' : 'border-[#E3D9CD] dark:border-[#2A2A2A]'}`}>
                      <span className="flex min-w-0 items-center gap-2">
                        <input type="radio" name="print-format" checked={c.key === chosen} disabled={c.option?.available === false} onChange={() => setChosen(c.key)} />
                        <span className="truncate font-medium">{c.label}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-1 pl-5">
                        {c.option?.preferred && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">Your default</span>}
                        {c.option?.available === false && <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800 dark:bg-red-900/40 dark:text-red-300">Not found</span>}
                        {c.option?.default && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">Default</span>}
                        {c.option && <span className="text-[11px] text-stone-500">{c.option.rpt}{c.option.copies > 1 ? ` × ${c.option.copies}` : ''}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="mt-4 block">
                <span className={labelClass}>Printer (for Print directly)</span>
                <select value={printer} onChange={e => setPrinter(e.target.value)} className={field}>
                  <option value="">Choose a printer…</option>
                  {printer && !printer.startsWith(PC_PREFIX) && !printers.includes(printer) && <option value={printer}>{printer}</option>}
                  {pcPrinters.length > 0 && (
                    <optgroup label={`This PC${agent?.host ? ` (${agent.host})` : ''}`}>
                      {pcPrinters.map(p => <option key={`pc:${p}`} value={`${PC_PREFIX}${p}`}>{p}{p === agent?.default ? ' (default)' : ''}</option>)}
                    </optgroup>
                  )}
                  {printers.length > 0 && (
                    <optgroup label="Server">
                      {printers.map(p => <option key={p} value={p}>{p}</option>)}
                    </optgroup>
                  )}
                </select>
                <span className="mt-1 block text-[11px] leading-snug text-stone-500">
                  {agent
                    ? <>Printers connected to this PC are listed under <b>This PC</b> and print without asking; its default printer is chosen first.</>
                    : <>To print straight to the printers of this PC, install the Print Agent on it once. Without it, <b>Print</b> opens your browser's print window, which lists this PC's printers.</>}
                </span>
                {!agent && (
                  <button type="button" onClick={getAgent} className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-accent-ink underline">
                    <Download size={12} />Download Print Agent for this PC
                  </button>
                )}
              </label>
            </div>
            <div className="relative flex min-h-[60vh] flex-1 items-start justify-center overflow-auto rounded-lg border border-[#E3D9CD] bg-stone-200 p-4 dark:border-[#2A2A2A] dark:bg-[#0c0c0c]">
              {loading && <p className="absolute inset-0 flex items-center justify-center text-stone-500">Laying out the report…</p>}
              {previewError && <p role="alert" className="p-3 text-red-600 dark:text-red-400">{previewError}</p>}
              {url && !loading && <iframe ref={frame} title="Print preview" src={`${url}#toolbar=0&navpanes=0&view=FitH`} style={sheetStyle(size)} className="bg-white shadow-lg ring-1 ring-black/10" />}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

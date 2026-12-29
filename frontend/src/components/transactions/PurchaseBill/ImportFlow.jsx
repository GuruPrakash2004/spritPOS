// "Import PDF Bills (AI)" popup of the Purchase Bill (Advance AI PDF Loader), all on one page: a header with the AI balance in rupees, the three
// steps (Choose PDFs → Read with AI → Review and Add to Bill) as a progress guide, a toolbar (Choose PDFs, Read with AI), an actions row and a
// large area that shows the Table (the checked reading), the List of bills read, or the Saved bills kept by the server.
// Nothing is read until "Read with AI" is pressed. Nothing is saved: "Add to Purchase Bill" fills the bill screen through the screen's own
// applyImport (onApply) and the bill's own Save does the saving.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Eraser, FileText, FolderOpen, Plus, Sparkles, Trash2 } from 'lucide-react';
import Modal from '../../common/Modal';
import { errorText, getPurchaseImportBalance, getPurchaseImportResult, getPurchaseImportResults } from '../../../lib/api';
import { cn } from '../../../lib/utils';
import { secondaryButton } from '../../../lib/styles';
import ImportBalance from './ImportBalance';
import ImportFileList from './ImportFileList';
import ImportProgress from './ImportProgress';
import ImportReview from './ImportReview';
import { BillList, SavedBills } from './ImportViews';
import { balanceProblem, docCheck, exportRows } from './importLines';
import { useImportFiles } from './useImportFiles';
import { useImportRun } from './useImportRun';

const STEPS = ['Choose PDFs', 'Read with AI', 'Review and Add to Bill'];
const HINTS = ['Step 1: click "Choose PDFs" and select your purchase bill PDFs.', 'Step 2: click "Read with AI". The AI reads each bill; nothing is saved.', 'Step 3: check each bill below, then press "Add to Purchase Bill".'];
const tool = `${secondaryButton} disabled:cursor-not-allowed disabled:opacity-50`;

/** Export one reading to an Excel file (the library loads only when asked). */
async function exportExcel(parsed, name) {
  const XLSX = await import('@e965/xlsx');
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(exportRows(parsed)), 'Bill');
  XLSX.writeFile(book, `${name.replace(/\.pdf$/i, '') || 'purchase-bill'}.xlsx`);
}

/** Renders the popup. onApply({header, lines}) fills the bill; onFileRead({file_name, data}) keeps the PDF to attach on Save. */
export default function ImportFlow({ items, onApply, onFileRead, onClose }) {
  const [files, setFiles] = useState([]);
  const [balance, setBalance] = useState(null);
  const [earlier, setEarlier] = useState([]);     // the readings kept by the server
  const [reopened, setReopened] = useState([]);   // kept readings brought into this page
  const [active, setActive] = useState(0);        // the bill chip shown in the Table view
  const [view, setView] = useState('table');      // 'table' | 'list' | 'saved'
  const [details, setDetails] = useState(true);   // the bill's own columns (size, CBs, Btls, rate for CB, AROED) in the table
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false);
  const run = useImportRun(files);
  const { add, note } = useImportFiles({ files, setFiles });
  const pick = useRef(null);
  const folder = useRef(null);
  const reviews = useRef({});                     // key -> the Table's handle (addLine, removeSkipped)
  const rate = balance?.rate;

  /** Ask for the AI balance again. */
  const loadBalance = () => getPurchaseImportBalance().then(setBalance).catch(e => setBalance({ configured: true, remaining: null, rate: 0, error: errorText(e) }));
  /** Ask for the kept readings again. */
  const loadEarlier = () => getPurchaseImportResults().then(setEarlier).catch(() => undefined);
  useEffect(() => { void loadBalance(); void loadEarlier(); }, []);
  useEffect(() => { if (!run.running) { void loadBalance(); void loadEarlier(); } }, [run.running]);   // after a read: the balance went down, a new reading was kept

  const pending = files.filter(f => f.pages !== null && !f.error && !run.runs[f.id]);
  const canRead = pending.length > 0 && !run.running && !!balance && !balanceProblem(balance);
  const docs = useMemo(() => [
    ...files.filter(f => run.runs[f.id]?.state === 'done').map(f => ({ key: f.id, name: f.file.name, parsed: run.runs[f.id].parsed, file: { file_name: f.file.name, data: f.data } })),
    ...reopened.map(r => ({ key: r.result_id, name: r.file_name || 'Earlier result', parsed: r, file: null })),
  ], [files, run.runs, reopened]);
  const shown = Math.min(active, Math.max(docs.length - 1, 0));
  const doc = docs[shown];
  const reading = files.find(f => run.runs[f.id]?.state === 'reading');
  const step = run.running ? 2 : docs.length > 0 ? 3 : files.length > 0 ? 1.5 : 1;   // 1.5: files chosen, waiting for "Read with AI"
  const lineCount = docs.reduce((n, d) => n + d.parsed.lines.length, 0);

  // The first reading to appear shows the Table (the page carries on from reading to checking by itself).
  const hadDocs = useRef(false);
  useEffect(() => { if (docs.length > 0 && !hadDocs.current) setView('table'); hadDocs.current = docs.length > 0; }, [docs.length]);

  /** Bring kept readings into the page (all of them, or the one with `id`) and show the Table. */
  const reopen = async (ids) => {
    try {
      const got = await Promise.all(ids.filter(id => !reopened.some(r => r.result_id === id)).map(getPurchaseImportResult));
      setReopened(rs => [...rs, ...got]);
      setActive(docs.length);
      setView('table');
      setProblem('');
    } catch (e) { setProblem(errorText(e)); }
  };
  /** Forget the chosen files and every reading on this page (kept readings stay on the server). */
  const clearAll = () => { run.reset(); setFiles([]); setReopened([]); setActive(0); setProblem(''); };
  const blockedBy = balanceProblem(balance);

  return (
    <Modal
      wide="xl" onClose={onClose}
      title={(
        <span className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2"><FileText size={16} className="text-red-600" aria-hidden="true" />Import PDF Bills (AI)</span>
          <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-700">Review first - nothing is saved until you Save the bill</span>
          <ImportBalance balance={balance} onRefresh={() => void loadBalance()} />
        </span>
      )}
      footer={<button type="button" onClick={onClose} className={secondaryButton}>Close</button>}
    >
      <ol className="mb-4 flex flex-wrap items-center gap-3 text-sm" aria-label="Steps">
        {STEPS.map((name, i) => {
          const n = i + 1; const done = step > n && !(n === 1 && step === 1.5); const current = Math.floor(step) === n;
          return (
            <li key={name} className="flex items-center gap-3" aria-current={current ? 'step' : undefined}>
              <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold', done ? 'bg-emerald-600 text-white' : current ? 'bg-[#64283A] text-white' : 'bg-stone-300 text-white')}>{done ? <Check size={13} /> : n}</span>
              <span className={cn('font-semibold', current ? 'text-[#64283A] dark:text-[#D4A847]' : 'text-stone-500')}>{name}</span>
              {n < 3 && <span className="text-stone-300" aria-hidden="true">›</span>}
            </li>
          );
        })}
      </ol>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => pick.current?.click()} className={tool}><FileText size={14} />Choose PDFs</button>
        <button type="button" onClick={() => folder.current?.click()} className={tool}><FolderOpen size={14} />Folder</button>
        <button type="button" onClick={() => run.read(pending.map(f => f.id))} disabled={!canRead} className="inline-flex items-center gap-1.5 rounded-lg bg-[#64283A] px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          <Sparkles size={14} />Read with AI{pending.length > 1 ? ` (${pending.length})` : ''}
        </button>
        <span className="text-[11px] text-stone-500">{files.length} PDF(s) selected, {docs.length} bill(s), {lineCount} item line(s) in review</span>
        {earlier.length > 0 && <button type="button" onClick={() => void reopen(earlier.map(r => r.id))} className="text-[11px] font-semibold text-[#64283A] underline dark:text-[#D4A847]">Use the {earlier.length} earlier bill(s)</button>}
        <input ref={pick} type="file" accept="application/pdf,.pdf" multiple hidden aria-label="PDF files" onChange={e => { void add(e.target.files); e.target.value = ''; }} />
        <input ref={folder} type="file" webkitdirectory="" hidden aria-label="PDF folder" onChange={e => { void add(e.target.files); e.target.value = ''; }} />
      </div>
      <p className="mb-3 text-[12px] font-semibold text-[#64283A] dark:text-[#D4A847]">{HINTS[step === 1 ? 0 : step === 1.5 ? 1 : step === 2 ? 1 : 2]}</p>
      {(blockedBy || problem) && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-red-700" role="alert">{problem || blockedBy}</p>}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={tool} disabled={!doc || view !== 'table'} onClick={() => reviews.current[doc.key]?.addLine()}><Plus size={14} />Add Line to Selected Bill</button>
        <button type="button" className={tool} disabled={!doc || view !== 'table'} onClick={() => reviews.current[doc.key]?.removeSkipped()}><Trash2 size={14} />Remove Skipped Lines</button>
        <button type="button" className={tool} disabled={files.length === 0 && docs.length === 0} onClick={clearAll}><Eraser size={14} />Clear All</button>
        <label className="ml-2 flex items-center gap-2 text-[11px] font-semibold text-stone-600"><input type="checkbox" role="switch" checked={details} onChange={e => setDetails(e.target.checked)} />Show item details</label>
        <button type="button" className={cn(tool, 'ml-auto')} disabled={!doc} onClick={() => void exportExcel(doc.parsed, doc.name)}><Download size={14} />Export to Excel</button>
        <div className="flex overflow-hidden rounded-lg border border-[#B08A45]" role="group" aria-label="View">
          {[['table', 'Table'], ['list', 'List'], ['saved', 'Saved bills']].map(([id, name]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={cn('px-3 py-2 text-xs font-semibold', view === id ? 'bg-[#64283A] text-white' : 'bg-transparent text-[#64283A] dark:text-[#D4A847]')}>{name}</button>
          ))}
        </div>
      </div>

      <div
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}
        className={cn('min-h-[320px] rounded-xl border p-4', over ? 'border-[#64283A] bg-subtle' : 'border-line')}
      >
        {view === 'list' && <BillList docs={docs} rate={rate} onOpen={(i) => { setActive(i); setView('table'); }} />}
        {view === 'saved' && <SavedBills rows={earlier} onOpen={(id) => void reopen([id])} />}
        {view === 'table' && (
          <>
            {files.length > 0 && <ImportFileList files={files} setFiles={setFiles} run={run} rate={rate} note={note} />}
            {run.running && <ImportProgress fileName={reading?.file.name ?? ''} note={`${files.filter(f => run.runs[f.id]?.state === 'done').length + 1} of ${files.filter(f => run.runs[f.id]).length}`} onCancel={run.stop} />}
            {!run.running && files.some(f => ['error', 'stopped'].includes(run.runs[f.id]?.state)) && (
              <div className="mt-2 flex justify-end"><button type="button" onClick={run.retry} className="rounded-lg bg-[#64283A] px-3 py-1.5 text-xs font-semibold text-white">Retry the files that failed</button></div>
            )}
            {files.length === 0 && docs.length === 0 && <p className="py-10 text-center text-base text-stone-400">{HINTS[0]}<br /><span className="text-xs">You can also drop PDF files here.</span></p>}
            {docs.length > 0 && (
              <div className={cn(files.length > 0 && 'mt-4 border-t border-line pt-4')}>
                <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Bills read">
                  {docs.map((d, i) => {
                    const chk = docCheck(d.parsed);
                    return (
                      <button key={d.key} type="button" onClick={() => setActive(i)} aria-pressed={shown === i}
                        className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold', shown === i ? 'border-[#64283A] bg-subtle' : 'border-line bg-surface')}>
                        <span className={cn('h-2 w-2 rounded-full', chk.ok === null ? 'bg-stone-400' : chk.ok ? 'bg-emerald-500' : 'bg-red-500')} aria-label={chk.ok === null ? 'No total on the bill' : chk.ok ? 'Totals agree' : `Totals differ by ${chk.diff}`} />
                        {d.parsed.header.supplier_inv_no || d.name}
                      </button>
                    );
                  })}
                </div>
                {docs.map((d, i) => (
                  <div key={d.key} hidden={i !== shown}>
                    <ImportReview ref={(h) => { reviews.current[d.key] = h; }} parsed={d.parsed} name={d.name} no={i + 1} items={items} details={details} showAdd={false} applyLabel="Add to Purchase Bill"
                      onApply={(r) => { if (d.file) onFileRead(d.file); onApply(r); }} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

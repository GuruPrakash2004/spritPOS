// The chosen PDFs of the Import PDF page, one row each: name, pages (scan tag), what the AI is doing with it, its cost in rupees, a remove button,
// and a read failure written out in plain words. Alerts for files longer than 10 pages and the note about skipped files sit above.

import { AlertTriangle, CheckCircle2, FileText, Loader2, X } from 'lucide-react';
import { rupees } from './importLines';

/** Renders the list. `run` is useImportRun's answer; `rate` is rupees per dollar. */
export default function ImportFileList({ files, setFiles, run, rate, note }) {
  const long = files.filter(f => f.pages && f.pages > f.readPages);
  return (
    <div className="space-y-2">
      {note && <p className="text-[11px] text-amber-700" role="status">{note}</p>}
      {long.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-800" role="alert">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />{long.map(f => f.file.name).join(', ')}: only the first 10 pages will be read.
        </div>
      )}
      <ul className="divide-y divide-line-soft rounded-xl border border-line" aria-label="Chosen files">
        {files.map(f => {
          const r = run.runs[f.id];
          return (
            <li key={f.id} className="px-3 py-2">
              <div className="flex items-center gap-3">
                <FileText size={14} className="shrink-0 text-stone-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate font-medium">{f.file.name}</span>
                {f.error ? <span className="text-[11px] font-semibold text-red-600">{f.error}</span> : (
                  <span className="flex items-center gap-1 text-[11px] text-stone-500">
                    {f.pages === null ? 'Counting pages…' : `${f.pages} page${f.pages === 1 ? '' : 's'}${f.scan ? ' · scan' : ''}`}
                    {!r && f.pages !== null && <span className="ml-2">Ready to read</span>}
                    {r?.state === 'reading' && <><Loader2 size={12} className="ml-2 animate-spin" />Reading with AI…</>}
                    {r?.state === 'queued' && <span className="ml-2">Waiting…</span>}
                    {r?.state === 'stopped' && <span className="ml-2 text-amber-700">Stopped</span>}
                    {r?.state === 'done' && <><CheckCircle2 size={12} className="ml-2 text-emerald-600" />Read{r.parsed.cost && rate ? ` · ${rupees(r.parsed.cost, rate)}` : ''}</>}
                  </span>
                )}
                <button type="button" aria-label={`Remove ${f.file.name}`} onClick={() => setFiles(fs => fs.filter(x => x.id !== f.id))} className="rounded p-1 text-stone-500 hover:bg-subtle"><X size={14} /></button>
              </div>
              {r?.state === 'error' && <p className="mt-1 flex items-start gap-1 text-red-700" role="alert"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{r.error}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// The reading loop of the Import PDF page (ImportFlow): the chosen PDFs are read one after another by the backend (POST /purchase-import/parse).
// Each file is queued → reading → done | error | stopped. Stop keeps the files already read; Retry reads the failed or stopped ones again.
// An answer that arrives after Stop (or after the popup closed) is thrown away.

import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText, parsePurchasePdf } from '../../../lib/api';

/**
 * @param {{ id: string, file: File, data: string }[]} files the chosen PDFs (data = base64)
 * @returns {{ runs: object, running: boolean, cost: number, read: (ids: string[]) => void, stop: () => void, retry: () => void }}
 */
export function useImportRun(files) {
  const [runs, setRuns] = useState({});   // id -> { state: 'queued'|'reading'|'done'|'error'|'stopped', parsed, error }
  const [running, setRunning] = useState(false);
  const token = useRef(0);                 // bumped by Stop / unmount: older loops stop and their answers are dropped
  const filesRef = useRef(files);
  useEffect(() => { filesRef.current = files; }, [files]);

  const patch = (id, p) => setRuns(r => ({ ...r, [id]: { ...r[id], ...p } }));

  const read = useCallback(async (ids) => {
    const mine = ++token.current;
    setRunning(true);
    setRuns(r => ({ ...r, ...Object.fromEntries(ids.map(id => [id, { state: 'queued' }])) }));
    for (const id of ids) {
      if (mine !== token.current) return;
      const f = filesRef.current.find(x => x.id === id);
      if (!f) continue;   // removed while waiting
      patch(id, { state: 'reading' });
      try {
        const parsed = await parsePurchasePdf({ file_name: f.file.name, data: f.data });
        if (mine !== token.current) return;
        patch(id, { state: 'done', parsed });
      } catch (e) {
        if (mine !== token.current) return;
        patch(id, { state: 'error', error: errorText(e) });
        if (/AI import is not set up|no credit|refused the API key/i.test(errorText(e))) break;   // every other file would fail the same way
      }
    }
    setRuns(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.state === 'queued' ? { state: 'stopped' } : v])));
    setRunning(false);
  }, []);

  useEffect(() => () => { token.current += 1; }, []);

  const stop = () => {
    token.current += 1;
    setRunning(false);
    setRuns(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.state === 'reading' || v.state === 'queued' ? { state: 'stopped' } : v])));
  };
  /** Forget every reading (Clear All). */
  const reset = () => { token.current += 1; setRunning(false); setRuns({}); };
  const retry = () => void read(files.filter(f => ['error', 'stopped'].includes(runs[f.id]?.state)).map(f => f.id));
  const cost = Object.values(runs).reduce((t, r) => t + (Number(r.parsed?.cost) || 0), 0);
  return { runs, running, cost, read: (ids) => void read(ids), stop, retry, reset };
}

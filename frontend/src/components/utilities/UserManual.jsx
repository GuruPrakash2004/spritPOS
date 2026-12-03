// Global Settings → User Manual: lists the PDF guides kept on the server (backend/user_manuals/, see backend/app/routers/user_manual.py).
// View opens one in a new tab; Download saves a copy. "Update / add a manual" (Administrator) uploads a PDF: the same file name replaces the
// guide, a new name adds one. (Dropping a PDF into that folder works too.)

import { useEffect, useRef, useState } from 'react';
import { BookOpen, Download, Eye, Trash2, Upload } from 'lucide-react';
import { deleteManual, errorText, fetchManual, listManuals, uploadManual } from '../../lib/api';
import { useConfirm } from '../common/ConfirmDialog';
import { toastStore } from '../common/toastStore';
import { dangerButton, pageSub, panel, primaryButton, secondaryButton } from '../../lib/styles';

/** Mb. */
const mb = (bytes) => `${((bytes || 0) / (1024 * 1024)).toFixed(1)} MB`;
const MAX_MB = 20;
/** To base64. */
const toBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.onerror = () => reject(new Error('Could not read that file.'));
  reader.readAsDataURL(file);
});

/** Renders the user manual component. */
export default function UserManual() {
  const [manuals, setManuals] = useState(null);   // null while loading
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const [uploading, setUploading] = useState(false);
  const picker = useRef(null);
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    let alive = true;
    listManuals().then(r => { if (alive) setManuals(r); }).catch(e => { if (alive) { setManuals([]); setProblem(errorText(e)); } });
    return () => { alive = false; };
  }, []);

  /** Open. */
  const open = async (m, save) => {
    setBusy(`${m.id}:${save ? 'd' : 'v'}`);
    try {
      const url = URL.createObjectURL(await fetchManual(m.id, save));
      if (save) {
        const a = document.createElement('a');
        a.href = url;
        a.download = m.file_name;
        a.click();
      } else {
        window.open(url, '_blank', 'noopener');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      toastStore.add('error', errorText(e));
    } finally {
      setBusy('');
    }
  };

  /** Remove. */
  const remove = async (m) => {
    if (!(await confirm(`Delete "${m.title}" from the server? This cannot be undone. You can add it again by uploading its PDF.`, 'Delete user manual'))) return;
    setBusy(`${m.id}:x`);
    try {
      await deleteManual(m.id);
      setManuals(await listManuals());
      toastStore.add('ok', `"${m.title}" was deleted.`);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy('');
    }
  };

  /** Upload. */
  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';   // the same file can be chosen again
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) return setProblem('Choose a PDF file.');
    if (file.size > MAX_MB * 1024 * 1024) return setProblem(`That PDF is larger than ${MAX_MB} MB.`);
    setProblem('');
    setUploading(true);
    try {
      const r = await uploadManual({ file_name: file.name, data: await toBase64(file) });
      setManuals(await listManuals());
      toastStore.add('ok', r.replaced ? `"${r.title}" was updated.` : `"${r.title}" was added.`);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className={`${panel} mx-auto max-w-2xl p-5`} aria-label="User Manual">
      <div className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-[#64283A] dark:text-[#D4A847]" aria-hidden="true" /><h2 className="text-sm font-bold">User Manual</h2></div>
      <p className={`${pageSub} mb-4`}>Step-by-step guides with pictures. Open one to read it, or download a copy.</p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input ref={picker} type="file" accept="application/pdf,.pdf" className="hidden" onChange={upload} aria-label="Choose a PDF manual" />
        <button type="button" className={`${secondaryButton} inline-flex items-center gap-1.5`} disabled={uploading} onClick={() => picker.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden="true" />{uploading ? 'Uploading…' : 'Update / add a manual'}
        </button>
        <span className="text-xs text-stone-500">Choose a PDF. The same file name replaces that guide; a new name adds one.</span>
      </div>
      {problem && <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-400">{problem}</p>}
      {manuals === null && <p className="text-sm text-stone-500">Loading…</p>}
      {manuals?.length === 0 && !problem && <p className="text-sm text-stone-500">No manuals have been added yet.</p>}
      <ul className="space-y-2">
        {(manuals || []).map(m => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3D9CD] p-3 dark:border-[#2A2A2A]">
            <div className="min-w-0"><p className="text-sm font-semibold">{m.title}</p><p className="text-xs text-stone-500">PDF · {mb(m.size)}</p></div>
            <div className="flex gap-2">
              <button type="button" className={`${primaryButton} inline-flex items-center gap-1.5`} disabled={!!busy} onClick={() => open(m, false)}><Eye className="h-4 w-4" aria-hidden="true" />View</button>
              <button type="button" className={`${secondaryButton} inline-flex items-center gap-1.5`} disabled={!!busy} onClick={() => open(m, true)}><Download className="h-4 w-4" aria-hidden="true" />Download</button>
              <button type="button" className={`${dangerButton} inline-flex items-center gap-1.5`} disabled={!!busy} onClick={() => remove(m)} aria-label={`Delete ${m.title}`}><Trash2 className="h-4 w-4" aria-hidden="true" />Delete</button>
            </div>
          </li>
        ))}
      </ul>
      {dialog}
    </section>
  );
}

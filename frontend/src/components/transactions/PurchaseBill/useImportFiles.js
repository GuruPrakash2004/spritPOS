// Adding PDFs to the Import PDF page: only PDFs, at most MAX_FILES, up to 8 MB each. Each file is turned into base64 and its pages are
// counted by the backend (POST /purchase-import/inspect: free, no AI). Nothing is read by the AI here.

import { useState } from 'react';
import { errorText, inspectPurchasePdf } from '../../../lib/api';
import { toBase64 } from '../../../lib/fileBase64';

const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_FILES = 20;

/**
 * @param {{ files: object[], setFiles: Function }} state the chosen files [{ id, file, data, pages, readPages, scan, error }] and their setter
 * @returns {{ add: (list: FileList | File[]) => Promise<void>, note: string }}
 */
export function useImportFiles({ files, setFiles }) {
  const [note, setNote] = useState('');

  /** Add the PDFs among `list`; the others are named in the note. */
  const add = async (list) => {
    const all = [...list];
    const pdfs = all.filter(f => /\.pdf$/i.test(f.name));
    const room = Math.max(MAX_FILES - files.length, 0);
    setNote([all.length > pdfs.length && `${all.length - pdfs.length} file(s) skipped: only PDFs are read.`, pdfs.length > room && `Only ${MAX_FILES} files at a time.`].filter(Boolean).join(' '));
    for (const file of pdfs.slice(0, room)) {
      const id = `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`;
      const entry = { id, file, data: '', pages: null, readPages: null, scan: false, error: file.size > MAX_BYTES ? 'Larger than 8 MB' : '' };
      setFiles(fs => [...fs, entry]);
      if (entry.error) continue;
      try {
        const data = await toBase64(file);
        const info = await inspectPurchasePdf({ file_name: file.name, data });
        setFiles(fs => fs.map(f => (f.id === id ? { ...f, data, pages: info.pages, readPages: info.read_pages, scan: info.scan } : f)));
      } catch (e) {
        setFiles(fs => fs.map(f => (f.id === id ? { ...f, error: errorText(e) } : f)));
      }
    }
  };
  return { add, note };
}

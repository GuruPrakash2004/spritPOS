// Shared item-line grid (cases + bottles → qty, rate, amount, litres) for the stock transactions:
// Purchase Indent, Sales Return, Stock Deduction. The screen supplies its own header fields and turns
// the lines into the request body.
// Keyboard: Enter moves to the next field (Shift+Enter back) and, on the last field, adds a row; Alt+A adds a
// row; ⌘/Ctrl+S saves; F10 saves and prints.

import { useEffect, useRef, useState, } from 'react';
import Kbd from '../common/Kbd';
import { enterMovesNext, useShortcuts } from '../../lib/keys';
import { PlusCircle, Save, Trash2, XCircle, Printer } from 'lucide-react';
import Toast from '../common/Toast';
import { toastStore } from '../common/toastStore';
import { errorText, getItems, saveStockDocument, updateDocument, } from '../../lib/api';
import { field, money, pageSub, pageTitle, panel, primaryButton, secondaryButton, tableBody, tableHead, pageHeader, printButton } from '../../lib/styles';
import PrintDialog from '../print/PrintDialog';
import { afterSavePlan, } from '../../lib/printing';
import { useConfirm } from '../common/ConfirmDialog';
import { useDocSettings, } from '../../lib/docSettings';
import WithHistory from './DocHistoryPanel';
import DocFieldsPanel from '../docs/DocFieldsPanel';
import { useDocHeader } from '../docs/useDocHeader';
import { useColumnTone } from '../../hooks/useColumnTone';
import { useCaptions } from '../../hooks/useCaptions';
import { LineExtraCells, LineExtraHeads } from './LineExtraCells';
import { lineBody, lineFields, lineProblem, workedLines } from '../../lib/lineExtras';
import { useScreenFields } from '../../hooks/useScreenFields';
import { downloadDocTemplate, readDocLines } from '../../lib/docExcel';
import { GRID_OUTLINE, useResizableTable } from '../../hooks/useResizableTable';
import { cn } from '../../lib/utils';

// The desktop header table of each document, so the columns the database / Doc Designer added to it show here.
const HEADER_TABLE = { purchase_indent: 'TrnHdrPI', sales_return: 'TrnHdrSR', stock_deduction: 'TrnHdrSTKDED' };
// Header keys the screen draws itself (the document's own date / party), so the designer's panel leaves them out.
// The designer's Detail columns behind the grid's Qty / Rate / Amount headings (red = mandatory, blue = read-only).
const DETAIL = { purchase_indent: { qty: 'PIQTY', rate: 'PIRATE', amount: 'PIAMT' }, sales_return: { qty: 'SRQTY', rate: 'SRRATE', amount: 'SRAMT' },
  stock_deduction: { qty: 'STKDEDQTY', rate: '', amount: '' } };
const OWN = { purchase_indent: ['date', 'supplier'], sales_return: ['date'], stock_deduction: ['date'] };

 

const SHORT_FORM = { purchase_indent: 'PI', sales_return: 'SR', stock_deduction: 'STKDED' };
/** Blank line. */
const blankLine = () => ({ item_code: '', cases: 0, bottles: 0, rate: 0 });

// Shared cases + bottles grid for the stock transactions (Purchase Indent, Sales Return, Stock Deduction).
// The screen supplies its own header fields and turns the lines into the request body.
/** Renders the item lines entry component. */
export default function ItemLinesEntry({ title, subtitle, endpoint, rateField, rateLabel, header, buildBody, onEditLoad }







) {
  const [items, setItems] = useState([]);
  const [lines, setLines] = useState([blankLine()]);
  const [toast, setToast] = useState(null);
  const [printDocNo, setPrintDocNo] = useState(null);
  const [editing, setEditing] = useState(null);   // a saved document opened from the List to change (PUT keeps its number): { no, date }
  // Print Settings for this document: print after save (none / ask / preview) and the default format.
  const kind = endpoint.replace('/transactions/', '').replace(/-/g, '_') ;
  const docSettings = useDocSettings(kind);
  const { confirm, dialog: confirmDialog } = useConfirm();
  // A line with an item asks first; a blank line goes without asking.
  /** Remove line. */
  const removeLine = async (i) => {
    const l = lines[i];
    if ((l.item_code || l.cases || l.bottles) && !(await confirm(`Are you sure you want to delete the item '${items.find(x => x.code === l.item_code)?.name ?? l.item_code}'?`))) return;
    setLines(cur => (cur.length > 1 ? cur.filter((_, x) => x !== i) : [blankLine()]));
  };
  const gridRef = useRef(null);
  const focusRow = useRef(null);   // a row just added gets the cursor in its item box

  useEffect(() => {
    if (focusRow.current === null) return;
    gridRef.current?.querySelector(`[aria-label="Item row ${focusRow.current + 1}"]`)?.focus();
    focusRow.current = null;
  }, [lines.length]);

  /** Add row. */
  const addRow = () => { focusRow.current = lines.length; setLines([...lines, blankLine()]); };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    getItems().then(list => setItems(list.filter(i => i.active))).catch(e => setToast({ kind: 'error', text: errorText(e) }));
  }, []);

  const byCode = new Map(items.map(i => [i.code, i]));
  /** Qty. */
  const qty = (l) => l.cases * (byCode.get(l.item_code)?.bottles_per_case ?? 0) + l.bottles;
  const filled = lines.filter(l => l.item_code);
  const docLines = filled.map(l => ({ item_code: l.item_code, qty: qty(l), rate: l.rate, cases: l.cases, bottles: l.bottles }));
  const { ref: tableRef, onMouseDown: gridDown, onDoubleClick: gridDouble } = useResizableTable(`lines-${kind}`);   // stretchable columns, remembered on this computer
  const tone = useColumnTone(HEADER_TABLE[kind] ?? '');
  const cap = useCaptions(HEADER_TABLE[kind]);
  const cols = DETAIL[kind] ?? {};
  const doc = useDocHeader(HEADER_TABLE[kind] ?? '', { skip: OWN[kind] ?? [], lines: docLines, itemOf: code => byCode.get(code), idPrefix: 'ile' });
  const total = filled.reduce((acc, l) => acc + qty(l) * l.rate, 0);
  // Columns the designer added to the document's lines: drawn after the grid's own, saved with each line.
  const added = lineFields(doc.screen);
  const worked = workedLines(doc.screen, lines.map(l => ({ ...l, qty: qty(l) })), l => byCode.get(l.item_code));
  /** The request body: the screen's own, the designer's header fields and each line's added columns. */
  const requestBody = () => {
    const own = buildBody(filled);
    return { ...own, ...doc.body(), lines: own.lines.map((l, i) => ({ ...l, ...lineBody(added, filled[i]) })) };
  };

  // Import from Excel / Excel Template: shown when the Doc Designer's Allow Import/Export is on for this document (frmTrnPBM.svtImport, svtTemplate).
  const importOn = Boolean(useScreenFields(`table:${HEADER_TABLE[kind] ?? ''}`).screen?.flags?.allow_import_export);
  const picker = useRef(null);
  /** Import file. */
  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rows = await readDocLines(file);
      const next = [], skipped = [];
      for (const r of rows) {
        const it = byCode.get(r.code) ?? items.find(i => i.code.toUpperCase() === r.code);
        if (!it) { skipped.push(`Item code '${r.code}' does not exist or is inactive!`); continue; }
        if (!(r.qty > 0)) { skipped.push(`${r.code}: Please enter the qty greater then 0`); continue; }
        next.push({ item_code: it.code, cases: 0, bottles: r.qty, rate: r.rate ?? it[rateField] ?? 0 });
      }
      setLines(next.length ? next : [blankLine()]);
      setToast({ kind: skipped.length ? 'error' : 'ok', text: `${next.length} item(s) imported from Excel.${skipped.length ? ` Skipped: ${skipped.slice(0, 3).join('; ')}${skipped.length > 3 ? ` and ${skipped.length - 3} more` : ''}` : ''}` });
    } catch (err) { setToast({ kind: 'error', text: errorText(err) }); }
  };
  const excelOptions = importOn ? [
    { label: 'Import from Excel', onClick: () => picker.current?.click() },
    { label: 'Excel Template', onClick: () => { void downloadDocTemplate(SHORT_FORM[kind] ?? 'DOC'); } },
  ] : [];

  /** Update. */
  const update = (index, patch) => setLines(lines.map((l, i) => {
    if (i !== index) return l;
    const next = { ...l, ...patch };
    // Picking an item fills in its default rate.
    if (patch.item_code !== undefined) next.rate = byCode.get(patch.item_code)?.[rateField] ?? 0;
    return next;
  }));

  // List → Edit Selected: the saved document goes onto the screen; the screen's own header boxes are filled by `onEditLoad`.
  /** Load for edit. */
  const loadForEdit = async (saved) => {
    if (filled.length && !(await confirm(`Open ${saved.doc_no} for editing? What is on the screen is cleared.`))) return;
    const missing = (saved.lines ?? []).find(l => !byCode.has(l.item_code));
    if (missing) return setToast({ kind: 'error', text: `${saved.doc_no} has an item (${missing.item_code}) that is no longer an active item, so it can't be edited here.` });
    setLines((saved.lines ?? []).map(l => ({ item_code: l.item_code, cases: l.cases ?? 0, bottles: l.bottles ?? l.qty, rate: l.rate ?? 0, extras: l.extras })));
    onEditLoad?.(saved);
    setEditing({ no: saved.doc_no, date: saved.date });
    setToast({ kind: 'ok', text: `Editing ${title} ${saved.doc_no}. Save updates it.` });
  };
  /** New document. */
  const newDocument = () => { setEditing(null); setLines([blankLine()]); };
  /** Stop editing. */
  const stopEditing = async () => {
    if (filled.length && !(await confirm(`Stop editing ${editing.no}? Your changes are thrown away.`))) return;
    newDocument();
  };

  /** Save. */
  const save = async (andPrint = false) => {
    if (!filled.length) return setToast({ kind: 'error', text: 'Add at least one item.' });
    if (filled.some(l => qty(l) <= 0)) return setToast({ kind: 'error', text: 'Every item needs cases or bottles.' });
    const wrongLine = lineProblem(added, filled);
    if (wrongLine) return setToast({ kind: 'error', text: wrongLine });
    if (!doc.check()) return setToast({ kind: 'error', text: 'Fill the additional details marked in red.' });
    if (editing) {   // a saved document changed in place: same number
      if (!(await toastStore.defer('ok', `${title} ${editing.no} (${filled.length} items) will be updated when this closes.`, 'Update cancelled. Nothing was changed.'))) return;
      updateDocument(`${endpoint}/${editing.no}`, { ...requestBody(), date: editing.date }).then(saved => {
        setToast({ kind: 'ok', text: `${title} ${saved.doc_no} updated — ${saved.totals.qty} bottles.` });
        if (andPrint) setPrintDocNo(saved.doc_no);
        newDocument();
        doc.refresh();
      }).catch(e => setToast({ kind: 'error', text: errorText(e) }));
      return;
    }
    if (!(await toastStore.defer('ok', `${title} with ${filled.length} items will be saved when this closes.`, 'Save cancelled. Nothing was changed.'))) return;
    saveStockDocument(endpoint, requestBody())
      .then(saved => {
        setToast({ kind: 'ok', text: `${title} ${saved.doc_no} saved — ${saved.totals.qty} bottles.` });
        // The Doc Designer's default print option decides (Global Settings is the fallback).
        afterSavePlan(kind, docSettings.after_save, andPrint).then(({ plan }) => {
          if (plan === 'dialog' || plan === 'direct') setPrintDocNo(saved.doc_no);
          else if (plan === 'ask') confirm(`Do you want to print ${title} ${saved.doc_no}?`).then(ok => { if (ok) setPrintDocNo(saved.doc_no); });
        });
        setLines([blankLine()]);
        doc.refresh();
      })
      .catch(e => setToast({ kind: 'error', text: errorText(e) }));
  };

  useShortcuts({
    'Mod+S': () => { void save(false); },
    F10: () => { void save(true); },
    'Alt+A': addRow,
  });

  return (
    <WithHistory kind={kind} title="documents" onNew={newDocument} onEdit={saved => void loadForEdit(saved)} options={excelOptions}>
    <input ref={picker} type="file" hidden accept=".xlsx" onChange={e => void importFile(e)} />
    <div className="mx-auto flex max-w-6xl flex-col gap-4" onKeyDown={e => enterMovesNext(e, addRow)}>
      {toast && <Toast kind={toast.kind} text={toast.text} />}
      {confirmDialog}
      {editing && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B08A45]/60 bg-[#B08A45]/10 px-4 py-2 text-xs font-semibold text-[#64283A] dark:text-[#D4A847]">
          <span>Editing {title} {editing.no}: Save updates it in place (stock follows the change).</span>
          <button type="button" onClick={() => void stopEditing()} className={secondaryButton}>Stop editing</button>
        </div>
      )}
      <div className={pageHeader}>
        <div>
          <h1 className={pageTitle}>{title}</h1>
          <p className={pageSub}>{subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => save(true)} className={printButton}><Printer size={14} />Save & Print<Kbd combo="F10" /></button>
          <button onClick={() => save(false)} className={primaryButton}><Save size={14} />Save<Kbd combo="Mod+S" /></button>
          <button onClick={newDocument} className={secondaryButton}><XCircle size={14} />Clear</button>
        </div>
      </div>

      <div className={`${panel} flex flex-wrap items-end gap-3 px-5 py-3`}>{header}</div>
      {doc.ready && doc.fields.length > 0 && <div className={`${panel} px-5 py-3`}><DocFieldsPanel doc={doc} idPrefix="ile" /></div>}

      <div className={`${panel} overflow-hidden`}>
        <div className="overflow-x-auto">
        <table ref={tableRef} onMouseDown={gridDown} onDoubleClick={gridDouble} className={`${GRID_OUTLINE} w-full min-w-[720px] text-xs`}>
          <thead className={tableHead}>
            <tr>
              <th className="px-3 py-2">Sl</th><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">QOH</th>
              <th className="px-3 py-2 text-right">Cases</th><th className="px-3 py-2 text-right">Bottles</th><th className={cn('px-3 py-2 text-right', tone(cols.qty))}>{cap(cols.qty, 'Qty')}</th>
              <th className={cn('px-3 py-2 text-right', tone(cols.rate))}>{cap(cols.rate, rateLabel)}</th><th className={cn('px-3 py-2 text-right', tone(cols.amount))}>{cap(cols.amount, 'Amount')}</th>
              <LineExtraHeads fields={added} />
            </tr>
          </thead>
          <tbody ref={gridRef} className={`${tableBody} tabular-nums`}>
            {lines.map((l, i) => {
              const item = byCode.get(l.item_code);
              return (
                <tr key={i}>
                  <td className="whitespace-nowrap px-3 py-1.5 font-sans text-stone-400"><span className="inline-flex items-center gap-1.5"><button onClick={() => void removeLine(i)} tabIndex={-1} className="text-stone-400 hover:text-red-500" aria-label={`Remove row ${i + 1}`}><Trash2 size={13} /></button>{i + 1}</span></td>
                  <td className="px-3 py-1.5">
                    <select value={l.item_code} onChange={e => update(i, { item_code: e.target.value })} className={`${field} w-full max-w-sm font-sans`} aria-label={`Item row ${i + 1}`}>
                      <option value="">— pick an item —</option>
                      {items.map(it => <option key={it.code} value={it.code}>{it.code} • {it.name} {it.package}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-1.5 text-right text-stone-500">{item?.qoh ?? '—'}</td>
                  <td className="px-3 py-1.5 text-right"><input type="number" min={0} value={l.cases || ''} placeholder="0" onChange={e => update(i, { cases: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} className={`${field} w-16 py-0.5 text-right`} aria-label={`Cases row ${i + 1}`} /></td>
                  <td className="px-3 py-1.5 text-right"><input type="number" min={0} value={l.bottles || ''} placeholder="0" onChange={e => update(i, { bottles: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} className={`${field} w-16 py-0.5 text-right`} aria-label={`Bottles row ${i + 1}`} /></td>
                  <td className="px-3 py-1.5 text-right font-bold">{l.item_code ? qty(l) : '—'}</td>
                  <td className="px-3 py-1.5 text-right"><input type="number" min={0} step="0.01" value={l.rate || ''} onChange={e => update(i, { rate: Math.max(0, Number(e.target.value) || 0) })} className={`${field} w-24 py-0.5 text-right`} aria-label={`Rate row ${i + 1}`} /></td>
                  <td className="px-3 py-1.5 text-right">{money(qty(l) * l.rate)}</td>
                  <LineExtraCells fields={added} line={l} row={i} worked={worked[i]} onChange={(key, v) => update(i, { extras: { ...l.extras, [key]: v } })} />
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
          <button onClick={addRow} className={secondaryButton}><PlusCircle size={14} />Add Row<Kbd combo="Alt+A" /></button>
          <span className="text-sm font-bold text-accent-ink">{filled.length} items • ₹ {money(total)}</span>
        </div>
      </div>

      {printDocNo && <PrintDialog kind={kind} docNo={printDocNo} title={`Print ${title} (${printDocNo})`} onClose={() => setPrintDocNo(null)} />}
    </div>
    </WithHistory>
  );
}

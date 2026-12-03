// Purchase Bill (legacy frmTrnPB): receive stock from a supplier.
//
// Supplier invoice no/date/value, cases/bottles grid, GST/Cess/TCS, amount in words, Copy From a
// Purchase Indent, and a link to add a supplier. Saves with POST /transactions/purchase-bill, which adds stock on
// the backend (store.move_stock). Items come from the live catalogue (data/stockData.js); CGST/SGST
// are the Item Master rates (the backend applies those), so they are shown read-only.
// Keyboard: Enter moves to the next field (Shift+Enter back); on the grid's last field it adds a row.
// F4 (or F2) opens "Add Item Into Purchase Bill" (liquor items only: search, ↑↓, Enter picks, then Cases / Loose Bottles,
// F12 or OK adds; the cursor goes to its PB Qty) · Alt+A add row · ⌘/Ctrl+S or F10 save & print · Alt+X cancel the bill.
// Items can only be entered once the supplier and the invoice (PB) value are in, as in the desktop.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownCircle, ArrowUpCircle, ChevronDown, ChevronsDown, ChevronsUp, Copy, FileInput,
  Info, Paperclip, PlusCircle, RefreshCw, Search, Settings2, Trash2, UserPlus, XCircle, CheckCircle2, AlertTriangle,
} from 'lucide-react';
import { useConfirm } from '../../common/ConfirmDialog';
import PrintDialog from '../../print/PrintDialog';
import { afterSavePlan } from '../../../lib/printing';
import { badge, fieldTone, ghostButton, label as labelClass, pageTitle, primaryButton, secondaryButton, sectionTitle, tableHead } from '../../../lib/styles';
import Toast from '../../common/Toast';
import { toastStore } from '../../common/toastStore';
import DropdownMenu, { menuItem } from '../../common/DropdownMenu';
import BillExtras from '../BillExtras';
import { useColumnTone } from '../../../hooks/useColumnTone';
import { GRID_OUTLINE, useResizableTable } from '../../../hooks/useResizableTable';
import { cn } from '../../../lib/utils';
import { useBillExtras } from '../useBillExtras';
import { useScreenFields } from '../../../hooks/useScreenFields';
import { applyGridDefinition } from '../../../lib/billGrid';
import { formulaAmounts } from '../../../lib/billMaths';
import { applyDefinition, ruleHolds, ruleValues } from '../../../lib/designerFields';
import { canDo, errorText, getNextNumber, getPurchaseIndents, getSettingValues, getSuppliers, newIdempotencyKey, parsePurchasePdf, savePurchaseBill, savePurchaseImportMappings, updatePurchaseBill, uploadAttachment, } from '../../../lib/api';
import { loadStockItems, sellable, STOCK_ITEMS, stockIndex, useStockItems } from '../../../data/stockData';
import { numberToWords } from '../../../lib/formatters';
import { takeOpeningDraft } from '../../../lib/billDraft';
import {
  amt, blankRow, cell, cloneRow, field, headCell, iconButton, infoBar, isFilled,
  cgstOf, money, panel, pctOf, PURCHASE_TYPES, sgstOf, stockRow, today,
} from './purchaseBillData';
import ImportPdfModal from './ImportPdfModal';
import ImportProgress from './ImportProgress';
import { toBase64 } from '../../../lib/fileBase64';
import { AddLineItemModal, CopyFromModal, ItemLookupModal } from './PurchaseBillModals';
import { useDocSettings } from '../../../lib/docSettings';
import { enterMovesNext, focusField, useShortcuts } from '../../../lib/keys';
import WithHistory from '../DocHistoryPanel';
import DateInput from '../../common/DateInput';

// The line grid's columns in the desktop's order: [id, caption, Doc Designer column code | null, header width classes]. The designer's Detail
// rows of TrnHdrPB give each coded column's caption, order, hidden and read-only state (lib/billGrid.js); # / Item code / Item name / Qty /
// Rate are never hidden, and Qty never locked, because the bill can't be entered without them.
const GRID_COLS = [
  ['no', '#', null, 'w-20 pl-2'], ['code', 'Item code', null, 'w-28'], ['name', 'Item name', null, 'min-w-72'], ['qoh', 'In stock', null, 'w-16 text-right'],
  ['qty', 'Qty', 'PBQTY', 'w-20 text-right'], ['rate', 'Rate', 'PBRATE', 'w-24 text-right'], ['amount', 'Amount', 'PBAMT', 'w-28 text-right'],
  ['cgstPct', 'CGST %', 'CGSTPER', 'w-16 text-right'], ['cgst', 'CGST amt', 'CGSTAMT', 'w-24 text-right'],
  ['sgstPct', 'SGST %', 'SGSTPER', 'w-16 text-right'], ['sgst', 'SGST amt', 'SGSTAMT', 'w-24 text-right'],
  ['cessPct', 'Cess %', 'CESSPER', 'w-16 text-right'], ['cess', 'Cess amt', 'CESSAMT', 'w-24 text-right'],
  ['compCess', 'Comp. cess', 'COMPCESS', 'w-24 text-right'], ['gst', 'GST amt', 'TOTGSTAMT', 'w-24 text-right'],
  ['net', 'Net amount', 'NETAMT', 'w-28 text-right'], ['mrp', 'MRP', 'MRP', 'w-24 pr-4 text-right'],
];
const TAX_COLS = new Set(['cgstPct', 'cgst', 'sgstPct', 'sgst', 'cessPct', 'cess', 'compCess', 'gst', 'net', 'mrp']);   // hidden by the grid's "tax columns" toggle
const GRID_KEEP = new Set(['no', 'code', 'name', 'qty', 'rate', 'lock:qty']);
// The header boxes, with the designer's caption / mandatory / read-only / hidden laid over them (TrnHdrPB rows). The first five are
// what the bill can't be saved without, so the designer may rename them but never hide them.
const HEADER_TYPED = [
  { key: 'date', label: 'Bill date' }, { key: 'supplier', label: 'Supplier' }, { key: 'supplier_inv_no', label: 'Supplier invoice no.' },
  { key: 'supplier_inv_date', label: 'Invoice date' }, { key: 'supplier_inv_value', label: 'Invoice value (₹)' },
  { key: 'purchase_type', label: 'Purchase type' }, { key: 'remarks', label: 'Remarks' },
];
const HEADER_KEEP = new Set(['date', 'supplier', 'supplier_inv_no', 'supplier_inv_date', 'supplier_inv_value']);

/** Renders the purchase bill component. */
export default function PurchaseBill() {
  // The backend gives the PB number when the bill is saved; this is its preview (GET /transactions/next-number).
  const [pbDisplay, setPbDisplay] = useState('—');
  // An opening-stock bill (from Update Item Stock) has its own number series: 26OP00001.
  const loadNextNo = useCallback((forOpening = false) => {
    getNextNumber(forOpening === true ? 'opening_purchase_bill' : 'purchase_bill').then(n => setPbDisplay(n.doc_no)).catch(() => setPbDisplay('—'));
  }, []);
  useEffect(() => { loadNextNo(); }, [loadNextNo]);
  const [pbDate, setPbDate] = useState(today);
  const [editing, setEditing] = useState(null);   // a saved bill opened from the List to change (PUT keeps its number): { no }
  // The exe's modes: View (a saved bill, or nothing, shown read-only; the bar has New / Edit / Cancel Bill / List and the record buttons), New (a bill being
  // entered: the bar has only Save and Cancel) and Edit (a saved bill being changed: Save and Cancel). Cancel / Save go back to View.
  const [mode, setMode] = useState('View');
  const view = mode === 'View';
  const modeRef = useRef('View');
  useEffect(() => { modeRef.current = mode; }, [mode]);
  const [shownDoc, setShownDoc] = useState(null);   // the saved bill on screen in View mode
  const lastDoc = useRef(null);                     // the bill that was on screen before New / Edit, shown again when that is cancelled
  const [opening, setOpening] = useState(false);  // the bill is Update Item Stock's opening stock: OP number, no GST, nothing saved until the invoice value is entered
  // Transaction Settings for Purchase Bill: Copy From allowed, and whether the bill date can be changed.
  const docSettings = useDocSettings('purchase_bill');
  useStockItems();
  const [suppliers, setSuppliers] = useState([]);
  const [supplier, setSupplier] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [editingAddress, setEditingAddress] = useState(false);
  const [invNo, setInvNo] = useState('');
  const [invDate, setInvDate] = useState(today);
  const [invValue, setInvValue] = useState('');
  const [purchaseType, setPurchaseType] = useState(PURCHASE_TYPES[0]);
  const [headerOpen, setHeaderOpen] = useState(true);
  const [rows, setRows] = useState(() => [blankRow()]);
  const [selectedUid, setSelectedUid] = useState(() => rows[rows.length - 1].uid);
  const [showTaxColumns, setShowTaxColumns] = useState(true);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef(null);
  const closeAddMenu = useCallback(() => setAddMenuOpen(false), []);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lineOpen, setLineOpen] = useState(false);   // the Add item button's two-pane "Add Line Item" window (F4 keeps the one-window lookup)
  const [indents, setIndents] = useState(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [minMargin, setMinMargin] = useState(0);                   // Global Settings PurSellVarPer
  const [attachments, setAttachments] = useState([]);
  const [tcsPct, setTcsPct] = useState('1');
  const [remarks, setRemarks] = useState('');
  const [notesOpen, setNotesOpen] = useState(true);
  const { confirm, dialog } = useConfirm();
  const [printDocNo, setPrintDocNo] = useState(null);
  const [toast, setToast] = useState(null);
  const [totalsOpen, setTotalsOpen] = useState(true);
  const fileInput = useRef(null);
  const pdfInput = useRef(null);
  const [importParsed, setImportParsed] = useState(null);   // the AI's reading of a supplier's PDF, shown in ImportPdfModal until applied
  const [importing, setImporting] = useState(null);   // the file name while the AI reads it (ImportProgress shows), else null
  const importRun = useRef(0);                         // bumped by Cancel: the answer of a cancelled read is thrown away
  const importFile = useRef(null);   // { file_name, data } of the applied PDF: attached to the bill once it is saved
  const importMaps = useRef([]);     // [{ supplier, description, item_code }] the user picked: remembered once the bill is saved
  // One key per bill, so a double-click on Save can't add the stock twice. Renewed for each new bill.
  const saveKey = useRef(newIdempotencyKey());
  const extrasBill = useBillExtras('TrnHdrPB', 'pb');
  const { ref: gridRef, onMouseDown: gridDown, onDoubleClick: gridDouble } = useResizableTable('purchase-bill');   // stretchable columns, remembered on this computer
  const tone = useColumnTone('TrnHdrPB');   // red = mandatory, blue = read-only, from the Doc Designer
  const live = useScreenFields('table:TrnHdrPB');
  const gridCols = useMemo(() => applyGridDefinition(GRID_COLS, live.screen, GRID_KEEP).filter(c => showTaxColumns || !TAX_COLS.has(c.id)), [live.screen, showTaxColumns]);
  /** Col of. */
  const colOf = (id) => gridCols.find(c => c.id === id);
  const head = useMemo(() => applyDefinition(HEADER_TYPED, live.screen), [live.screen]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  // How the designer wants a header box: caption, mandatory (a star), read-only, hidden (never for the boxes the bill needs).
  /** Head def. */
  const headDef = (key, extra = {}) => {
    const f = head.find(h => h.key === key) ?? { label: key };
    const values = ruleValues({ date: billDate, supplier, supplier_inv_no: invNo, supplier_inv_date: invDate, supplier_inv_value: invValue, purchase_type: purchaseType, remarks, ...extra });
    return {
      label: f.label,
      required: !!f.required || !!(f.mandatoryWhen && ruleHolds(f.mandatoryWhen, values)),
      hidden: !HEADER_KEEP.has(key) && (!!f.designerHidden || !!(f.hideWhen && ruleHolds(f.hideWhen, values))),
      locked: !!f.lockedAlways || !!(f.readonlyWhen && ruleHolds(f.readonlyWhen, values)),
    };
  };
  /** Head label. */
  const headLabel = (key, always = false) => { const d = headDef(key); return <>{d.label}{(always || d.required) && <span className="ml-0.5 text-red-600" aria-hidden="true">*</span>}</>; };
  /** Head tone. */
  const headTone = (key) => fieldTone(headDef(key).required, headDef(key).locked);

  // The rows with the designer's formula figures (amount, CGST, SGST) laid over them; the totals and the figure cells read these, the
  // inputs read the rows themselves.
  const priced = useMemo(() => {
    const asked = rows.map(r => ({ item_code: r.code, qty: r.qty, rate: r.rate, cases: 0, bottles: r.qty }));
    /** Item of. */
    const itemOf = (code) => { const it = STOCK_ITEMS[stockIndex(code)]; return it && { cgst_per: opening ? 0 : it.cgstPct, sgst_per: opening ? 0 : it.sgstPct, mrp: it.rate, bottles_per_case: it.bottlesPerCase }; };
    return formulaAmounts('purchase_bill', live.screen, asked, itemOf).map((f, i) => ({ ...rows[i], fAmount: f.amount, fCgst: f.cgst, fSgst: f.sgst }));
  }, [rows, live.screen, opening]);

  const selectedIndex = rows.findIndex(r => r.uid === selectedUid);
  const selectedRow = rows[selectedIndex];

  const totals = useMemo(() => {
    const filled = priced.filter(isFilled);
    const basic = filled.reduce((acc, r) => acc + amt(r), 0);
    const tcs = (basic * (Number(tcsPct) || 0)) / 100;
    const cgst = filled.reduce((acc, r) => acc + cgstOf(r), 0);
    const sgst = filled.reduce((acc, r) => acc + sgstOf(r), 0);
    const cess = filled.reduce((acc, r) => acc + pctOf(r, r.cessPct), 0);
    const compCess = filled.reduce((acc, r) => acc + r.compCess, 0);
    const beforeRound = basic + tcs + cgst + sgst + cess + compCess;
    const roundOff = Math.round(beforeRound) - beforeRound;
    const net = beforeRound + roundOff;
    const qty = filled.reduce((acc, r) => acc + r.qty, 0);
    return { basic, tcs, cgst, sgst, cess, compCess, roundOff, net, qty, items: filled.length };
  }, [priced, tcsPct]);

  const balance = (Number(invValue) || 0) - totals.net;
  // Global Settings PurchaseBill / CheckPBValue (frmTrnPBM.validFlds 2184-2191): only when Y must the bill's total equal the invoice value to save.
  const [checkPbValue, setCheckPbValue] = useState(true);
  const balanced = invValue !== '' && Math.abs(balance) < 0.005;
  // As in the desktop, items can only be entered once the supplier and the PB (invoice) value are in.
  // The bill date, supplier and supplier invoice no. / date are mandatory too.
  const billDate = docSettings.allow_edit_date ? pbDate : today();
  const ready = billDate !== '' && supplier.trim() !== '' && invNo.trim() !== '' && invDate !== '' && Number(invValue) > 0;
  // The exe (frmTrnPBM) lets the grid be edited in Add and Modify mode (vsfDet_BeforeEdit): only ADDING an item (F4) needs a balance, i.e. the invoice value
  // ("Please change the invoice value.... Balance is going negative/empty..."), and saving needs the balance to be nil (CheckPBValue). So the lines that are
  // already on the bill (Update Item Stock's draft, or a saved bill opened to change) can be edited at once, before the invoice value is typed.
  const gridEditable = ready || opening || !!editing;
  // On a bill being changed (the draft or a saved bill) the boxes show as boxes, so it is plain that they can be typed in.
  const boxed = (!view && (opening || !!editing)) ? 'border-stone-300 bg-white dark:border-[#3A3A3A] dark:bg-[#1A1A1A]' : '';
  /** Need first. */
  const needFirst = () => focusField(
    !billDate ? 'pb-date' : !supplier.trim() ? 'pb-supplier' : !invNo.trim() ? 'pb-inv-no' : !invDate ? 'pb-inv-date' : 'pb-inv-val');

  // Opening the screen puts the cursor on Bill date (or on Supplier when the date is locked by Global Settings).
  useEffect(() => {
    const t = window.setTimeout(() => focusField(docSettings.allow_edit_date ? 'pb-date' : 'pb-supplier'), 0);
    return () => window.clearTimeout(t);
  }, [docSettings.allow_edit_date]);

  useEffect(() => {
    getSettingValues().then(v => { setMinMargin(Number(v?.PurSellVarPer) || 0); if (v && 'CheckPBValue' in v) setCheckPbValue(String(v.CheckPBValue).toUpperCase() === 'Y'); }).catch(() => undefined);
  }, []);

  /** Select supplier. */
  const selectSupplier = (name) => {
    setSupplier(name);
    const match = suppliers.find(s => s.name.toLowerCase() === name.trim().toLowerCase());
    if (match) { setBillingAddress(match.address); setEditingAddress(false); }
  };

  // Suppliers come from Supplier Master (address, else city).
  useEffect(() => {
    getSuppliers()
      .then(list => setSuppliers(list.filter(x => x.active).map(x => ({
        name: x.name, address: [x.address, x.city].filter(Boolean).join(', '),
      }))))
      .catch(e => setToast({ kind: 'error', text: errorText(e) }));
  }, []);

  // "New" opens Supplier Master in a new tab, already on a blank record (the bill here stays as it is); coming back to this tab
  // reloads the supplier list so the new supplier can be picked.
  /** New supplier. */
  const newSupplier = () => { window.open('/supplier-master?new=1', '_blank'); };
  useEffect(() => {
    /** Reload. */
    const reload = () => { void getSuppliers().then(list => setSuppliers(list.filter(x => x.active).map(x => ({ name: x.name, address: [x.address, x.city].filter(Boolean).join(', ') })))).catch(() => undefined); };
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, []);

  // Update Item Stock hands over the stock sheet's items (nothing is saved yet): they become this bill's lines, the supplier is KSBCL, and the bill has
  // no GST or TCS and the OP number. The user enters the supplier invoice no., date and value; the bill saves when its total equals the invoice value.
  useEffect(() => {
    const draft = takeOpeningDraft();
    if (!draft) return;
    void loadStockItems().then(() => {
      const lines = draft.lines
        .map(l => ({ stock: STOCK_ITEMS.findIndex(i => i.code === l.item_code), qty: l.qty, rate: l.rate }))
        .filter(l => l.stock !== -1)
        .map(l => ({ ...stockRow(l.stock, l.qty), rate: l.rate, cgstPct: 0, sgstPct: 0 }));
      setOpening(true);
      setMode('New');
      setSupplier(draft.supplier);
      setRemarks(draft.remarks ?? '');
      setTcsPct('0');
      setRows(lines.length ? lines : [blankRow()]);
      setSelectedUid((lines[0] ?? blankRow()).uid);
      loadNextNo(true);
      setToast({ kind: 'ok', text: `${lines.length} item${lines.length === 1 ? '' : 's'} from Update Item Stock are on this bill. Enter the invoice no., date and value to save it.` });
    }).catch(e => setToast({ kind: 'error', text: errorText(e) }));
  }, [loadNextNo]);

  /** Update row. */
  const updateRow = (uid, patch) => setRows(rows.map(r => (r.uid === uid ? { ...r, ...patch } : r)));

  // Typing an item code or name that matches stock fills in the rest of the row.
  /** Set item. */
  const setItem = (uid, key, value) => {
    const term = value.trim().toLowerCase();
    const stock = STOCK_ITEMS.findIndex(item => item.active && (key === 'code' ? item.code.toLowerCase() === term : `${item.name} ${item.pkg}`.toLowerCase() === term));
    if (stock === -1) return updateRow(uid, { [key]: value, stock: null });
    const filled = stockRow(stock, 0);
    const current = rows.find(r => r.uid === uid);
    updateRow(uid, {
      stock, code: filled.code, name: filled.name, qoh: filled.qoh, rate: filled.rate, cgstPct: filled.cgstPct, sgstPct: filled.sgstPct,
      qty: current?.qty || 1,
    });
  };

  /** Number cell. */
  const numberCell = (row, key, label, extra = '') => (
    <input
      type="number" min={0} step={key === 'qty' ? 1 : 0.01} disabled={!gridEditable} readOnly={!!colOf(key)?.locked}
      value={row[key] || ''} placeholder="0"
      onChange={e => updateRow(row.uid, { [key]: Math.max(0, key === 'qty' ? Math.floor(Number(e.target.value)) || 0 : Number(e.target.value) || 0) })}
      className={cn(cell, 'text-right', boxed, extra)} aria-label={`${label} row ${rows.indexOf(row) + 1}`}
    />
  );

  /** Add rows. */
  const addRows = (count) => {
    const added = Array.from({ length: count }, blankRow);
    setRows([...rows, ...added]);
    setSelectedUid(added[0].uid);
    setAddMenuOpen(false);
  };

  // A row with an item on it asks first (as the desktop's "Item deletion" box does); a blank row goes without asking.
  /** Sure. */
  const sure = async (row) => !isFilled(row) || confirm(`Are you sure you want to delete the item '${row.name || row.code}'?`);

  /** Delete row by uid. */
  const deleteRowByUid = async (uid) => {
    const row = rows.find(r => r.uid === uid);
    if (row && !(await sure(row))) return;
    setRows(cur => { const next = cur.filter(r => r.uid !== uid); return next.length ? next : [blankRow()]; });
  };

  /** Delete row. */
  const deleteRow = async () => {
    if (!selectedRow || !(await sure(selectedRow))) return;
    const next = rows.filter(r => r.uid !== selectedUid);
    const safe = next.length ? next : [blankRow()];
    setRows(safe);
    setSelectedUid(safe[Math.min(selectedIndex, safe.length - 1)].uid);
  };

  /** Move row. */
  const moveRow = (direction) => {
    const target = selectedIndex + direction;
    if (selectedIndex === -1 || target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[selectedIndex], next[target]] = [next[target], next[selectedIndex]];
    setRows(next);
  };

  /** Copy row. */
  const copyRow = () => {
    if (!selectedRow) return;
    const copy = cloneRow(selectedRow);
    const next = [...rows];
    next.splice(selectedIndex + 1, 0, copy);
    setRows(next);
    setSelectedUid(copy.uid);
  };

  // Reload stock from the server, then copy each row's current QOH (and Item Master GST) into the grid.
  /** Refresh qoh. */
  const refreshQoh = async () => {
    if (!(await toastStore.defer('refresh', 'QOH will be refreshed from current stock when this closes.', 'Refresh cancelled.'))) return;
    loadStockItems()
      .then(items => {
        setRows(current => current.map(r => (r.stock === null ? r : {
          ...r, qoh: items[r.stock].clQty, cgstPct: items[r.stock].cgstPct, sgstPct: items[r.stock].sgstPct,
        })));
        setToast({ kind: 'ok', text: 'QOH refreshed from current stock.' });
      })
      .catch(e => setToast({ kind: 'error', text: errorText(e) }));
  };

  // Copy From: list saved Purchase Indents and load one's lines into this bill.
  /** Open copy from. */
  const openCopyFrom = () => {
    setIndents(null);
    getPurchaseIndents()
      .then(setIndents)
      .catch(e => { setToast({ kind: 'error', text: errorText(e) }); setIndents([]); });
  };

  /** Copy from indent. */
  const copyFromIndent = (indent) => {
    const kept = rows.filter(isFilled);
    const added = indent.lines
      .map(l => ({ stock: STOCK_ITEMS.findIndex(i => i.code === l.item_code), qty: l.qty, rate: l.rate }))
      .filter(l => l.stock !== -1)
      .map(l => ({ ...stockRow(l.stock, l.qty), rate: l.rate }));
    if (!added.length) return setToast({ kind: 'error', text: `Indent ${indent.doc_no} has no items to copy.` });
    setRows([...kept, ...added]);
    setSelectedUid(added[0].uid);
    setCopyOpen(false);
    setToast({ kind: 'ok', text: `Copied ${added.length} items from indent ${indent.doc_no}.` });
  };

  // Load reorder items (the desktop's getROLItems): every active liquor item whose stock is below its reorder level goes onto the bill,
  // for the reorder quantity (or what is needed to reach the level).
  /** Load reorder items. */
  const loadReorderItems = () => {
    const kept = rows.filter(isFilled);
    const have = new Set(kept.map(r => r.stock));
    const added = STOCK_ITEMS
      .map((it, stock) => ({ it, stock }))
      .filter(({ it, stock }) => it.active && it.cat !== 'Others' && it.rol > 0 && it.clQty < it.rol && !have.has(stock))
      .map(({ it, stock }) => stockRow(stock, it.roq > 0 ? it.roq : Math.ceil(it.rol - it.clQty)));
    if (!added.length) return setToast({ kind: 'ok', text: 'No item is below its reorder level.' });
    setRows([...kept, ...added]);
    setSelectedUid(added[0].uid);
    setToast({ kind: 'ok', text: `Added ${added.length} item${added.length === 1 ? '' : 's'} below the reorder level.` });
  };

  // The Add Item window's OK: the item with its total bottles and purchase rate goes into the selected empty row, or a new one.
  /** Add from lookup. */
  const addFromLookup = ({ stock, qty, rate }, keepOpen = false) => {
    const row = { ...stockRow(stock, qty), rate };
    let at = rows.length;
    if (selectedRow && !isFilled(selectedRow)) {
      at = selectedIndex;
      updateRow(selectedUid, { stock, code: row.code, name: row.name, qoh: row.qoh, rate, qty, cgstPct: row.cgstPct, sgstPct: row.sgstPct });
    } else {
      setRows([...rows, row]);
      setSelectedUid(row.uid);
    }
    if (keepOpen) return;   // "Add & next" in Add Line Item: the window stays for the next item
    setLookupOpen(false);
    setLineOpen(false);
    // Back to the grid, on the new row's quantity.
    setTimeout(() => {
      const box = document.querySelector(`[aria-label="PB Qty row ${at + 1}"]`);
      box?.focus();
      box?.select();
    }, 0);
  };

  // Import PDF: the backend's AI reads the supplier's bill; the user checks it in ImportPdfModal; Apply fills this bill (nothing is saved until Save).
  /** Pick pdf. */
  const pickPdf = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) return setToast({ kind: 'error', text: 'Choose a PDF file.' });
    if (file.size > 8 * 1024 * 1024) return setToast({ kind: 'error', text: 'The PDF is larger than 8 MB.' });
    if (!(await toastStore.defer('ok', `${file.name} will be read by AI when this closes.`, 'Import cancelled.'))) return;
    const run = ++importRun.current;
    setImporting(file.name);
    try {
      const data = await toBase64(file);
      const parsed = await parsePurchasePdf({ file_name: file.name, data });
      if (run !== importRun.current) return;   // cancelled while reading
      importFile.current = { file_name: file.name, data };
      setImportParsed(parsed);
    } catch (err) {
      if (run === importRun.current) setToast({ kind: 'error', text: errorText(err) });
    } finally {
      if (run === importRun.current) setImporting(null);
    }
  };
  /** Cancel import. */
  const cancelImport = () => { importRun.current += 1; setImporting(null); };

  /** Apply import. */
  const applyImport = ({ header, lines }) => {
    const added = lines
      .map(l => ({ ...l, stock: STOCK_ITEMS.findIndex(i => i.code === l.code) }))
      .filter(l => l.stock !== -1)
      .map(l => ({ ...stockRow(l.stock, l.qty), rate: l.rate || STOCK_ITEMS[l.stock].purchaseRate, from: l }));
    if (!added.length) return setToast({ kind: 'error', text: 'None of the picked items is in Item Master.' });
    if (header.supplier.name) selectSupplier(header.supplier.name);
    if (header.supplier_inv_no) setInvNo(header.supplier_inv_no);
    if (header.supplier_inv_date) setInvDate(header.supplier_inv_date);
    if (header.supplier_inv_value) setInvValue(String(header.supplier_inv_value));
    const basic = added.reduce((t, r) => t + r.qty * r.rate, 0);
    setTcsPct(header.tcs && basic ? String(Math.round((header.tcs / basic) * 10000) / 100) : '0');
    importMaps.current = added
      .filter(r => !r.from.manual && r.from.description && (r.from.code !== r.from.original || r.from.status !== 'auto'))   // the ones the user had to decide, not those already remembered
      .map(r => ({ supplier: header.supplier.code || '', description: r.from.description, item_code: r.code }));
    setRows([...rows.filter(isFilled), ...added.map(r => { const row = { ...r }; delete row.from; return row; })]);
    setSelectedUid(added[0].uid);
    setImportParsed(null);
    const cessNote = header.cess ? ` The bill shows cess ${money(header.cess)}: check Cess % on the items.` : '';
    setToast({ kind: 'ok', text: `${added.length} item${added.length === 1 ? '' : 's'} from the PDF are on this bill. Check them, then save.${cessNote}` });
  };

  /** Open lookup. */
  const openLookup = () => { if (ready) setLookupOpen(true); else needFirst(); };
  /** Open line item. */
  const openLineItem = () => { if (ready) setLineOpen(true); else needFirst(); };

  /** Reset bill. */
  const resetBill = (reloadNumber = true) => {
    importFile.current = null;
    importMaps.current = [];
    saveKey.current = newIdempotencyKey();
    extrasBill.refresh();
    setEditing(null);
    setPbDate(today());
    setOpening(false);
    setTcsPct('1');
    if (reloadNumber) loadNextNo(false);   // (back in View mode the bill's own number is shown instead)
    const fresh = blankRow();
    setSupplier('');
    setBillingAddress('');
    setEditingAddress(false);
    setInvNo('');
    setInvDate(today());
    setInvValue('');
    setPurchaseType(PURCHASE_TYPES[0]);
    setRows([fresh]);
    setSelectedUid(fresh.uid);
    setAttachments([]);
    setRemarks('');
  };

  // A saved bill goes onto the screen (to be looked at, or to be changed). False when one of its items is no longer in Item Master.
  /** Fill from doc. */
  const fillFromDoc = (doc) => {
    const lines = [];
    for (const l of doc.lines ?? []) {
      const stock = STOCK_ITEMS.findIndex(i => i.code === l.item_code);
      if (stock === -1) { setToast({ kind: 'error', text: `${doc.doc_no} has an item (${l.item_code}) that is no longer in Item Master, so it can't be shown here.` }); return false; }
      lines.push({ ...stockRow(stock, l.qty), rate: l.rate });
    }
    const basic = doc.totals?.basic ?? 0;
    const supplierRow = suppliers.find(s => s.code === doc.supplier || s.name === doc.supplier);
    saveKey.current = newIdempotencyKey();
    setOpening(/^\d{2}OP\d{5}$/.test(doc.doc_no));   // an opening bill stays GST-free
    setPbDate(doc.date);
    setSupplier(supplierRow?.name ?? doc.supplier ?? '');
    setBillingAddress(supplierRow?.address ?? '');
    setEditingAddress(false);
    setInvNo(doc.supplier_inv_no ?? '');
    setInvDate(doc.supplier_inv_date || doc.date);
    setInvValue(doc.supplier_inv_value ? String(doc.supplier_inv_value) : '');
    setPurchaseType(doc.purchase_type || PURCHASE_TYPES[0]);
    setRemarks(doc.remarks ?? '');
    setTcsPct(String(basic ? Math.round(((doc.totals?.tcs ?? 0) / basic) * 10000) / 100 : 0));
    setRows(lines.length ? lines : [blankRow()]);
    setSelectedUid((lines[0] ?? blankRow()).uid);
    extrasBill.load(doc.extras);
    setPbDisplay(doc.doc_no);
    return true;
  };

  // View mode: the bill (picked with the record buttons, the List window or after a save) is shown on the screen, read-only.
  /** Load for view. */
  const loadForView = (doc) => {
    if (!fillFromDoc(doc)) return;
    setEditing(null);
    setMode('View');
    setShownDoc(doc);
    lastDoc.current = doc;
  };
  // The History panel / record buttons hand over a bill: shown only while no bill is being entered or changed.
  /** Show saved. */
  const showSaved = (doc) => { if (modeRef.current === 'View') loadForView(doc); };

  // Back to View mode: the entry is cleared and the bill that was shown before (if any) is shown again.
  /** Back to view. */
  const backToView = (doc = lastDoc.current) => {
    resetBill(false);
    setMode('View');
    if (doc) loadForView(doc);
    else { setShownDoc(null); lastDoc.current = null; }
  };

  // New: a blank bill to enter (the bar shows only Save and Cancel).
  /** Start new. */
  const startNew = () => { resetBill(); setShownDoc(null); setMode('New'); };

  // Edit (the bar, or List → Edit Selected): the saved bill goes onto the screen to be changed. Saving sends PUT: the old bill's stock goes out, the changed bill comes in.
  /** Load for edit. */
  const loadForEdit = async (doc) => {
    if (!view && rows.some(isFilled) && !(await confirm(`Open ${doc.doc_no} for editing? The bill on the screen is cleared.`))) return;
    if (!fillFromDoc(doc)) return;
    lastDoc.current = doc;
    setEditing({ no: doc.doc_no });
    setMode('Edit');
    setToast({ kind: 'ok', text: `Editing purchase bill ${doc.doc_no}. Save changes updates it.` });
  };

  /** Stop editing. */
  const stopEditing = async () => {
    if (!(await confirm(`Stop editing ${editing.no}? Your changes are thrown away.`))) return;
    backToView();
  };

  /** Save bill. */
  const saveBill = async (andPrint = false) => {
    const filled = rows.filter(isFilled);
    if (!billDate) return setToast({ kind: 'error', text: 'Enter the bill date.' });
    if (!supplier.trim()) return setToast({ kind: 'error', text: 'Select a supplier.' });
    if (!invNo.trim() || !invDate) return setToast({ kind: 'error', text: 'Enter the supplier Inv No and Inv Date.' });
    if (!filled.length) return setToast({ kind: 'error', text: 'Add at least one item.' });
    if (filled.some(r => !r.qty || !r.rate)) return setToast({ kind: 'error', text: 'Every item needs a PB Qty and PB Rate.' });
    if (checkPbValue && !balanced) return setToast({ kind: 'error', text: `PB value differs from Inv Value by ₹ ${money(Math.abs(balance))}.` });
    if (filled.some(r => r.stock === null)) return setToast({ kind: 'error', text: 'Pick every item with Add Item so it has an item code.' });
    if (headDef('remarks').required && !remarks.trim()) return setToast({ kind: 'error', text: `Enter the ${headDef('remarks').label}.` });
    if (!extrasBill.check()) return setToast({ kind: 'error', text: 'Fill the additional details marked in red.' });
    // Waits for its popup (Cancel keeps the bill open). The bill is taken as it was when Save was pressed.
    const key = saveKey.current;
    const body = {
      date: editing || docSettings.allow_edit_date ? pbDate : today(), supplier, supplier_inv_no: invNo, supplier_inv_date: invDate, supplier_inv_value: Number(invValue) || 0,
      purchase_type: purchaseType, remarks, tcs: totals.tcs, cess: totals.cess + totals.compCess, ...(opening && !editing ? { opening: true } : {}),
      lines: filled.map(r => ({ item_code: r.code, bottles: r.qty, rate: r.rate })),
      ...(extrasBill.fields.length ? { extras: extrasBill.body() } : {}),
    };
    if (editing) {   // a saved bill changed in place: same number, stock follows
      const no = editing.no;
      if (!(await toastStore.defer('ok', `Purchase Bill ${no} (${filled.length} items) will be updated when this closes.`, 'Update cancelled. The bill is still open.'))) return;
      updatePurchaseBill(no, body).then(doc => {
        setToast({ kind: 'ok', text: `Purchase Bill ${doc.doc_no} updated — ${doc.totals.qty} bottles.` });
        loadStockItems().catch(() => undefined);
        backToView(doc);
        if (andPrint) setPrintDocNo(doc.doc_no);
      }).catch(e => setToast({ kind: 'error', text: errorText(e) }));
      return;
    }
    if (!(await toastStore.defer('ok', `Purchase Bill for ${supplier} (${filled.length} items) will be saved when this closes.`, 'Save cancelled. The bill is still open.'))) return;
    savePurchaseBill(body, key).then(doc => {
      if (importMaps.current.length) void savePurchaseImportMappings(importMaps.current).catch(() => undefined);
      if (importFile.current) {
        // Attaching needs the Edit right (and File Attachment on in Global Settings), which Import only guessed at: say so when it did not work.
        void uploadAttachment('purchase_bill', doc.doc_no, importFile.current)
          .catch(e => setToast({ kind: 'error', text: `Purchase Bill ${doc.doc_no} was saved, but the PDF could not be attached: ${errorText(e)}` }));
      }
      importMaps.current = [];
      importFile.current = null;
      const moved = purchaseType === 'Purchase Return' ? 'returned to the supplier' : 'added to stock';
      setToast({ kind: 'ok', text: `Purchase Bill ${doc.doc_no} saved — ${doc.totals.qty} bottles ${moved}.` });
      loadStockItems().catch(() => undefined);
      backToView(doc);
      // The Doc Designer's default print option decides (Global Settings is the fallback); F10 prints at once.
      afterSavePlan('purchase_bill', docSettings.after_save, andPrint).then(({ plan }) => {
        if (plan === 'dialog' || plan === 'direct') setPrintDocNo(doc.doc_no);
        else if (plan === 'ask') confirm(`Do you want to print Purchase Bill ${doc.doc_no}?`).then(ok => { if (ok) setPrintDocNo(doc.doc_no); });
      });
    }).catch(e => setToast({ kind: 'error', text: errorText(e) }));
  };

  /** Cancel bill. */
  const cancelBill = async () => {
    if (await confirm('Cancel this purchase bill? Unsaved entries will be cleared.')) backToView();
  };

  const totalRows = [
    ['Basic amount', totals.basic], ['TCS', totals.tcs], ['CGST', totals.cgst], ['SGST', totals.sgst],
    ['Cess', totals.cess], ['Comp. cess', totals.compCess], ['Round off', totals.roundOff],
  ];

  useShortcuts({
    'Mod+S': () => { if (!view) void saveBill(false); },
    F10: () => { if (!view) void saveBill(true); },
    F4: () => { if (!view) openLookup(); },
    F2: () => { if (!view) openLookup(); },
    'Alt+A': () => { if (view) return; if (ready) addRows(1); else needFirst(); },
    'Alt+X': () => { if (!view) void cancelBill(); },
  });

  const sep = <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />;

  return (
    <WithHistory kind="purchase_bill" title="purchase bills" onNew={startNew} onEdit={doc => void loadForEdit(doc)} navigate
      onView={showSaved} focusDoc={shownDoc?.doc_no ?? ''}
      onImport={editing ? undefined : () => pdfInput.current?.click()} importLabel={importing ? 'Reading PDF…' : 'Advance AI PDF Loader'} canImport={canDo('Purchase Bill', 'add') && !importing}
      mode={view ? 'View' : 'Edit'} onSave={() => void saveBill(false)} onSavePrint={() => void saveBill(true)} onCancel={() => void (editing ? stopEditing() : cancelBill())}>
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4" onKeyDown={e => enterMovesNext(e)}>
      {toast && <Toast kind={toast.kind} text={toast.text} />}
      {dialog}
      {opening && !editing && !view && (
        <div role="status" className="mb-3 rounded-xl border border-[#B08A45]/60 bg-[#B08A45]/10 px-4 py-2 text-xs font-semibold text-[#64283A] dark:text-[#D4A847]">
          Opening stock from Update Item Stock: nothing is saved yet. Change the quantities and rates in the boxes below as needed, then enter the supplier invoice no., date and value; the bill is saved when its total equals the invoice value, with the OP bill number and no GST.
        </div>
      )}
      {editing && !view && (
        <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B08A45]/60 bg-[#B08A45]/10 px-4 py-2 text-xs font-semibold text-[#64283A] dark:text-[#D4A847]">
          <span>Editing purchase bill {editing.no}: Save updates it in place (the old bill's stock goes out, then the changed bill comes in). Cancel goes back to the bill.</span>
        </div>
      )}

      {/* Document header */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className={pageTitle}>Purchase bill</h1>
            <span className={badge(view && shownDoc?.status === 'CANCELLED' ? 'danger' : 'accent')}>{view ? (shownDoc?.status === 'CANCELLED' ? 'Cancelled' : 'View') : editing ? 'Editing' : 'New'}</span>
          </div>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">PB <span className="font-mono font-medium text-stone-800 dark:text-stone-200">{pbDisplay}</span> · {totals.items} items · {totals.qty} bottles</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button onClick={() => setHeaderOpen(!headerOpen)} className={ghostButton} aria-expanded={headerOpen}>
            {headerOpen ? <ChevronsUp size={14} /> : <ChevronsDown size={14} />}{headerOpen ? 'Hide details' : 'Show details'}
          </button>
        </div>
      </div>
      {view && !shownDoc && (
        <p role="status" className="rounded-xl border border-line bg-subtle/60 px-4 py-3 text-xs text-stone-600 dark:text-stone-300">
          View mode. Press New to enter a purchase bill, or open a saved one with the record buttons, the List window or the History panel.
        </p>
      )}

      {/* Everything below is read-only in View mode (a disabled fieldset disables every box and button inside it). */}
      <fieldset disabled={view} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
      {headerOpen && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          {/* PB number, supplier, billing address */}
          <section aria-label="Bill details" className={`${panel} grid gap-4 p-5 sm:grid-cols-2`}>
            <div>
              <label className={labelClass} htmlFor="pb-no">{(view && shownDoc) || editing ? 'PB no.' : 'Next PB no.'}</label>
              <input id="pb-no" value={pbDisplay} readOnly disabled title="Given when the bill is saved" className={`${field} font-mono`} />
            </div>
            <div>
              <label className={cn(labelClass, headTone('date'))} htmlFor="pb-date">{headLabel('date', true)}</label>
              <DateInput id="pb-date" value={docSettings.allow_edit_date ? pbDate : today()} disabled={!docSettings.allow_edit_date || headDef('date').locked} onChange={e => setPbDate(e.target.value)} className={`${field} tabular-nums`} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pb-supplier" className={cn(labelClass, headTone('supplier'))}>{headLabel('supplier', true)}</label>
              <div className="flex gap-2">
                <input id="pb-supplier" list="pb-suppliers" readOnly={headDef('supplier').locked} value={supplier} onChange={e => selectSupplier(e.target.value)} placeholder="Select or type supplier" className={field} />
                <button onClick={newSupplier} className={secondaryButton} title="Add a new supplier in Supplier Master (opens in a new tab)"><UserPlus size={14} /><span className="hidden sm:inline">New</span></button>
              </div>
              <datalist id="pb-suppliers">{suppliers.map(s => <option key={s.name} value={s.name} />)}</datalist>
            </div>
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between">
                <span className={`${labelClass} mb-0`}>Billing address</span>
                <button onClick={() => setEditingAddress(!editingAddress)} className="text-xs font-medium text-accent-ink hover:underline">{editingAddress ? 'Done' : 'Change'}</button>
              </div>
              {editingAddress
                ? <textarea value={billingAddress} onChange={e => setBillingAddress(e.target.value)} rows={2} className={field} aria-label="Billing address" />
                : <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-300">{billingAddress || <span className="text-stone-400">—</span>}</p>}
            </div>
            {/* The desktop's green "PB Value [Balance to Enter]" box: what is still to be entered against the invoice value. */}
            <div role="status" className={`sm:col-span-2 rounded-md border px-4 py-2.5 text-center ${!ready ? 'border-stone-300 bg-stone-100 text-stone-600 dark:border-[#2A2A2A] dark:bg-[#1A1A1A] dark:text-stone-300' : balanced ? 'border-emerald-600 bg-emerald-500 text-white' : 'border-emerald-600 bg-[#33E01F] text-stone-900'}`}>
              <div className="text-xs font-bold">PB Value <span className="font-medium">[Balance to Enter]</span></div>
              <div className="flex items-center justify-center gap-2 text-2xl font-bold tabular-nums">
                {balanced && <CheckCircle2 size={20} />}
                {!ready ? <span className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle size={16} />Enter the invoice value first</span> : balanced ? '0.00 · matches the invoice' : `₹ ${money(balance)}`}
              </div>
              {ready && <div className="text-[11px] opacity-80">Bill total ₹ {money(totals.net)} of invoice value ₹ {money(Number(invValue))}</div>}
            </div>
          </section>

          {/* Supplier invoice + match status */}
          <section aria-label="Supplier invoice" className={`${panel} flex flex-col gap-4 p-5`}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pb-inv-no" className={cn(labelClass, headTone('supplier_inv_no'))}>{headLabel('supplier_inv_no', true)}</label>
                <input id="pb-inv-no" readOnly={headDef('supplier_inv_no').locked} value={invNo} onChange={e => setInvNo(e.target.value)} className={`${field} font-mono`} />
              </div>
              <div>
                <label htmlFor="pb-inv-date" className={cn(labelClass, headTone('supplier_inv_date'))}>{headLabel('supplier_inv_date', true)}</label>
                <DateInput id="pb-inv-date" readOnly={headDef('supplier_inv_date').locked} value={invDate} onChange={e => setInvDate(e.target.value)} className={`${field} tabular-nums`} />
              </div>
              <div>
                <label htmlFor="pb-inv-val" className={cn(labelClass, headTone('supplier_inv_value'))}>{headLabel('supplier_inv_value')}</label>
                <input id="pb-inv-val" type="number" min={0} step="0.01" readOnly={headDef('supplier_inv_value').locked} value={invValue} onChange={e => setInvValue(e.target.value)} className={`${field} text-right tabular-nums`} />
              </div>
              {!headDef('purchase_type').hidden && <div>
                <label htmlFor="pb-type" className={cn(labelClass, headTone('purchase_type'))}>{headLabel('purchase_type')}</label>
                <select id="pb-type" value={purchaseType} disabled={headDef('purchase_type').locked} onChange={e => setPurchaseType(e.target.value)} className={field}>
                  {[...new Set([...PURCHASE_TYPES, purchaseType])].map(t => <option key={t}>{t}</option>)}   {/* the desktop has other types too (Stock Transfer, ...) */}
                </select>
              </div>}
            </div>
            <p className="mt-auto text-[11px] text-stone-500">Items can be added once the bill date, supplier, supplier invoice no. / date and the invoice value are entered; the bill saves when its total equals the invoice value.</p>
          </section>
        </div>
      )}

      {/* Line items */}
      <section aria-label="Line items" className={`${panel} overflow-hidden`} onKeyDown={e => enterMovesNext(e, () => addRows(1))}>
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2">
          <button onClick={openLineItem} className={`${primaryButton} mr-2`}><PlusCircle size={14} />Add item</button>
          <div className="relative flex items-center">
            <button onClick={() => addRows(1)} className={iconButton} title="Add blank row (Alt+A)" aria-label="Add blank row"><PlusCircle size={16} /></button>
            <button ref={addMenuRef} onClick={() => setAddMenuOpen(!addMenuOpen)} className={`${iconButton} w-6`} aria-label="More add options" aria-expanded={addMenuOpen} aria-haspopup="menu"><ChevronDown size={14} /></button>
            <DropdownMenu anchorRef={addMenuRef} open={addMenuOpen} onClose={closeAddMenu} align="start" width={192}>
              <button role="menuitem" onClick={() => addRows(1)} className={menuItem}>Add single item</button>
              <button role="menuitem" onClick={() => addRows(5)} className={menuItem}>Add 5 blank rows</button>
              <button role="menuitem" onClick={() => { const kept = rows.filter(isFilled); setRows(kept.length ? kept : [blankRow()]); setAddMenuOpen(false); }} className={menuItem}>Remove blank rows</button>
            </DropdownMenu>
          </div>
          <button onClick={copyRow} className={iconButton} title="Duplicate selected row" aria-label="Duplicate selected row"><Copy size={16} /></button>
          <button onClick={deleteRow} className={`${iconButton} hover:!text-red-600`} title="Delete selected row" aria-label="Delete selected row"><XCircle size={16} /></button>
          {sep}
          <button onClick={() => moveRow(-1)} disabled={selectedIndex <= 0} className={iconButton} title="Move row up" aria-label="Move row up"><ArrowUpCircle size={16} /></button>
          <button onClick={() => moveRow(1)} disabled={selectedIndex === -1 || selectedIndex >= rows.length - 1} className={iconButton} title="Move row down" aria-label="Move row down"><ArrowDownCircle size={16} /></button>
          {sep}
          <button onClick={openLookup} className={iconButton} title="Item lookup (F4)" aria-label="Item lookup"><Search size={16} /></button>
          <button onClick={refreshQoh} className={iconButton} title="Refresh stock on hand" aria-label="Refresh stock on hand"><RefreshCw size={16} /></button>
          <button onClick={() => setShowTaxColumns(!showTaxColumns)} className={`${iconButton} ${showTaxColumns ? '' : '!text-accent'}`} title={showTaxColumns ? 'Hide tax columns' : 'Show tax columns'} aria-label="Toggle tax columns" aria-pressed={!showTaxColumns}><Settings2 size={16} /></button>
          <button onClick={() => fileInput.current?.click()} className={`${iconButton} relative`} title="Attach supplier invoice" aria-label="Attach supplier invoice">
            <Paperclip size={16} />
            {attachments.length > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-accent px-1 text-[9px] font-semibold text-white">{attachments.length}</span>}
          </button>
          <input ref={fileInput} type="file" multiple hidden onChange={e => setAttachments([...attachments, ...Array.from(e.target.files ?? []).map(f => f.name)])} />
          <input ref={pdfInput} type="file" accept="application/pdf,.pdf" hidden onChange={pickPdf} />
          {sep}
          {docSettings.allow_copy_from && <button onClick={() => { setCopyOpen(true); openCopyFrom(); }} className={ghostButton} title="Copy lines from a Purchase Indent"><FileInput size={14} />Copy from indent</button>}
          <button onClick={loadReorderItems} className={ghostButton} title="Add the items that are below their reorder level">Load reorder items</button>
          <span className="ml-auto rounded bg-yellow-200 px-2 py-0.5 text-[11px] font-semibold text-red-700">
            {ready ? 'Press F4 to Add Single Item' : 'Enter the bill date, supplier, invoice no. and the PB (invoice) value to add items'}
          </span>
          <span className="pr-1 text-xs tabular-nums text-stone-500">{totals.items} items · {totals.qty} qty</span>
        </div>
        <div className="min-h-[400px] overflow-x-auto">
          <table ref={gridRef} onMouseDown={gridDown} onDoubleClick={gridDouble} className={`${GRID_OUTLINE} w-full min-w-[1520px] text-xs`}>
            <thead className={tableHead}>
              <tr>
                {gridCols.map(({ id, caption, code, width }) => <th key={id} className={cn(`${headCell} ${width}`, code && tone(code))}>{caption}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft tabular-nums">
              {rows.map((row, i) => {
                const pr = priced[i] ?? row;   // the row with its formula figures
                /** Text. */
                const text = (v, extra = '') => <td className={`px-2 py-1 text-right ${extra}`}>{isFilled(row) ? v : ''}</td>;
                const grey = 'text-stone-600 dark:text-stone-300';
                // One cell per column, in the order the grid shows them (gridCols).
                const cells = {
                  no: <td className="whitespace-nowrap py-1 pl-2 pr-2 text-stone-400"><span className="inline-flex items-center gap-1">
                    <button tabIndex={-1} onClick={e => { e.stopPropagation(); deleteRowByUid(row.uid); }} className={`${iconButton} h-7 w-7 hover:!text-red-600`} aria-label={`Delete row ${i + 1}`} title="Delete this row"><Trash2 size={14} /></button>{i + 1}</span></td>,
                  code: <td className="px-1 py-1"><input list="pb-codes" disabled={!gridEditable} value={row.code} onChange={e => setItem(row.uid, 'code', e.target.value)} className={cn(cell, 'font-mono', boxed)} aria-label={`Item code row ${i + 1}`} /></td>,
                  name: <td className="px-1 py-1"><input list="pb-names" disabled={!ready} value={row.name} onChange={e => setItem(row.uid, 'name', e.target.value)} className={`${cell} font-medium text-stone-900 dark:text-stone-50`} aria-label={`Item name row ${i + 1}`} /></td>,
                  qoh: <td className="px-2 py-1 text-right text-stone-500">{isFilled(row) ? row.qoh : ''}</td>,
                  qty: <td className="px-1 py-1">{numberCell(row, 'qty', 'PB Qty', 'font-semibold')}</td>,
                  rate: <td className="px-1 py-1">{numberCell(row, 'rate', 'PB Rate')}</td>,
                  amount: text(money(amt(pr)), 'font-semibold text-stone-900 dark:text-stone-50'),
                  cgstPct: <td className={`px-2 py-1 text-right tabular-nums ${grey}`} title="From Item Master">{isFilled(row) ? row.cgstPct : ''}</td>,
                  cgst: text(money(cgstOf(pr)), grey),
                  sgstPct: <td className={`px-2 py-1 text-right tabular-nums ${grey}`} title="From Item Master">{isFilled(row) ? row.sgstPct : ''}</td>,
                  sgst: text(money(sgstOf(pr)), grey),
                  cessPct: <td className="px-1 py-1">{numberCell(row, 'cessPct', 'CESS %')}</td>,
                  cess: text(money(pctOf(pr, row.cessPct)), grey),
                  compCess: <td className="px-1 py-1">{numberCell(row, 'compCess', 'Comp.Cess')}</td>,
                  gst: text(money(cgstOf(pr) + sgstOf(pr)), grey),
                  net: text(money(amt(pr) + cgstOf(pr) + sgstOf(pr) + pctOf(pr, row.cessPct) + row.compCess), 'font-semibold text-stone-900 dark:text-stone-50'),
                  mrp: <td className={`py-1 pl-2 pr-4 text-right ${grey}`} title="From Item Master">{row.stock !== null ? money(STOCK_ITEMS[row.stock].rate) : ''}</td>,
                };
                return (
                  <tr key={row.uid} onClick={() => setSelectedUid(row.uid)} onFocus={() => setSelectedUid(row.uid)} aria-selected={row.uid === selectedUid} className={`transition-colors ${row.uid === selectedUid ? 'bg-accent-soft' : 'hover:bg-subtle/70'}`}>
                    {gridCols.map(({ id }) => <Fragment key={id}>{cells[id]}</Fragment>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <datalist id="pb-codes">{sellable().map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</datalist>
          <datalist id="pb-names">{sellable().map(item => <option key={item.code} value={`${item.name} ${item.pkg}`} />)}</datalist>
        </div>
        <div className={`${infoBar} rounded-none border-t border-line`}>
          <Info size={14} className="shrink-0 text-stone-400" />
          {selectedRow && isFilled(selectedRow)
            ? `Row ${selectedIndex + 1}: ${selectedRow.name} · stock ${selectedRow.qoh} → ${selectedRow.qoh + selectedRow.qty} after this bill`
            : `Selected row is empty. Pick an item code or name.${attachments.length ? ` Attached: ${attachments.join(', ')}` : ''}`}
        </div>
      </section>

      {/* Remarks + totals */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Remarks" className={`${panel} self-end p-4`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className={sectionTitle}>Notes</h2>
            <button onClick={() => setNotesOpen(!notesOpen)} className={iconButton} aria-expanded={notesOpen} aria-label={notesOpen ? 'Collapse notes' : 'Expand notes'}>{notesOpen ? <ChevronsUp size={16} /> : <ChevronsDown size={16} />}</button>
          </div>
          {notesOpen && (
            <div className="space-y-4">
              <div>
                <div className={labelClass}>Amount in words</div>
                <p className="text-xs italic text-stone-700 dark:text-stone-300">{numberToWords(totals.net)}</p>
              </div>
              {!headDef('remarks').hidden && <div>
                <label htmlFor="pb-remarks" className={cn(labelClass, headTone('remarks'))}>{headLabel('remarks')}</label>
                <textarea id="pb-remarks" readOnly={headDef('remarks').locked} value={remarks} onChange={e => setRemarks(e.target.value)} rows={3} placeholder="Notes for this purchase bill" className={field} />
              </div>}
            </div>
          )}
          <BillExtras bill={extrasBill} idPrefix="pb" />
        </section>

        <section aria-label="Totals" className={`${panel} p-4 text-xs`}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className={sectionTitle}>Totals</h2>
            <button onClick={() => setTotalsOpen(!totalsOpen)} className={iconButton} aria-expanded={totalsOpen} aria-label={totalsOpen ? 'Collapse totals' : 'Expand totals'}>{totalsOpen ? <ChevronsUp size={16} /> : <ChevronsDown size={16} />}</button>
          </div>
          {totalsOpen && (
            <dl className="space-y-1.5 tabular-nums">
              {totalRows.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <dt className="text-stone-500 dark:text-stone-400">
                    {label === 'TCS'
                      ? <span className="flex items-center gap-1.5">TCS @ <input type="number" min={0} step="0.1" value={tcsPct} onChange={e => setTcsPct(e.target.value)} className={`${field} w-16 px-2 py-1 text-right`} aria-label="TCS percent" /> %</span>
                      : label}
                  </dt>
                  <dd className={value ? 'text-stone-800 dark:text-stone-200' : 'text-stone-400'}>{money(value)}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-line pt-2">
            <span className="text-sm font-medium text-stone-700 dark:text-stone-200">Net amount</span>
            <span className="text-2xl font-semibold tracking-tight tabular-nums text-stone-900 dark:text-stone-50">₹ {money(totals.net)}</span>
          </div>
          <p className="mt-1.5 text-[11px] text-stone-500">TCS on liquor purchases u/s 206C(1).</p>
        </section>
      </div>
      </fieldset>

      {lineOpen && (
        <AddLineItemModal items={sellable().filter(i => i.cat !== 'Others')} minMarginPct={minMargin} onAdd={addFromLookup} onClose={() => setLineOpen(false)} />
      )}
      {lookupOpen && (
        <ItemLookupModal items={sellable().filter(i => i.cat !== 'Others')} minMarginPct={minMargin} onAdd={addFromLookup} onClose={() => setLookupOpen(false)} />
      )}
      {importing && <ImportProgress fileName={importing} onCancel={cancelImport} />}
      {importParsed && <ImportPdfModal parsed={importParsed} items={sellable().filter(i => i.cat !== 'Others')} onApply={applyImport} onClose={() => setImportParsed(null)} />}
      {copyOpen && <CopyFromModal indents={indents} onCopy={copyFromIndent} onClose={() => setCopyOpen(false)} />}
      {printDocNo && <PrintDialog kind="purchase_bill" docNo={printDocNo} title={`Print Purchase Bill (${printDocNo})`} onClose={() => setPrintDocNo(null)} />}
    </div>
    </WithHistory>
  );
}

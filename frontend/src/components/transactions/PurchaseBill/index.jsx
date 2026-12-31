// Purchase Bill (legacy frmTrnPB): receive stock from a supplier.
//
// Supplier invoice no/date/value, cases/bottles grid, GST/Cess/TCS, amount in words, Copy From a
// Purchase Indent, and a link to add a supplier. Saves with POST /transactions/purchase-bill, which adds stock on
// the backend (store.move_stock). Items come from the live catalogue (data/stockData.js); CGST/SGST
// are the Item Master rates (the backend applies those), so they are shown read-only.
// Keyboard: Enter moves to the next field (Shift+Enter back); on the grid's last field it adds a row.
// F4 (or F2) opens "Add Item Into Purchase Bill" (liquor items only: search, ↑↓, Enter picks, then Cases / Loose Bottles,
// F12 or OK adds; the cursor goes to its PB Qty) · Alt+A add row · ⌘/Ctrl+S save · Alt+X cancel the bill.
// Items can only be entered once the supplier and the invoice (PB) value are in, as in the desktop.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConfirm } from '../../common/ConfirmDialog';
import PrintDialog from '../../print/PrintDialog';
import { afterSavePlan } from '../../../lib/printing';
import { fieldTone } from '../../../lib/styles';
import Toast from '../../common/Toast';
import { toastStore } from '../../common/toastStore';
import BillHeader from './BillHeader';
import BillLines from './BillLines';
import BillTotalsPanel from './BillTotalsPanel';
import { useBillRows } from './useBillRows';
import { useSuppliers } from './useSuppliers';
import SupplierPicker from './SupplierPicker';
import { lineFields } from '../../../lib/lineExtras';
import { totalRowsOf } from './billTotalRows';
import { cn } from '../../../lib/utils';
import { useBillExtras } from '../useBillExtras';
import { useScreenFields } from '../../../hooks/useScreenFields';
import { applyDefinition, ruleHolds, ruleValues } from '../../../lib/designerFields';
import { canDo, errorText, getNextNumber, getPurchaseIndents, getSettingValues, newIdempotencyKey, savePurchaseBill, savePurchaseImportMappings, updatePurchaseBill, uploadAttachment, } from '../../../lib/api';
import { loadStockItems, sellable, STOCK_ITEMS, useStockItems } from '../../../data/stockData';
import { takeOpeningDraft } from '../../../lib/billDraft';
import { blankRow, isFilled, money, PURCHASE_TYPES, savedPct, stockRow, today } from './purchaseBillData';
import ImportFlow from './ImportFlow';
import { AddLineItemModal, CopyFromModal, ItemLookupModal } from './PurchaseBillModals';
import { useDocSettings } from '../../../lib/docSettings';
import { enterMovesNext, focusField, useShortcuts } from '../../../lib/keys';
import WithHistory from '../DocHistoryPanel';
import { HEADER_KEEP, HEADER_TYPED, OPTIONAL_HEADS, NOT_AN_EXTRA } from './purchaseBillConfig';
import { billBody, billProblem } from './purchaseBillChecks';
import { useBillTotals } from './useBillTotals';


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
  const [supplier, setSupplier] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [editingAddress, setEditingAddress] = useState(false);
  const [invNo, setInvNo] = useState('');
  const [invDate, setInvDate] = useState(today);
  const [invValue, setInvValue] = useState('');
  const [purchaseType, setPurchaseType] = useState(PURCHASE_TYPES[0]);
  const [headerOpen, setHeaderOpen] = useState(true);
  const [pickSupplier, setPickSupplier] = useState(null);   // the Select Supplier window: null shut, else what was typed to open it
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lineOpen, setLineOpen] = useState(false);   // the Add item button's two-pane "Add Line Item" window (F4 keeps the one-window lookup)
  const [indents, setIndents] = useState(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [minMargin, setMinMargin] = useState(0);                   // Global Settings PurSellVarPer
  const [attachments, setAttachments] = useState([]);
  const [tcsAmt, setTcsAmt] = useState('0'), [otherAmt, setOtherAmt] = useState('0');   // TCS and Other Amount, 0 by default
  const [remarks, setRemarks] = useState('');
  const { confirm, dialog } = useConfirm();
  const [toast, setToast] = useState(null);
  const lines = useBillRows({ confirm, setToast });
  const suppliers = useSuppliers(setToast);
  const { rows, setRows, setSelectedUid } = lines;
  const [printDocNo, setPrintDocNo] = useState(null);
  const [totalsOpen, setTotalsOpen] = useState(true);
  // Import PDF (ImportFlow.jsx); applyImport below fills the bill from the reading. These two refs are read by save and reset.
  const importFile = useRef(null);   // { file_name, data } of the applied PDF: attached to the bill once it is saved
  const importMaps = useRef([]);     // [{ supplier, description, item_code }] the user picked: remembered once the bill is saved
  const [flowOpen, setFlowOpen] = useState(false);   // the Import PDF popup (ImportFlow) is open
  // One key per bill, so a double-click on Save can't add the stock twice. Renewed for each new bill.
  const saveKey = useRef(newIdempotencyKey());
  const extrasBill = useBillExtras('TrnHdrPB', 'pb', NOT_AN_EXTRA);
  const live = useScreenFields('table:TrnHdrPB');
  const added = useMemo(() => lineFields(live.screen), [live.screen]);   // columns the designer added to the bill's lines (TrnDtlPB)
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
      required: !OPTIONAL_HEADS.has(key) && (!!f.required || !!(f.mandatoryWhen && ruleHolds(f.mandatoryWhen, values))),
      hidden: !HEADER_KEEP.has(key) && (!!f.designerHidden || !!(f.hideWhen && ruleHolds(f.hideWhen, values))),
      locked: !!f.lockedAlways || !!(f.readonlyWhen && ruleHolds(f.readonlyWhen, values)),
    };
  };
  /** Head label. */
  const headLabel = (key, always = false) => { const d = headDef(key); return <>{d.label}{(always || d.required) && <span className="ml-0.5 text-red-600" aria-hidden="true">*</span>}</>; };
  /** Head tone. */
  const headTone = (key) => fieldTone(headDef(key).required, headDef(key).locked);
  const headBox = { def: headDef, label: headLabel, tone: headTone };

  // Derived figures and readiness of the bill (useBillTotals.js).
  const { priced, totals, balance, balanced, billDate, ready, gridEditable, boxed } = useBillTotals({
    rows, screen: live.screen, opening, editing, view, tcsAmt, otherAmt, invValue, supplier, pbDate, allowEditDate: docSettings.allow_edit_date,
  });

  // Global Settings PurchaseBill / CheckPBValue (frmTrnPBM.validFlds 2184-2191): only when Y must the bill's total equal the invoice value to save.
  const [checkPbValue, setCheckPbValue] = useState(true);
  /** Need first. */
  const needFirst = () => {
    const id = !billDate ? 'pb-date' : !supplier.trim() ? 'pb-supplier' : 'pb-inv-val';
    if (id !== 'pb-inv-val') return focusField(id);
    setHeaderOpen(true);   // the invoice value sits in the details
    window.setTimeout(() => focusField(id), 0);
  };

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

  /** The window's pick: the supplier goes on the bill and the cursor moves to the invoice boxes. */
  const supplierPicked = (picked) => {
    selectSupplier(picked.name);
    setPickSupplier(null);
    window.setTimeout(() => focusField(document.getElementById('pb-inv-no') ? 'pb-inv-no' : 'pb-inv-val'), 0);
  };

  // "New" opens Supplier Master in a new tab, already on a blank record (the bill here stays as it is).
  /** New supplier. */
  const newSupplier = () => { window.open('/supplier-master?new=1', '_blank'); };

  // Update Item Stock hands over the stock sheet's items (nothing is saved yet): they become this bill's lines, the supplier is KSBCL, and the bill has
  // no GST or TCS and the OP number. The user enters the supplier invoice no., date and value; the bill saves when its total equals the invoice value.
  useEffect(() => {
    const draft = takeOpeningDraft();
    if (!draft) return;
    void loadStockItems().then(() => {
      const lines = draft.lines
        .map(l => ({ stock: STOCK_ITEMS.findIndex(i => i.code === l.item_code), qty: l.qty, rate: l.rate }))
        .filter(l => l.stock !== -1)
        .map(l => ({ ...stockRow(l.stock, l.qty), rate: l.rate, cgstPct: 0, sgstPct: 0, cessPct: 0, cessRate: 0 }));
      setOpening(true);
      setMode('New');
      setSupplier(draft.supplier);
      setRemarks(draft.remarks ?? '');
      setTcsAmt('0'); setOtherAmt('0');
      setRows(lines.length ? lines : [blankRow()]);
      setSelectedUid((lines[0] ?? blankRow()).uid);
      loadNextNo(true);
      setToast({ kind: 'ok', text: `${lines.length} item${lines.length === 1 ? '' : 's'} from Update Item Stock are on this bill. Enter the invoice no., date and value to save it.` });
    }).catch(e => setToast({ kind: 'error', text: errorText(e) }));
  }, [loadNextNo, setRows, setSelectedUid]);

  // Copy From: list saved Purchase Indents and load one's lines into this bill.
  /** Open copy from. */
  const openCopyFrom = () => {
    setIndents(null);
    getPurchaseIndents()
      .then(setIndents)
      .catch(e => { setToast({ kind: 'error', text: errorText(e) }); setIndents([]); });
  };

  /** Copy from indent. */
  const copyFromIndent = (indent) => { if (lines.copyFromIndent(indent)) setCopyOpen(false); };

  // The Add Item window's OK: the item with its total bottles and purchase rate goes into the selected empty row, or a new one.
  /** Add from lookup. */
  const addFromLookup = (picked, keepOpen = false) => {
    const at = lines.putItem(picked);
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

  // Import PDF: the backend's AI reads the supplier's bill; the user checks it in ImportFlow; Apply fills this bill (nothing is saved until Save).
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
    setTcsAmt(header.tcs ? String(header.tcs) : '0');
    importMaps.current = added
      .filter(r => !r.from.manual && r.from.description && (r.from.code !== r.from.original || r.from.status !== 'auto'))   // the ones the user had to decide, not those already remembered
      .map(r => ({ supplier: header.supplier.code || '', description: r.from.description, item_code: r.code }));
    setRows([...rows.filter(isFilled), ...added.map(r => { const row = { ...r }; delete row.from; return row; })]);
    setSelectedUid(added[0].uid);
    setFlowOpen(false);
    const cessNote = header.cess ? ` The bill shows cess ${money(header.cess)}: check Cess % on the items.` : '';
    setToast({ kind: 'ok', text: `${added.length} item${added.length === 1 ? '' : 's'} from the PDF are on this bill. Check them, then save.${cessNote}` });
  };

  /** Open lookup. */
  const openLookup = () => { if (ready) { setHeaderOpen(false); setLookupOpen(true); } else needFirst(); };
  /** Open line item. */
  const openLineItem = () => { if (ready) { setHeaderOpen(false); setLineOpen(true); } else needFirst(); };

  /** Reset bill. */
  const resetBill = (reloadNumber = true) => {
    importFile.current = null;
    importMaps.current = [];
    saveKey.current = newIdempotencyKey();
    extrasBill.refresh(); setHeaderOpen(true);
    setEditing(null);
    setPbDate(today());
    setOpening(false);
    setTcsAmt('0'); setOtherAmt('0');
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
      const row = stockRow(stock, l.qty);
      lines.push({ ...row, rate: l.rate, extras: l.extras, cgstPct: savedPct(l.cgst_per, l.cgst, l.amount, row.cgstPct), sgstPct: savedPct(l.sgst_per, l.sgst, l.amount, row.sgstPct), cessPct: l.cess_per ?? row.cessPct, cessRate: l.cess_rate ?? row.cessRate });
    }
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
    setTcsAmt(String(doc.totals?.tcs ?? 0)); setOtherAmt(String(doc.totals?.other ?? 0));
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
    let extrasWrong = false;   // a red box in the details, which may be folded away
    const problem = billProblem({
      filled, billDate, supplier, checkPbValue, balanced, balance, remarks,
      remarksRequired: headDef('remarks').required, remarksLabel: headDef('remarks').label,
      checkExtras: () => { const ok = extrasBill.check(); extrasWrong = !ok; return ok; }, lineCols: added,
    });
    if (problem) {
      // Open the details only when the mistake is in them; a mistake in the lines leaves the screen as it is.
      const inDetails = extrasWrong || (headDef('remarks').required && !remarks.trim() && problem === `Enter the ${headDef('remarks').label}.`);
      if (!headerOpen && inDetails) { setHeaderOpen(true); if (extrasWrong) window.setTimeout(() => extrasBill.check(), 0); }
      return setToast({ kind: 'error', text: problem });
    }
    // Waits for its popup (Cancel keeps the bill open). The bill is taken as it was when Save was pressed.
    const key = saveKey.current;
    const body = billBody({
      filled, editing, allowEditDate: docSettings.allow_edit_date, pbDate, today, supplier, invNo, invDate, invValue, purchaseType, remarks, totals, opening, lineCols: added,
      extras: extrasBill.fields.length ? extrasBill.body() : undefined,
    });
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
      // The Doc Designer's default print option decides (Global Settings is the fallback).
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

  const totalRows = totalRowsOf(live.screen, totals);

  useShortcuts({
    'Mod+S': () => { if (!view) void saveBill(false); },
    F4: () => { if (!view) openLookup(); },
    F2: () => { if (!view) openLookup(); },
    'Alt+A': () => { if (view) return; if (ready) lines.addRows(1); else needFirst(); },
    'Alt+X': () => { if (!view) void cancelBill(); },
  });

  return (
    <WithHistory fit kind="purchase_bill" title="purchase bills" onNew={startNew} onEdit={doc => void loadForEdit(doc)} navigate
      onView={showSaved} focusDoc={shownDoc?.doc_no ?? ''}
      onImport={editing ? undefined : () => setFlowOpen(true)} canImport={canDo('Purchase Bill', 'add')}
      mode={view ? 'View' : 'Edit'} onSave={() => void saveBill(false)} onCancel={() => void (editing ? stopEditing() : cancelBill())}>
    <div className="mx-auto flex max-w-[1600px] flex-col gap-3 lg:h-full lg:min-h-0" onKeyDown={e => enterMovesNext(e)}>
      {toast && <Toast kind={toast.kind} text={toast.text} />}
      {dialog}
      {opening && !editing && !view && (
        <div role="status" className="rounded-xl border border-[#B08A45]/60 bg-[#B08A45]/10 px-4 py-1.5 text-xs font-semibold text-[#64283A] dark:text-[#D4A847]">
          Opening stock from Update Item Stock: nothing is saved yet. Change the quantities and rates in the boxes below as needed, then enter the supplier invoice no., date and value; the bill is saved when its total equals the invoice value, with the OP bill number and no GST.
        </div>
      )}
      {editing && !view && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B08A45]/60 bg-[#B08A45]/10 px-4 py-1.5 text-xs font-semibold text-[#64283A] dark:text-[#D4A847]">
          <span>Editing purchase bill {editing.no}: Save updates it in place (the old bill's stock goes out, then the changed bill comes in). Cancel goes back to the bill.</span>
        </div>
      )}

      <BillHeader view={view} shownDoc={shownDoc} editing={editing} pbDisplay={pbDisplay} open={headerOpen} onToggle={() => setHeaderOpen(!headerOpen)}
        head={headBox} screen={live.screen} bill={extrasBill} allowEditDate={docSettings.allow_edit_date} pbDate={pbDate} setPbDate={setPbDate}
        supplier={supplier} suppliers={suppliers} onSupplier={selectSupplier} onPickSupplier={setPickSupplier} onNewSupplier={newSupplier}
        billingAddress={billingAddress} setBillingAddress={setBillingAddress} editingAddress={editingAddress} setEditingAddress={setEditingAddress}
        remarks={remarks} setRemarks={setRemarks}
        invoice={{ invNo, setInvNo, invDate, setInvDate, invValue, setInvValue, purchaseType, setPurchaseType }}
        pbValue={{ ready, balanced, balance, net: totals.net, invValue }} />

      {/* Line items on the left, totals on the right. Read-only in View mode (a disabled fieldset disables everything inside it). */}
      <div className={cn('grid grid-cols-1 gap-3 lg:min-h-[280px] lg:flex-1 lg:grid-rows-[minmax(0,1fr)]', totalsOpen ? 'lg:grid-cols-[minmax(0,1fr)_330px]' : 'lg:grid-cols-[minmax(0,1fr)_auto]')}>
        <fieldset disabled={view} className="m-0 flex min-h-0 min-w-0 flex-col border-0 p-0">
          <BillLines opening={opening} lines={lines} screen={live.screen} added={added} priced={priced} totals={totals} gridEditable={gridEditable} boxed={boxed} ready={ready}
            note={view && !shownDoc ? 'View mode. Press New to enter a purchase bill, or open a saved one with the record buttons, the List window or the History panel.' : ''}
            allowCopyFrom={docSettings.allow_copy_from} onAddItem={openLineItem} onLookup={openLookup} onCopyFrom={() => { setCopyOpen(true); openCopyFrom(); }}
            attachments={attachments} setAttachments={setAttachments} />
        </fieldset>
        <BillTotalsPanel open={totalsOpen} onToggle={() => setTotalsOpen(!totalsOpen)} disabled={view} rows={totalRows} net={totals.net}
          tcsAmt={tcsAmt} setTcsAmt={setTcsAmt} otherAmt={otherAmt} setOtherAmt={setOtherAmt} screen={live.screen} bill={extrasBill} />
      </div>

      {pickSupplier !== null && <SupplierPicker suppliers={suppliers} seed={pickSupplier} onPick={supplierPicked} onClose={() => setPickSupplier(null)} />}
      {lineOpen && (
        <AddLineItemModal items={sellable().filter(i => i.cat !== 'Others')} minMarginPct={minMargin} onAdd={addFromLookup} onClose={() => setLineOpen(false)} />
      )}
      {lookupOpen && (
        <ItemLookupModal items={sellable().filter(i => i.cat !== 'Others')} minMarginPct={minMargin} onAdd={addFromLookup} onClose={() => setLookupOpen(false)} />
      )}
      {flowOpen && <ImportFlow items={sellable().filter(i => i.cat !== 'Others')} onApply={applyImport} onFileRead={(file) => { importFile.current = file; }} onClose={() => setFlowOpen(false)} />}
      {copyOpen && <CopyFromModal indents={indents} onCopy={copyFromIndent} onClose={() => setCopyOpen(false)} />}
      {printDocNo && <PrintDialog kind="purchase_bill" docNo={printDocNo} title={`Print Purchase Bill (${printDocNo})`} onClose={() => setPrintDocNo(null)} />}
    </div>
    </WithHistory>
  );
}

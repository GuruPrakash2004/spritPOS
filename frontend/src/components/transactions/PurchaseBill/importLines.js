// Pure helpers of the Import PDF review window (ImportReview.jsx): the state of each line, the linked editing of its numbers, the counts and
// the checks before Apply. A line holds what the bill said (description, size, CBs, Btls, rate for CB, amount) and what will go onto the bill
// (item code, qty in bottles, rate per bottle). Lines added by hand (manual) have no bill text.

/** Round. */
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
/** N0. */
const n0 = (v) => Number(v) || 0;

let nextId = 1;

// A line as it starts out: the chosen item (if any), what the bill said, and the quantity / rate it will go onto the bill with.
/** Initial lines. */
export const initialLines = (parsed) => parsed.lines.map((l, index) => ({
  id: nextId++, manual: false, sl_no: l.sl_no || index + 1, description: l.description, pack_ml: l.pack_ml, bpcBill: l.bottles_per_case || 0,
  candidates: l.match.candidates, code: l.match.status === 'none' ? '' : l.match.item_code, original: l.match.status === 'none' ? '' : l.match.item_code,
  status: l.match.status, checked: false, skip: false,
  cbs: l.cases, btls: l.bottles, rateCb: l.rate_per_case, amount: l.amount, aroed: l.aroed, qty: l.qty, rate: l.rate,
}));

// A line the user adds by hand (the review table's "Add item"): no bill text, no suggestions; the user picks the item and types the numbers.
/** Manual line. */
export const manualLine = (lines) => ({
  id: nextId++, manual: true, sl_no: lines.reduce((m, l) => Math.max(m, l.sl_no || 0), 0) + 1, description: '', pack_ml: 0, bpcBill: 0, candidates: [],
  code: '', original: '', status: 'none', checked: false, skip: false, cbs: 0, btls: 0, rateCb: 0, amount: 0, aroed: 0, qty: 0, rate: 0,
});

// Bottles to a case: the chosen item's (Item Master), else what the bill's item name says ("750MLx12Btls"), else 0 (unknown).
/** Bpc of. */
export const bpcOf = (line, itemBpc) => Number(itemBpc) || Number(line.bpcBill) || 0;

// Edit one number of a line and work out the others that follow from it. The rate per bottle and the quantity in bottles are what goes on the bill:
//   CBs / Btls  -> qty = CBs x bottles per case + Btls;            amount = qty x rate
//   qty         -> CBs and Btls are split back out of it;          amount = qty x rate
//   rate / btl  -> rate for CB = rate x bottles per case;          amount = qty x rate
//   rate for CB -> rate / btl = rate for CB / bottles per case;    amount = qty x rate
//   amount      -> rate / btl = amount / qty;                      rate for CB follows
// Size and AROED are only stored. `bpc` = bottles per case (see bpcOf).
/** Edit line. */
export function editLine(line, field, value, bpc) {
  const v = value === '' ? 0 : Math.max(0, n0(value));
  const l = { ...line };
  /** Money. */
  const money = () => { l.amount = round(l.qty * l.rate, 2); };
  switch (field) {
    case 'cbs': case 'btls':
      l[field] = Math.floor(v);
      l.qty = l.cbs * bpc + l.btls;
      money();
      break;
    case 'qty':
      l.qty = Math.floor(v);
      if (bpc) { l.cbs = Math.floor(l.qty / bpc); l.btls = l.qty % bpc; } else { l.cbs = 0; l.btls = l.qty; }
      money();
      break;
    case 'rate':
      l.rate = v;
      l.rateCb = round(v * bpc, 2);
      money();
      break;
    case 'rateCb':
      l.rateCb = v;
      l.rate = bpc ? round(v / bpc, 4) : l.rate;
      money();
      break;
    case 'amount':
      l.amount = v;
      if (l.qty > 0) { l.rate = round(v / l.qty, 4); l.rateCb = round(l.rate * bpc, 2); }
      break;
    default:
      l[field] = value;
  }
  return l;
}

// The status of a line as the user sees it now:
//   'none' no item (failed to match) · 'auto' matched with confidence · 'suggest' an item is chosen but only as a guess, not yet confirmed
//   'checked' the user picked the item or confirmed the guess.
/** Line status. */
export const lineStatus = (l) => {
  if (!l.code) return 'none';
  if (l.checked) return 'checked';
  return l.code === l.original && l.status === 'auto' ? 'auto' : 'suggest';
};

// The counts above the table. `onBill` = the bill's own lines; `added` = lines added by hand; `matched` = lines (not skipped) with an item, of which
// `toCheck` are still a guess nobody confirmed; `failed` = lines (not skipped) with no item; `skipped` = lines left out.
/** Import counts. */
export const importCounts = (lines) => {
  const live = lines.filter(l => !l.skip);
  const matched = live.filter(l => l.code);
  return {
    onBill: lines.filter(l => !l.manual).length, added: lines.filter(l => l.manual).length, matched: matched.length,
    toCheck: matched.filter(l => lineStatus(l) === 'suggest').length, failed: live.length - matched.length, skipped: lines.length - live.length,
  };
};

// What can be applied: every line not skipped has an item and a quantity. Returns an error text (naming the line) or ''.
/** Import problem. */
export const importProblem = (lines) => {
  const live = lines.filter(l => !l.skip);
  if (!live.length) return 'Every line is skipped.';
  const noItem = live.filter(l => !l.code);
  if (noItem.length) return `Pick an item for S.No ${noItem.map(l => l.sl_no).slice(0, 6).join(', ')}${noItem.length > 6 ? '…' : ''}, or skip ${noItem.length === 1 ? 'it' : 'them'}.`;
  const noQty = live.find(l => !(Number(l.qty) > 0));
  if (noQty) return `S.No ${noQty.sl_no} needs a quantity.`;
  return '';
};

const VERB_SECONDS = 3;
// What the server does with the PDF, in order; the line moves through them while it waits (the server reports no steps, so this is a rhythm, not progress).
export const VERBS = ['Reading the bill', 'Finding the item lines', 'Checking pack sizes and rates', 'Matching with Item Master', 'Adding up the totals'];

/** Verb at. */
export const verbAt = (seconds) => VERBS[Math.floor(seconds / VERB_SECONDS) % VERBS.length];

// The arithmetic check of a reading (before the user edits it): the lines' amounts plus TCS and cess against the invoice value.
// { ok: true | false | null (no invoice value on the bill), diff }; a gap of up to 1% (at least 1 rupee) counts as OK.
/** Doc check. */
export const docCheck = (parsed) => {
  const value = n0(parsed.header.supplier_inv_value);
  const sum = parsed.lines.reduce((t, l) => t + n0(l.amount), 0) + n0(parsed.header.tcs) + n0(parsed.header.cess);
  if (!value) return { ok: null, diff: 0 };
  const diff = round(value - sum, 2);
  return { ok: Math.abs(diff) <= Math.max(1, value * 0.01), diff };
};

// The reading as rows for Excel: one row per bill line, the header repeated on each.
/** Export rows. */
export const exportRows = (parsed) => parsed.lines.map(l => ({
  Supplier: parsed.header.supplier.name || parsed.header.supplier_name_on_bill, 'Invoice no.': parsed.header.supplier_inv_no, 'Invoice date': parsed.header.supplier_inv_date,
  'S.No': l.sl_no, Item: l.description, 'Size (ml)': l.pack_ml, CBs: l.cases, Btls: l.bottles, 'Rate for CB': l.rate_per_case, Amount: l.amount, AROED: l.aroed,
  'Matched item': l.match.item_code, Quantity: l.qty, 'Rate per btl': l.rate,
}));

// Why the AI account can't be used yet ('' when it can). `balance` is GET /purchase-import/balance; unknown (still loading) is not a problem.
/** Balance problem. */
export const balanceProblem = (balance) => {
  if (!balance) return '';
  if (balance.configured === false) return 'The AI key is not set up: enter it in Global Settings → Other Settings → AI.';
  if (balance.remaining !== null && balance.remaining !== undefined && balance.remaining <= 0) return 'The AI account has no balance left. Add credit at OpenRouter, then try again.';
  return '';
};

// An amount in US dollars (as OpenRouter bills) shown in rupees at the shop's rate: "₹165.00".
/** Rupees. */
export const rupees = (usd, rate) => `₹${(Number(usd) * (Number(rate) || 0)).toFixed(2)}`;

// The header fields the user may type over in the Header info table, and whether each is a number.
export const EDITABLE_HEADER = { supplier_inv_no: false, supplier_inv_date: false, supplier_inv_value: true, supplier_gstin_on_bill: false, taxable: true, cgst: true, sgst: true, igst: true, tcs: true, cess: true };

/** The reading with the header fields the user typed over (`edits`: key -> text as typed) applied; numbers are read from the text. */
export const withHeaderEdits = (parsed, edits) => {
  const header = { ...parsed.header };
  for (const [key, text] of Object.entries(edits || {})) {
    if (!(key in EDITABLE_HEADER)) continue;
    header[key] = EDITABLE_HEADER[key] ? n0(text) : text;
  }
  return { ...parsed, header };
};

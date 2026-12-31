/**
 * Backend calls for sign, in, masters. Part of lib/api.js; import from there.
 */
import { API_BASE, qs, request, requestRaw } from './core';

// ═══ The backend's functions ═════════════════════════════════════════════════════════════════════════
// One function per backend endpoint (backend/app/main.py and app/routers/*). Screens import these and never build
// a URL themselves. The response types are at the end of this file.


// ─── Sign-in, session and Database setup (routers/auth.py, routers/setup.py) ───────────────────────

/** Login. */
export const login = (body) => request('/auth/login', { method: 'POST', body });
/** Get me. */
export const getMe = () => request('/auth/me');
/** Change password. */
export const changePassword = (body) =>
  request('/auth/change-password', { method: 'POST', body });
/** The server's RSA public key every password is encrypted with (lib/secureField.js). */
export const getTransportKey = () => request('/auth/transport-key');
/** Password rules and "Remember me" for the sign-in page (public). */
export const getPublicLoginSettings = () => request('/auth/login-settings');

/** Get setup status. */
export const getSetupStatus = () => request('/setup/status');
/** The connection settings in use (no password), to fill the Database settings form. */
 
export const getSetupCurrent = () => request('/setup/current');
/** Where the .rpt print formats are read from (RPT_FOLDER), and what is in that folder. Same access as the database settings. */
export const getRptFolder = () => request('/setup/rpt-folder');
/** Save the .rpt folder on the server (blank = the default, backend/Rpts); it is used at once. */
export const saveRptFolder = (folder) => request('/setup/rpt-folder', { method: 'POST', body: { folder } });
/** The printer all direct prints use on the server (blank = each document's own), and the printers the server can see. */
export const getPrintPrinter = () => request('/setup/print-printer');
/** Save print printer. */
export const savePrintPrinter = (printer) => request('/setup/print-printer', { method: 'POST', body: { printer } });
/** Connect a shared printer (\\computer\printer) for the Windows user the server runs as; answers like getPrintPrinter(). */
export const addSharedPrinter = (share) => request('/setup/print-printer/add', { method: 'POST', body: { share } });
/** The e-mail (SMTP) settings (no password: only whether one is saved), saved, and a connection test (nothing is sent). */
export const getSmtp = () => request('/setup/smtp');
/** Save smtp. */
export const saveSmtp = (body) => request('/setup/smtp', { method: 'POST', body });
/** Test smtp. */
export const testSmtp = (body) => request('/setup/smtp/test', { method: 'POST', body });
// A master's code inside a URL path. Any character may be in a code: "/" can't travel in a path (the server reads %2F as a slash before routing),
// so "~" becomes "~7E" and "/" becomes "~2F" first (backend app/codeseg.py gives it back); the rest is ordinary URL-encoding.
/** Seg. */
export const seg = (code) => encodeURIComponent(String(code).replace(/~/g, '~7E').replace(/[/]/g, '~2F'));
/** Every SQL Server instance found (any version). `host` limits it to one server. */
export const getSetupInstances = (host = '') => request(`/setup/instances${host ? `?host=${encodeURIComponent(host)}` : ''}`);
/** Try the login on every instance of one server and list each one's databases. */
export const setupScan = (body) => request('/setup/scan', { method: 'POST', body });
/** Setup test. */
export const setupTest = (body) =>
  request('/setup/test', { method: 'POST', body });
/** Setup connect. */
export const setupConnect = (body) =>
  request('/setup/connect', { method: 'POST', body });
/** Create admin. */
export const createAdmin = (body) =>
  request('/setup/admin', { method: 'POST', body });


// ─── Masters (routers/masters.py) ──────────────────────────────────────────────────────────────────

/** Every row of a master: `path` is the master's route, e.g. 'items', 'sales-counters'. */
export const listMaster = (path) => request(`/masters/${path}`);
/** Create master. */
export const createMaster = (path, body) => request(`/masters/${path}`, { method: 'POST', body });
/** Update master. */
export const updateMaster = (path, code, body) =>
  request(`/masters/${path}/${seg(code)}`, { method: 'PUT', body });
/** Delete master. */
export const deleteMaster = (path, code) => request(`/masters/${path}/${seg(code)}`, { method: 'DELETE' });

/** Get items. */
export const getItems = () => listMaster('items');
/** Get brands. */
export const getBrands = () => listMaster('brands');
/** Get item groups. */
export const getItemGroups = () => listMaster('item-groups');
/** Get customers. */
export const getCustomers = () => listMaster('customers');
/** Get suppliers. */
export const getSuppliers = () => listMaster('suppliers');
/** Get sales counters. */
export const getSalesCounters = () => listMaster('sales-counters');
/** Get ledgers. */
export const getLedgers = () => listMaster('ledgers');
/** Get sales persons. */
export const getSalesPersons = () => request('/sales-persons');
// Item Master options (frmMstItem): items with a similar code, the Items-DataLink Problem list,
// Update Item Master Fields (field list, load rows, import) and Update Item Rates.
/** Get similar masters. */
export const getSimilarMasters = (path, code, exclude = '') => request(`/masters/${path}/similar${qs({ code, exclude })}`);   // -> [{ code, name }]
/** Get invalid items. */
export const getInvalidItems = () => request('/masters/items/invalid');   // -> { columns, rows, note }
/** Get bulk field defs. */
export const getBulkFieldDefs = () => request('/masters/items/bulk-fields');   // -> [{ code, datatype }]
/** Load bulk fields. */
export const loadBulkFields = (body) => request('/masters/items/bulk-fields/load', { method: 'POST', body });   // -> { columns, rows }
/** Import bulk fields. */
export const importBulkFields = (rows) => request('/masters/items/bulk-fields/import', { method: 'POST', body: { rows } });   // -> { updated }
/** Recalculate item rates. */
export const recalculateItemRates = () => request('/masters/items/recalculate-rates', { method: 'POST' });   // -> { fields, message }
// Arrange Group Slno / Arrange Pkg Slno: [{ id, slno, code, litres? }] and the new order (the IDs in order).
/** Get master order. */
export const getMasterOrder = (path, sort = '') => request(`/masters/${path}/order${qs({ sort })}`);
/** Save master order. */
export const saveMasterOrder = (path, ids) => request(`/masters/${path}/order`, { method: 'POST', body: { ids } });
// Import Item Data From Excel: POST the sheet's rows. { dryRun: true } only checks them -> { rows: [{ error }] } (one per row); otherwise
// -> { added, duplicates }. `key` makes a repeated send of the same sheet a no-op.
/** Import items. */
export const importItems = (body, { dryRun = false, overwrite = false, key } = {}) =>
  request(`/masters/items/import${qs({ dry_run: dryRun ? 'true' : '', overwrite: overwrite ? 'true' : '' })}`, { method: 'POST', body, idempotencyKey: key });
/** Bulk update items. */
export const bulkUpdateItems = (body) =>
  request('/masters/items/bulk-update', { method: 'POST', body });
/** Update price list. */
export const updatePriceList = (body) => request('/masters/items/price-list', { method: 'POST', body });
// The Item Rate Columns of Price List Maintenance (the Item Master's numeric designer fields): [{ key, caption, typed }].
/** Get rate columns. */
export const getRateColumns = () => request('/masters/items/rate-columns');
// Update to DB: [{ item_code, values: { <column key>: new value } }] the new rates themselves -> { items, changed }.
/** Set item rates. */
export const setItemRates = (rows) => request('/masters/items/price-set', { method: 'POST', body: { rows } });

/** Get company. */
export const getCompany = () => request('/masters/company');
/** Save company. */
export const saveCompany = (body) => request('/masters/company', { method: 'PUT', body });
/** The dates offered for a new financial year (a year after the last one). */
/** Company Master: BACKUP DATABASE into the folder set in Global Settings (runs in the background; poll the status). */
export const startBackup = () => request('/utilities/backup', { method: 'POST', body: {} });
/** Get backup status. */
export const getBackupStatus = () => request('/utilities/backup');
/** Update dashboard link. */
export const updateDashboardLink = (link) => request('/masters/company/dashboard-link', { method: 'PUT', body: { link } });
/** A customer's or supplier's contact persons / addresses / alert messages / notes (`kind`: contacts, addresses, alerts, activities). */
export const getPartyRecords = (party, code, kind) => request(`/masters/${party}/${seg(code)}/${kind}`);
/** Save party records. */
export const savePartyRecords = (party, code, kind, rows) => request(`/masters/${party}/${seg(code)}/${kind}`, { method: 'PUT', body: { rows } });
/** Customer / Supplier Vs Item: the exe's item pick list (active, authorised items, one line per unit) and the items attached per party code. */
export const searchPartyItems = (party, q) => request(`/masters/party-item-search/${party}${qs({ q })}`);
/** Get party item counts. */
export const getPartyItemCounts = (party) => request(`/masters/party-item-counts/${party}`);
/** Add party note. */
export const addPartyNote = (party, code, note) => request(`/masters/${party}/${seg(code)}/activities`, { method: 'POST', body: { rows: [{ Notes: note }] } });
/** Get next fin year. */
export const getNextFinYear = () => request('/masters/company/fin-years/next');
/** Create fin year. */
export const createFinYear = (body) => request('/masters/company/fin-years', { method: 'POST', body });
/** Activate fin year. */
export const activateFinYear = (start) => request(`/masters/company/fin-years/${start}/activate`, { method: 'PUT' });   // makes that year the active one; returns the company profile
/** Remove fin year. */
export const removeFinYear =(start) => request(`/masters/company/fin-years/${start}`, { method: 'DELETE' });
// Stock carry forward into a year: the previous year's closing stock becomes its opening stock (Administrator).
// Preview: {from_year, to_year, items, lines, qty, value}; carry forward body {admin_password} (encrypted for "admin"): {from_year, to_year, lines, items, qty}.
/** Preview stock carry forward. */
export const previewStockCarryForward = (start) => request(`/masters/company/fin-years/${start}/carry-forward`);
/** Carry forward stock. */
export const carryForwardStock = (start, body) => request(`/masters/company/fin-years/${start}/carry-forward`, { method: 'POST', body });
/** Get company hours. */
export const getCompanyHours = () => request('/company/hours');

// Company Master's pictures and documents (routers/company_files.py).
/** List company files. */
export const listCompanyFiles = (kind) => request(`/company/files${qs({ kind })}`);
/** Upload company file. */
export const uploadCompanyFile = (body) => request('/company/files', { method: 'POST', body });
/** Update company file. */
export const updateCompanyFile = (id, body) => request(`/company/files/${id}`, { method: 'PUT', body });
/** Delete company file. */
export const deleteCompanyFile = (id) => request(`/company/files/${id}`, { method: 'DELETE' });
/** Where a company file's content is served, for <img src> and links (the browser can't send the token there). */
export const companyFileUrl = (id, download = false) => `${API_BASE}/company/files/${id}/content${download ? '?download=true' : ''}`;


// ─── Documents (routers/transactions.py) ───────────────────────────────────────────────────────────

/** The number the next document of a kind will most likely get (a preview; the backend numbers on save). */
export const getNextNumber = (kind, counter) => request(`/transactions/next-number${qs({ kind, counter })}`);

/** Sales invoice path. */
const salesInvoicePath = (docNo) => `/transactions/sales-invoice/${docNo}`;
// Quick Selection (the desktop's MstQuickSelItems): named sets of item codes. { sets: [{ name, codes: [...] }] }
/** Get quick selections. */
export const getQuickSelections = () => request('/quick-selection');
/** Save quick selection. */
export const saveQuickSelection = (name, codes) => request(`/quick-selection/${encodeURIComponent(name)}`, { method: 'PUT', body: { codes } });
/** Delete quick selection. */
export const deleteQuickSelection = (name) => request(`/quick-selection/${encodeURIComponent(name)}`, { method: 'DELETE' });
// PDF Generator: the chosen documents as one ZIP of PDFs (a Blob).
/** Download bulk pdf. */
export const downloadBulkPdf = async (kind, docNos, option = '') => (await requestRaw('/print/bulk-pdf', { method: 'POST', body: { kind, doc_nos: docNos, option } })).blob();
// Desktop rights (Admin Master): the shop's MstUserRights / MstRoleRights. Overview -> { by, owners:[{id,name,detail}], menu:[{id,caption,type}], flags }.
/** Get desktop rights overview. */
export const getDesktopRightsOverview = () => request('/admin/desktop-rights');
/** Get desktop rights. */
export const getDesktopRights = (ownerId) => request(`/admin/desktop-rights/${ownerId}`);
/** Save desktop rights. */
export const saveDesktopRights = (ownerId, rows) => request(`/admin/desktop-rights/${ownerId}`, { method: 'PUT', body: { rows } });
// File Attachment on masters (master = the /masters path, e.g. 'items'): files kept by the web server.
/** List attachments. */
export const listAttachments = (master, code) => request(`/attachments/${master}${qs({ code })}`);
/** Upload attachment. */
export const uploadAttachment = (master, code, body) => request(`/attachments/${master}${qs({ code })}`, { method: 'POST', body });
/** Delete attachment. */
export const deleteAttachment = (master, id) => request(`/attachments/${master}/${id}`, { method: 'DELETE' });
/** Fetch attachment. */
export const fetchAttachment = async (master, id, download = false) => (await requestRaw(`/attachments/${master}/${id}/content${qs({ download: download || undefined })}`)).blob();
// SMS (UtlMsgSettings / TrnSMS): providers + whether the shop has SMS on, sent history, and sending.
/** Get sms providers. */
export const getSmsProviders = () => request('/sms/providers');
/** Get sms history. */
export const getSmsHistory = (from, to) => request(`/sms/history${qs({ from, to })}`);
// Admin Master → Login Settings, the desktop's own settings (UtlMisc): { available, policy, rules, never_expires, expiry_days, min_*, login_required, user_based }.
/** Get desktop login settings. */
export const getDesktopLoginSettings = () => request('/admin/desktop-login-settings');
/** Save desktop login settings. */
export const saveDesktopLoginSettings = (body) => request('/admin/desktop-login-settings', { method: 'PUT', body });
// Global Settings → User Manual: the PDFs kept in backend/user_manuals/ ({ id, title, file_name, size, updated }) and one as a Blob.
/** List manuals. */
export const listManuals = () => request('/user-manual');
/** Upload manual. */
export const uploadManual = (body) => request('/user-manual', { method: 'POST', body });   // { file_name, data (base64) } → Administrator only; same name = replace
/** Delete manual. */
export const deleteManual = (id) => request(`/user-manual/${encodeURIComponent(id)}`, { method: 'DELETE' });   // Administrator only; removes the PDF from the server
/** Fetch manual. */
export const fetchManual = async (id, download = false) => (await requestRaw(`/user-manual/${encodeURIComponent(id)}/file${qs({ download: download || undefined })}`)).blob();
// Utilities → Key Generation (the vendor's tool): { available } and { reg_no, key } ("-" when the Reg. No. has no key). Administrator only.
/** Get key generator available. */
export const getKeyGeneratorAvailable = () => request('/utilities/key-generator/available');
/** Get licence key. */
export const getLicenceKey = (regNo) => request(`/utilities/key-generator${qs({ reg_no: regNo })}`);
// Global Settings → Other Settings → Invoice Settings (frmUtlInvNumberFmt; UtlGSettings 'Invoice' rows and UtlMisc), Administrator only:
// { prefix: ''|'M'|'D', counter_reset, months: [12 letters], format: [15 cells], f12, ctrl_f12, alt_f12 (Save | Save and Print | Save and Preview | ''),
//   sms: { on_sales, on_cancel, on_delete, sales_value, sales_msg, cancel_msg, delete_msg }, update_rate, sms_available, sample: { prefix, counter, ... } }
/** Get invoice keys. */
export const getInvoiceKeys = () => request('/transactions/invoice-keys');   // { f12, ctrl_f12, alt_f12 }: 'S' save, 'SP' save and print, 'SPP' save and preview
/** Get invoice settings. */
export const getInvoiceSettings = () => request('/utilities/invoice-settings');
/** Save invoice settings. */
export const saveInvoiceSettings = (body) => request('/utilities/invoice-settings', { method: 'PUT', body });
// Global Settings → Other Settings → Delete Linkage Updation (UtlDeletion, Administrator only). A rule row: { table, column, display, caption }.
/** Get linkage tables. */
export const getLinkageTables = () => request('/utilities/delete-linkage/tables');
/** Get linkage columns. */
export const getLinkageColumns = (table) => request(`/utilities/delete-linkage/columns${qs({ table })}`);
/** Get linkage groups. */
export const getLinkageGroups = () => request('/utilities/delete-linkage/groups');   // [{ table, name }]
/** Get linkage group. */
export const getLinkageGroup = (table) => request(`/utilities/delete-linkage/group${qs({ table })}`);   // { table, doc_name, doc_field, rows }
/** Search linkage. */
export const searchLinkage = (table, field) => request('/utilities/delete-linkage/search', { method: 'POST', body: { table, field } });
/** Save linkage group. */
export const saveLinkageGroup = (table, body) => request(`/utilities/delete-linkage/group${qs({ table })}`, { method: 'PUT', body });   // body: { doc_name, doc_field, rows }
/** Delete linkage group. */
export const deleteLinkageGroup = (table) => request(`/utilities/delete-linkage/group${qs({ table })}`, { method: 'DELETE' });
/** Send sms. */
export const sendSms = (body) => request('/sms/send', { method: 'POST', body });
// SMS settings (Administrator): the providers with their URLs and the invoice SMS settings (UtlMsgSettings / UtlMisc).
/** Get sms provider rows. */
export const getSmsProviderRows = () => request('/sms/settings/providers');
/** Save sms provider. */
export const saveSmsProvider = (id, body) => (id ? request(`/sms/settings/providers/${id}`, { method: 'PUT', body }) : request('/sms/settings/providers', { method: 'POST', body }));
/** Delete sms provider. */
export const deleteSmsProvider = (id) => request(`/sms/settings/providers/${id}`, { method: 'DELETE' });
/** Test sms provider. */
export const testSmsProvider = (id, mobile) => request(`/sms/settings/providers/${id}/test`, { method: 'POST', body: { mobile } });
/** Get sms invoice settings. */
export const getSmsInvoiceSettings = () => request('/sms/settings/invoice');
/** Save sms invoice settings. */
export const saveSmsInvoiceSettings = (body) => request('/sms/settings/invoice', { method: 'PUT', body });
// The note and coin values of the cash count (UtlDenom): { values: ['500', …] }.
/** Get denomination config. */
export const getDenominationConfig = () => request('/transactions/denominations/config');
// Item templates (MstItemTemp, the desktop's F6 Load Template): the same shape as the quick selections.
/** Get item templates. */
export const getItemTemplates = () => request('/item-templates');
/** Save item template. */
export const saveItemTemplate = (name, codes) => request(`/item-templates/${encodeURIComponent(name)}`, { method: 'PUT', body: { codes } });
/** Delete item template. */
export const deleteItemTemplate = (name) => request(`/item-templates/${encodeURIComponent(name)}`, { method: 'DELETE' });
/** List sales invoices. */
export const listSalesInvoices =(status, from_date, to_date) => request(`/transactions/sales-invoice${qs({ status, from_date, to_date })}`);
// The footer's Total Bills / Sales (App.jsx) listens for this and reloads after a bill is saved, changed or cancelled.
/** Bills changed. */
const billsChanged = (result) => { try { window.dispatchEvent(new Event('vlqms:bills-changed')); } catch { /* no window (tests) */ } return result; };
/** Save sales invoice. */
export const saveSalesInvoice = (body, idempotencyKey) =>
  request('/transactions/sales-invoice', { method: 'POST', body, idempotencyKey }).then(billsChanged);
/** Reprint sales invoice. */
export const reprintSalesInvoice = (docNo) => request(`${salesInvoicePath(docNo)}/reprint`);
/** Cancel sales invoice. */
export const cancelSalesInvoice = (docNo, remarks) =>
  request(`${salesInvoicePath(docNo)}/cancel`, { method: 'POST', body: { remarks } }).then(billsChanged);
/** Cancel a saved purchase bill, indent, sales return or stock deduction (the exe's deleteDoc, CANCELLED): its stock effect is taken back and it is marked cancelled. */
const CANCEL_PATHS = { closing_stock: 'closing-stock', expense: 'expense', purchase_bill: 'purchase-bill', purchase_indent: 'purchase-indent', sales_return: 'sales-return', stock_deduction: 'stock-deduction' };
/** Cancel saved document. */
export const cancelSavedDocument = (kind, docNo) => request(`/transactions/${CANCEL_PATHS[kind]}/${docNo}/cancel`, { method: 'POST' }).then(billsChanged);
/** Delete saved sales invoice. */
export const deleteSavedSalesInvoice = (docNo) =>
  request(`${salesInvoicePath(docNo)}/delete`, { method: 'POST' }).then(billsChanged);
/** Remove a held bill (recalling it deletes the hold). */
export const deleteSalesInvoice = (docNo) => request(salesInvoicePath(docNo), { method: 'DELETE' });

/** The documents of one kind (sales_invoice, purchase_bill, purchase_indent, sales_return, stock_deduction, expense, closing_stock). */
export const getSalesInvoice = (docNo) => request(`/transactions/sales-invoice/${docNo}`);   // one saved bill, whole (as the screen edits it)
/** List documents. */
export const listDocuments =(kind, params = {}) => request(`/transactions/${kind.replaceAll('_', '-')}${qs(params)}`);

/** The desktop's List window fields for Purchase Bill: `{ columns, defaults, rows: { billNo: values } }`. */
export const getPurchaseBillListFields = (params) => request(`/transactions/list-fields/purchase-bill${qs(params)}`);
/** Get purchase indents. */
export const getPurchaseIndents = (from_date, to_date) => request(`/transactions/purchase-indent${qs({ from_date, to_date })}`);
/** List purchase bills. */
export const listPurchaseBills = (from_date, to_date) => request(`/transactions/purchase-bill${qs({ from_date, to_date })}`);
/** Change a saved sales invoice / purchase bill in place (same number); the body is the one a new bill takes. */
export const updateSalesInvoice = (docNo, body) => request(`/transactions/sales-invoice/${docNo}`, { method: 'PUT', body }).then(billsChanged);
/** Update purchase bill. */
export const updatePurchaseBill = (docNo, body) => request(`/transactions/purchase-bill/${docNo}`, { method: 'PUT', body });
/** Save purchase bill. */
export const savePurchaseBill = (body, idempotencyKey) =>
  request('/transactions/purchase-bill', { method: 'POST', body, idempotencyKey });
// Purchase Bill → Import PDF (AI reads a supplier's bill; nothing is saved). body {file_name, data (base64)} -> { header: { supplier: {code, name, confidence, how},
// supplier_name_on_bill, supplier_inv_no, supplier_inv_date, supplier_inv_value, tcs, cess }, lines: [{ sl_no, description, pack_ml, cases, bottles, bottles_per_case, rate_per_case, aroed, qty (total bottles), rate (per bottle), amount,
// match: { item_code, confidence, status: 'auto'|'suggest'|'none', how, candidates: [{ code, name, pack, score }] } }], warnings: [string], model }.
/** Parse purchase pdf. */
export const parsePurchasePdf = (body) => request('/purchase-import/parse', { method: 'POST', body });
/** Page count of a PDF and whether it is a scan (no AI, free): body as parsePurchasePdf -> { pages, read_pages, scan }. */
export const inspectPurchasePdf = (body) => request('/purchase-import/inspect', { method: 'POST', body });
/** The AI key's remaining spend: { configured, remaining (USD, null = no limit), usage, error }. */
export const getPurchaseImportBalance = () => request('/purchase-import/balance');
/** The last readings kept for reopening without paying again: [{ id, saved, file_name, supplier, invoice_no, value, lines }]. */
export const getPurchaseImportResults = () => request('/purchase-import/results');
/** One kept reading, shaped like parsePurchasePdf's answer. */
export const getPurchaseImportResult = (id) => request(`/purchase-import/results/${encodeURIComponent(id)}`);
/** Remember the items the user picked for a bill's wording: rows [{ supplier, description, item_code }] -> { saved }. */
export const savePurchaseImportMappings = (rows) => request('/purchase-import/mappings', { method: 'POST', body: rows });
/** Save a stock document (Purchase Indent, Stock Deduction, Sales Return) at its own endpoint, e.g. '/transactions/stock-deduction'. */
export const saveStockDocument = (endpoint, body) => request(endpoint, { method: 'POST', body });
/** Save expense. */
export const saveExpense = (body) => request('/transactions/expense', { method: 'POST', body });
/** Change a saved Purchase Indent / Sales Return / Stock Deduction / Expense: `path` is its endpoint plus the document number. */
export const updateDocument = (path, body) => request(path, { method: 'PUT', body });

/** Load closing stock. */
export const loadClosingStock = (asOn) => request(`/transactions/closing-stock/load${qs({ as_on: asOn })}`);
/** Save closing stock. */
export const saveClosingStock = (body) => request('/transactions/closing-stock', { method: 'POST', body });
/** Update closing stock. */
export const updateClosingStock = (docNo, body) => request(`/transactions/closing-stock/${docNo}`, { method: 'PUT', body }).then(billsChanged);
/** Generate closing stock invoice. */
export const generateClosingStockInvoice = (docNo, body) =>
  request(`/transactions/closing-stock/${docNo}/generate-invoice`, { method: 'POST', body });

// Physical Stock Entry (desktop frmTrnPSE). load: active items with system_qty for groups / packages / items (comma lists);
// save posts only the changed rows: the excess becomes a purchase bill, the shortage a stock deduction (or a sales invoice).
/** Load physical stock. */
export const loadPhysicalStock = (params) => request(`/transactions/physical-stock/load${qs(params)}`);
/** Get physical stock entry. */
export const getPhysicalStockEntry = (docNo) => request(`/transactions/physical-stock/${docNo}`);
/** Save physical stock. */
export const savePhysicalStock = (body, key) => request('/transactions/physical-stock', { method: 'POST', body, idempotencyKey: key });
// Accounting (desktop frmTrnVch and the FrmRptAcc* reports), read from and written to the shop's own tables.
// kind: payment | receipt | credit-note | debit-note | contra | journal. A voucher line is { ledger_id, side: 'Dr'|'Cr', amount }.
/** Get accounting ledgers. */
export const getAccountingLedgers = () => request('/accounting/ledgers');
/** List vouchers. */
export const listVouchers = (kind, from_date, to_date) => request(`/accounting/vouchers/${kind}${qs({ from_date, to_date })}`);
/** Get voucher. */
export const getVoucher = (kind, id) => request(`/accounting/vouchers/${kind}/${id}`);
/** Save voucher. */
export const saveVoucher = (kind, body) => request(`/accounting/vouchers/${kind}`, { method: 'POST', body });
/** Update voucher. */
export const updateVoucher = (kind, id, body) => request(`/accounting/vouchers/${kind}/${id}`, { method: 'PUT', body });
/** Cancel voucher. */
export const cancelVoucher = (kind, id) => request(`/accounting/vouchers/${kind}/${id}/cancel`, { method: 'POST' });
/** Get general ledger. */
export const getGeneralLedger = (ledger_id, from_date, to_date) => request(`/accounting/general-ledger${qs({ ledger_id, from_date, to_date })}`);
/** Get party outstanding. */
export const getPartyOutstanding = (party) => request(`/accounting/outstanding${qs({ party })}`);
/** Get bill wise. */
export const getBillWise = (ac_type) => request(`/accounting/bill-wise${qs({ ac_type })}`);
/** Get bill ageing. */
export const getBillAgeing = (ac_type, as_on) => request(`/accounting/ageing${qs({ ac_type, as_on })}`);
// Quotation (desktop document 1282, tables TrnHdrQTN / TrnDtlQTN). A line is { item_code, qty, rate? } (rate defaults to the MRP).
/** List quotations. */
export const listQuotations = (from_date, to_date) => request(`/transactions/quotation${qs({ from_date, to_date })}`);
/** Get quotation. */
export const getQuotation = (id) => request(`/transactions/quotation/${id}`);
/** Save quotation. */
export const saveQuotation = (body) => request('/transactions/quotation', { method: 'POST', body });
/** Update quotation. */
export const updateQuotation = (id, body) => request(`/transactions/quotation/${id}`, { method: 'PUT', body });
/** Cancel quotation. */
export const cancelQuotation = (id) => request(`/transactions/quotation/${id}/cancel`, { method: 'POST' });
// Shared Documents (desktop frmUtlSharedDocuments, table UtlSharedDocs): [{ id, group, file, remarks }], read only.
/** Get shared documents. */
export const getSharedDocuments = () => request('/utilities/shared-documents');
// Item Vs Brand (desktop frmUtlItemVsBrand): assignments [{item_code, brand}], an empty brand unlinks. -> { changed }
/** Assign item brands. */
export const assignItemBrands = (assignments) => request('/masters/items/brands', { method: 'POST', body: { assignments } });
// Update Item Stock (desktop frmUpdateItemStock): rows [{item_code, stock, rate}]. dry_run true checks each row
// ({ ok, rows: [{row, error}], importable }); false posts one purchase bill of opening stock ({ doc_no, imported }).
/** Update item stock. */
export const updateItemStock = (body, idempotencyKey) => request('/utilities/update-item-stock', { method: 'POST', body, idempotencyKey });
// Expense Entry "Day's OP-Balance": { date, amount } cash in hand at the start of a day (desktop TrnExpOPBal).
/** Get expense opening. */
export const getExpenseOpening = (on) => request(`/transactions/expense/opening-balance${qs({ on })}`);
/** Save expense opening. */
export const saveExpenseOpening = (body) => request('/transactions/expense/opening-balance', { method: 'POST', body });

// Global Settings → Other Settings → AI: the OpenRouter key for Purchase Bill → Import PDF. { configured, source: 'settings' | 'env' | '', model, default_model }; the key is never returned.
/** Get ai key status. */
export const getAiKey = () => request('/utilities/ai-key');
/** Save ai key: { key (encrypted, blank removes it), model }. */
export const saveAiKey = (body) => request('/utilities/ai-key', { method: 'POST', body });
/** Test ai key: the same body as saveAiKey; checks the typed key (the saved one when blank) with OpenRouter, saves nothing. { ok, message } */
export const testAiKey = (body) => request('/utilities/ai-key/test', { method: 'POST', body });

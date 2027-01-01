/**
 * Backend calls for documents, reports. Part of lib/api.js; import from there.
 */
import { qs, request, requestRaw, todayIso } from './core';
import { seg } from './endpoints-sign-in-masters';

// ─── Reports (routers/reports.py, routers/custom_reports.py) ───────────────────────────────────────

/** The footer's Total Bills / Sales: today's bills in the database that are not cancelled or deleted, { total_bills, sales }. */
export const getTodayTotals = () => request('/transactions/today-totals');
/** Get dsr. */
export const getDsr = (on = todayIso()) => request(`/reports/dsr${qs({ on })}`);
/** Get daily sales. */
export const getDailySales = (fromDate, toDate) => request(`/reports/sales/daily${qs({ from_date: fromDate, to_date: toDate })}`);
/** Get stock movement. */
export const getStockMovement = (on = todayIso()) => request(`/reports/stock-movement${qs({ on })}`);
/** Get restock. */
export const getRestock = (days, limit) => request(`/reports/restock${qs({ days, limit })}`);
/** The exe's Stock Balance views (closing / detailed / package / group): { columns: [{key, label, kind, total}], rows, brand_required }. */
export const getStockBalanceView = (params) => request(`/reports/stock-balance/view${qs(params)}`);
/** Get stock balance. */
export const getStockBalance = (date) => request(`/reports/stock-balance${qs({ from_date: date, to_date: date })}`);
/** Any table report: `endpoint` and its filters come from components/reports/reportDefs.js. */
export const getReport = (endpoint, params = {}) => request(`${endpoint}${qs(params)}`);
/** Get rpt files. */
export const getRptFiles = (category) => request(`/reports/rpt-files${qs({ category })}`);

/** Get custom report rights. */
export const getCustomReportRights = () => request('/reports/custom/allowed');
/** A Customised Report through the Crystal file in its definition: the PDF (with a printer: printed there, JSON back). */
export const renderCustomReportPrint = (body, printer = '') =>
  requestRaw('/print/custom-report', { method: 'POST', body: { ...body, printer } });
/** `query` is the already-built query string of the filters (without the '?'). */
/** The filter fields a Customised Report offers (its definition's FilterReq fields) and whether it takes a period. */
export const getCustomReportFilters = (name) => request(`/reports/custom/filters${qs({ name })}`);
/** The values to pick from for one of those fields. */
export const getCustomReportFilterValues = (name, field) => request(`/reports/custom/filter-values${qs({ name, field })}`);
/** Run custom report. */
export const runCustomReport = (query) => request(`/reports/custom?${query}`);
/** Email custom report. */
export const emailCustomReport = (body) => request('/reports/custom/email', { method: 'POST', body });


// ─── Printing (routers/printing.py) ────────────────────────────────────────────────────────────────

/** Get print options. */
export const getPrintOptions = (kind) => request(`/print/options${qs({ kind })}`);
/** The PDF (or, for a direct print, JSON) the server built from the document's Crystal .rpt format. */
export const renderPrint = (body) => requestRaw('/print/render', { method: 'POST', body });
/** The Print Agent for a counter PC as a ZIP (a Blob), preset for this page's address. */
export const downloadPrintAgent = async (origin) => (await requestRaw(`/print/agent${qs({ origin })}`)).blob();
/** A document's report as page pictures {pages:[{png (base64), w, h (points)}], copies, name} for the Print Agent on this PC (lib/localPrint.js). */
export const renderPrintPages = (body) => request('/print/pages', { method: 'POST', body });
/** Remember the print option this user picked for a document. */
export const setPrintPreference = (kind, option) => request('/print/preference', { method: 'PUT', body: { kind, option } });
/** The Daily Summary Report's .rpt formats that are in the report folder. */
export const getDsrFormats = () => request('/print/dsr-formats');
/** The Daily Summary Report of a day as a PDF laid out by the desktop's RptDSR.rpt (rpt empty = RptDSR.rpt). */
export const renderDsrPrint = (on, rpt, printer = '') => requestRaw('/print/dsr', { method: 'POST', body: { on, rpt, printer } });
/** The Stock Balance .rpt formats that are in the report folder. */
export const getStockBalanceFormats = () => request('/print/stock-balance-formats');
/** The Stock Balance report of a period as a PDF laid out by the desktop's RptStkBal*.rpt (with a printer: printed there, JSON back). */
export const renderStockBalancePrint = (from_date, to_date, group, rpt, printer = '', picks = {}) =>
  requestRaw('/print/stock-balance', { method: 'POST', body: { from_date, to_date, group: group || null, rpt, printer, groups: picks.groups || '', items: picks.items || '', packages: picks.packages || '' } });
/** The Print Zero Stock Items format (RptZBItem.rpt) when it is in the report folder: { formats, bridge_configured, option: { name, printer, copies } | null } (option = the Print Settings entry for that file). */
export const getZeroStockFormats = () => request('/print/zero-stock-formats');
/** The active zero-stock items laid out by the desktop's RptZBItem.rpt (with a printer: printed there, JSON back). */
export const renderZeroStockPrint = (rpt, printer = '') => requestRaw('/print/zero-stock', { method: 'POST', body: { rpt, printer } });
/** The Select Package list of the Stock Balance screen: the distinct PKGItem of active items (the exe's own list; the package filter is on this column). */
export const getStockBalancePackages = () => request('/reports/stock-balance/packages');
/** The barcode label formats (every RPTBC*.rpt) that are in the report folder. */
export const getBarcodeFormats = () => request('/print/barcode-formats');
/** Labels [{code, copies, qty, mrp, barcode}] laid out by the desktop's RPTBC*.rpt (with a printer: printed there, JSON back). */
export const renderBarcodePrint = (items, rpt, printer = '') => requestRaw('/print/barcode', { method: 'POST', body: { items, rpt, printer } });
/** Is the Crystal Reports bridge set up and answering, and the printers of the PC it runs on. */
export const getPrintBridge = () => request('/print/bridge');
/** Email print. */
export const emailPrint = (body, to) => request('/print/email', { method: 'POST', body: { ...body, to } });


// ─── Other Settings (routers/utilities.py: /utilities/doc-settings, /numbering, /menu) ───────────────

 





/** Get doc settings admin. */
export const getDocSettingsAdmin = () => request('/utilities/doc-settings');
/** Save doc settings. */
export const saveDocSettings = (kind, body) => request(`/utilities/doc-settings/${kind}`, { method: 'PUT', body });
/** Get numbering. */
export const getNumbering = () => request('/utilities/numbering');
/** Save numbering. */
export const saveNumbering = (kind, body) => request(`/utilities/numbering/${kind}`, { method: 'PUT', body });
/** Get menu admin. */
export const getMenuAdmin = () => request('/utilities/menu');
/** Save menu admin. */
export const saveMenuAdmin = (body) => request('/utilities/menu', { method: 'PUT', body });


// ─── Print Settings (routers/utilities.py: /utilities/print-settings) ───────────────────────────────

 







/** Get print settings. */
export const getPrintSettings = () => request('/utilities/print-settings');
/** Save print option. */
export const savePrintOption = (docId, order, body) =>
  request(`/utilities/print-settings/${docId}/${order}`, { method: 'PUT', body });
// Add / Delete / Alter Order of a document's print options (the desktop's Print Settings buttons).
/** Add print option. */
export const addPrintOption = (docId, body) => request(`/utilities/print-settings/${docId}`, { method: 'POST', body });
/** Delete print option. */
export const deletePrintOption = (docId, order) => request(`/utilities/print-settings/${docId}/${order}`, { method: 'DELETE' });
/** Order print options. */
export const orderPrintOptions = (docId, names) => request(`/utilities/print-settings/${docId}`, { method: 'PUT', body: { names } });


// ─── Admin Master (routers/auth.py: /admin/*) ──────────────────────────────────────────────────────

/** Get admin users. */
export const getAdminUsers = () => request('/admin/users');
/** Create admin user. */
export const createAdminUser = (body) => request('/admin/users', { method: 'POST', body });
/** Update admin user. */
export const updateAdminUser = (user, body) => request(`/admin/users/${encodeURIComponent(user)}`, { method: 'PUT', body });
/** Delete admin user. */
export const deleteAdminUser = (user) => request(`/admin/users/${encodeURIComponent(user)}`, { method: 'DELETE' });

/** A user's current password, for an Administrator; admin_password is encrypted for "admin". -> { user, password } */
export const revealUserPassword = (user, admin_password) => request('/admin/reveal-password', { method: 'POST', body: { user, admin_password } });

/** Get roles. */
export const getRoles = () => request('/admin/roles');
/** Save admin role. */
export const saveAdminRole = (name, body) => request(`/admin/roles/${encodeURIComponent(name)}`, { method: 'PUT', body });
/** Delete admin role. */
export const deleteAdminRole = (name) => request(`/admin/roles/${encodeURIComponent(name)}`, { method: 'DELETE' });

/** Get login settings. */
export const getLoginSettings = () => request('/admin/login-settings');
/** Save login settings. */
export const saveLoginSettings = (body) => request('/admin/login-settings', { method: 'PUT', body });
/** Get security. */
export const getSecurity = () => request('/admin/security');
/** Set additional admin password. */
export const setAdditionalAdminPassword = (body) => request('/admin/adnl-admin-password', { method: 'PUT', body });

/** Get field rights. */
export const getFieldRights = () => request('/admin/field-rights');
/** Save field rights. */
export const saveFieldRights = (role, body) => request(`/admin/field-rights/${encodeURIComponent(role)}`, { method: 'PUT', body });
/** Get master approvals. */
export const getMasterApprovals = () => request('/admin/master-approval');
/** Save master approvals. */
export const saveMasterApprovals = (body) => request('/admin/master-approval', { method: 'PUT', body });
/** Approve master row. */
export const approveMasterRow = (master, code) =>
  request(`/admin/master-approval/${encodeURIComponent(master)}/${seg(code)}`, { method: 'POST' });
/** Get report rights. */
export const getReportRights = () => request('/admin/report-rights');
/** Save report rights. */
export const saveReportRights = (role, body) => request(`/admin/report-rights/${encodeURIComponent(role)}`, { method: 'PUT', body });


// ─── Utilities and settings (routers/utilities.py) ─────────────────────────────────────────────────

/** Get about. */
export const getAbout = () => request('/utilities/about');
/** Set database connection. */
export const setDatabaseConnection = (action) => request(`/utilities/database/${action}`, { method: 'POST' });
/** Refresh doc designer. */
export const refreshDocDesigner = () => request('/designer/refresh', { method: 'POST' });
// The top bar's "Refresh from Doc Designer" (Administrator): designer tables, column lists and masters' extra columns read again now. → {version, build}
/** Reload from doc designer. */
export const reloadFromDocDesigner = () => request('/designer/reload', { method: 'POST' });


// ─── Screens drawn from the database (routers/designer.py) ─────────────────────────────────────────
/** The screens the Doc Designer defines: [{ doc_id, name, type, short_form, header_table, detail_table, master_path }]. */
export const getDesignerDocs = () => request('/designer/docs');
/** One screen: { doc_id, name, type, header_table, detail_table, master_path, version, fields: [{ code, caption, section,
 *  sub_section, order, type, width, decimals, readonly, hidden, mandatory, options, combo, default, tooltip, hide_when,
 *  mandatory_when, readonly_when, standard, modelled, ... }] }. */
export const getScreenDef = (docId) => request(`/designer/screen/${docId}`);
/** A value that changes when a table or a designer row changes (poll it to know when to read the screen again). */
export const getSchemaVersion = () => request('/designer/version');
/** Get designer menu. */
export const getDesignerMenu = () => request('/designer/menu');
/** The value a designer pick-up field takes after another field changed (`values`: the other fields by code). */
export const getDesignerPickup = (docId, code, values) => request(`/designer/pickup/${docId}/${encodeURIComponent(code)}?values=${encodeURIComponent(JSON.stringify(values))}`);
/** The next number and code of a code series (a master whose codes are generated). */
export const getDesignerNextCode = (docId, series) => request(`/designer/next-code/${docId}?series=${encodeURIComponent(series)}`);
/** Get designer lookup. */
export const getDesignerLookup = (docId, code, q = '') => request(`/designer/lookup/${docId}/${encodeURIComponent(code)}${q ? `?q=${encodeURIComponent(q)}` : ''}`);
/** The structure-change stream (server-sent events read with fetch, because EventSource can't send the token): calls
 *  `onState({version, build})` for every message; resolves when the stream ends, rejects when it can't be opened. */
export async function streamDesignerEvents(onState, signal) {
  const res = await requestRaw('/designer/events', { signal });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const line = block.split('\n').find(l => l.startsWith('data:'));
      if (line) { try { onState(JSON.parse(line.slice(5))); } catch { /* a malformed message is skipped */ } }
    }
  }
}
/** Get audit log. */
export const getAuditLog = (params) =>
  request(`/utilities/audit${qs(params)}`);
/** Get audit screens. */
export const getAuditScreens = () => request('/utilities/audit/screens');

/** List duplicate invoices. */
export const listDuplicateInvoices = (params) =>
  request(`/utilities/duplicate-invoices${qs(params)}`);
/** Remove duplicate invoices. */
export const removeDuplicateInvoices = (body) =>
  request('/utilities/duplicate-invoices/remove', { method: 'POST', body });

// Delete Non-Liquor Items (desktop frmUtlDeleteNonLiqItems), Administrator only. preview -> { group, items, counts, blockers, can_delete };
// delete body { group, confirm, admin_password (encrypted for "admin") } -> { deleted_items, sales_bills, ... }.
/** Preview delete non liquor. */
export const previewDeleteNonLiquor = (group) => request(`/utilities/delete-non-liquor/preview${qs({ group })}`);
/** Delete non liquor items. */
export const deleteNonLiquorItems = (body) => request('/utilities/delete-non-liquor', { method: 'POST', body });
// Carry Over tab: groups to pick, a preview of what goes and what is carried, and the run (Administrator; needs the ADMIN password).
/** Get carry groups. */
export const getCarryGroups = () => request('/utilities/delete-non-liquor/carry-groups');
/** Preview carry over. */
export const previewCarryOver = (groups) => request(`/utilities/delete-non-liquor/carry-preview${qs({ groups: groups.join(',') })}`);
/** Carry over items. */
export const carryOverItems = (body) => request('/utilities/delete-non-liquor/carry-over', { method: 'POST', body });

/** `mode` is 'merge' or 'replace' (Merge Items / Replace and Remove Duplicate items). */
export const previewMergeItems = (mode, fromItem, toItem) =>
  request(`/utilities/merge-items/${mode}/preview${qs({ from_item: fromItem, to_item: toItem })}`);
/** Merge items. */
export const mergeItems = (mode, body) => request(`/utilities/merge-items/${mode}`, { method: 'POST', body });

/** Get global settings. */
export const getGlobalSettings = (all = false) => request(`/utilities/settings${all ? '?all=true' : ''}`);
/** Save global setting. */
export const saveGlobalSetting = (code, body) => request(`/utilities/settings/${encodeURIComponent(code)}`, { method: 'PUT', body });
/** Add global setting. */
export const addGlobalSetting = (body) => request('/utilities/settings', { method: 'POST', body });
/** Get current stock. */
export const getCurrentStock = () => request('/utilities/compare-stock/current');
/** Get menu layout. */
export const getMenuLayout = () => request('/settings/menu');
/** Global Settings the screens act on, by setting code. */
export const getSettingValues = () => request('/settings/values');
/** Get document settings. */
export const getDocumentSettings = () => request('/settings/documents');


// ─── Tools (routers/tools.py) ──────────────────────────────────────────────────────────────────────

/** Get sql status. */
export const getSqlStatus = () => request('/tools/sql/status');
/** Get sql objects. */
export const getSqlObjects = (search, target) => request(`/tools/sql/objects${qs({ search, target })}`);
/** Execute sql. */
export const executeSql = (sql, target) => request('/tools/sql/execute', { method: 'POST', body: { sql, target } });
/** Get sql definition. */
export const getSqlDefinition = (obj, target) =>
  request(`/tools/sql/definition${qs({ name: obj.name, schema: obj.schema, target })}`);
/** Get sql script. */
export const getSqlScript = (obj, kind, target) =>
  request(`/tools/sql/script${qs({ name: obj.name, schema: obj.schema, kind, target })}`);
/** Get sql top. */
export const getSqlTop = (obj, n, target) =>
  request(`/tools/sql/top${qs({ name: obj.name, schema: obj.schema, n, target })}`);

// The web app's own check answers at once; the desktop database's checks scan the whole bill history (tens of seconds on a
// big shop), so the screen asks for them one by one: getRewriteStockDesktopTab(key, fresh) → {key, caption, error, rows}.
/** Get rewrite stock. */
export const getRewriteStock = () => request('/tools/rewrite-stock?desktop=false');
/** Get rewrite stock desktop tab. */
export const getRewriteStockDesktopTab = (key, fresh = false) => request(`/tools/rewrite-stock/desktop/${encodeURIComponent(key)}${fresh ? '?fresh=true' : ''}`);
/** Run rewrite stock. */
export const runRewriteStock = () => request('/tools/rewrite-stock', { method: 'POST' });

/** The shop's stock locations (Location Master). */
export const getLocations = () => request('/masters/locations');
/** The designer fields of a saved expense entry. */
export const getExpenseExtras = (docNo) => request(`/accounting/expense-extras${qs({ doc_no: docNo })}`);

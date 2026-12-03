/**
 * Backend calls for settings, admin. Part of lib/api.js; import from there.
 */
import { CENTRAL_API_BASE, request } from './core';

// ─── The hosted central site (backend/app/central, central.html): its own backend, see CENTRAL_API_BASE ─

const central = { base: CENTRAL_API_BASE };
/** Central login. */
export const centralLogin = (body) => request('/auth/login', { method: 'POST', body, ...central });
/** Central me. */
export const centralMe = () => request('/auth/me', central);
/** Central change password. */
export const centralChangePassword = (body) => request('/auth/change-password', { method: 'POST', body, ...central });
/** Central shops. */
export const centralShops = () => request('/clients', central);
/** Central stock. */
export const centralStock = (params) => request(`/stock?${params}`, central);
/** Central dsr. */
export const centralDsr = (params) => request(`/dsr?${params}`, central);
/** Central indents. */
export const centralIndents = (params) => request(`/indents?${params}`, central);

// Shapes returned by the backend (snake_case, as FastAPI sends them).
 























































































































































































































// Transaction Settings: the other UtlTransactions settings of the desktop's window (routers/utilities.py: /utilities/trn-settings).
// getTrnSettings() -> { docs: [{doc_id, name, type, kind, values: {column: value}}], fields: [{column, caption, kind}] }
/** Get trn settings. */
export const getTrnSettings = () => request('/utilities/trn-settings');
/** Save trn settings. */
export const saveTrnSettings = (docId, values) => request(`/utilities/trn-settings/${docId}`, { method: 'PUT', body: { values } });
// getBulkImportFields() -> { fields: [{name, datatype}] (the table UtlItemBulkUpdate), columns: [MstItem column names], types: ['Text','Integer','Date','Numeric'] }
/** Get bulk import fields. */
export const getBulkImportFields = () => request('/utilities/bulk-import-fields');
// saveBulkImportFields([{name, datatype}]) replaces the whole list -> { message, fields }
/** Save bulk import fields. */
export const saveBulkImportFields = (fields) => request('/utilities/bulk-import-fields', { method: 'PUT', body: { fields } });

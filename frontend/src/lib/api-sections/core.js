import { noteDataVersion } from '../dataVersion';

export class ApiError extends Error {}

// The logged-in user and JWT token.
const TOKEN_KEY = 'vlqms_jwt_token';
const REMEMBER_KEY = 'vlqms_jwt_remember';
/** Read token. */
const readToken = () => {
  try {
    localStorage.removeItem(TOKEN_KEY);   // older builds kept the token here, surviving browser restarts
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(REMEMBER_KEY) || '';
  } catch {
    return '';
  }
};
/** Remember session. */
let rememberSession = (() => { try { return !!localStorage.getItem(REMEMBER_KEY); } catch { return false; } })();
/** "Remember me" at sign-in: keep this device signed in after the browser closes (until Sign out). */
export const setRememberSession = (on) => { rememberSession = on; };
let authUser = '';
let authRole = '';
let authToken = readToken();

/** Set auth token. */
export const setAuthToken = (token) => {
  authToken = token;
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
    if (token && rememberSession) localStorage.setItem(REMEMBER_KEY, token);
    else localStorage.removeItem(REMEMBER_KEY);
    if (!token) rememberSession = false;
  } catch {
    // Storage blocked (private mode): the session just won't survive a refresh.
  }
};

/** Get auth token. */
export const getAuthToken = () => authToken;

// A screen opened in a new browser tab starts with an empty sessionStorage. The tabs that are already signed in
// hand their token over through a BroadcastChannel (same browser and site only), so the biller does not sign in
// again for every tab. The token is never written anywhere else, so closing all tabs still ends the session.
const TAB_CHANNEL = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('vlqms_session');
if (TAB_CHANNEL) {
  TAB_CHANNEL.onmessage = e => {
    if (e.data?.type === 'need-token' && authToken) TAB_CHANNEL.postMessage({ type: 'token', token: authToken });
  };
}
/** Ask the other open tabs for their sign-in token (resolves with '' when none answers in time). */
export const requestTokenFromOtherTabs = (waitMs = 400) => new Promise(resolve => {
  if (!TAB_CHANNEL) return resolve('');
  /** Done. */
  const done = (token) => { clearTimeout(timer); TAB_CHANNEL.removeEventListener('message', onMsg); resolve(token); };
  /** On msg. */
  const onMsg = (e) => { if (e.data?.type === 'token' && e.data.token) done(String(e.data.token)); };
  const timer = setTimeout(() => done(''), waitMs);
  TAB_CHANNEL.addEventListener('message', onMsg);
  TAB_CHANNEL.postMessage({ type: 'need-token' });
});

// Called by App.jsx after login (and with empty strings on logout). Every later api() call sends these.
/** Set auth user. */
export const setAuthUser = (user, role = '', token) => {
  authUser = user;
  authRole = role;
  if (token !== undefined) {
    setAuthToken(token);
  }
};
/** Get auth user. */
export const getAuthUser = () => authUser;

// The logged-in role's modules and Add/Edit/Delete ticks (set by App.jsx at login), for hiding buttons.
// The backend enforces the same rights; this only keeps the screen honest.
let authModules = [];
let authRights = {};
/** Set auth rights. */
export const setAuthRights = (modules, rights = {}) => { authModules = modules; authRights = rights; };
// Same list as backend auth.COST_MODULES: roles with one of these see purchase costs and profit.
const COST_MODULES = ['Purchase Bill', 'Purchase Indent', 'Profit Margin', 'Price List Maintenance', 'Stock Ageing', 'Reports Dashboard'];
/** Can see cost. */
export const canSeeCost = () => authModules.includes('*') || COST_MODULES.some(m => authModules.includes(m));
/** Can do. */
export const canDo = (module, action) =>
  (authModules.includes('*') || authModules.includes(module)) && authRights[module]?.[action] !== false;
/** Get auth role. */
export const getAuthRole = () => authRole;

// Field Level Rights of the signed-in user's role (Admin Master (Security)): master path -> field -> mode.
// MasterCrud hides "hidden" fields and locks "readonly" ones; the backend enforces the same.
let authFieldRights = {};
/** Set field rights. */
export const setFieldRights = (rights) => { authFieldRights = rights ?? {}; };
/** Field right. */
export const fieldRight = (master, field) => authFieldRights[master]?.[field];

// App.jsx registers this: a 401 from any call except login means the session is over (expired token,
// password changed, user deactivated), so the app returns to the sign-in page with the server's reason.
let onSessionEnded = null;
/** Set session ended handler. */
export const setSessionEndedHandler = (handler) => { onSessionEnded = handler; };

// ─── Where the backend is, and how a request is sent ──────────────────────────────────────────────

// The backend's address: VITE_API_URL in frontend/.env (e.g. http://localhost:8001). The backend allows every origin
// (CORS), so the browser calls it directly. Without it, every call goes to /api/<path> on this page's own address
// (Vite's dev proxy, or the backend serving the built frontend).
/** Clean base. */
const cleanBase = (v) => String(v ?? '').trim().replace(/\/+$/, '');
export const API_BASE = cleanBase(import.meta.env.VITE_API_URL) || '/api';
// The hosted central site (central.html) has its own backend: VITE_CENTRAL_API_URL, else the same rule as above.
export const CENTRAL_API_BASE = cleanBase(import.meta.env.VITE_CENTRAL_API_URL) || '/api';



/** Unreachable. */
const unreachable = (base) =>
  new ApiError(`Backend is not reachable at ${base.startsWith('http') ? base : 'this site\'s /api'}. Start it with: cd backend && .venv/bin/uvicorn app.main:app --reload --port 8001`);

/** Send. */
export async function send(path, init) {
  const base = init.base ?? API_BASE;
  try {
    const headers = {
      ...(init.headers ?? {}),
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(init.idempotencyKey ? { 'Idempotency-Key': init.idempotencyKey } : {}),
    };
    const res = await fetch(`${base}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    noteDataVersion(res.headers?.get?.('X-Data-Version'));   // the master data changed outside the app: open screens read again
    return res;
  } catch {
    throw unreachable(base);
  }
}

// Every JSON call goes through here (private: screens use the named functions below). Returns the parsed JSON
// (undefined for 204) or throws ApiError with the server's message. A save sent with the same idempotencyKey
// again (double-click, retry after a dropped reply) gets the first reply back instead of creating a second
// document (backend main.py). Use one key per draft.
/** Request. */
export async function request(path, init = {}) {
  const res = await send(path, init);
  if (res.status === 204) { announceDocChange(path, init, res); return undefined; }
  const data = await res.json().catch(() => null);
  if (!res.ok) failed(res, path, data);
  announceDocChange(path, init, res);
  return data ;
}

/** Sent on `window` after a document is saved, cancelled or deleted (any write under /transactions/), so lists such as the
 *  screens' History column can refresh themselves. */
export const DOCS_CHANGED = 'vlqms-docs-changed';
/** Announce doc change. */
function announceDocChange(path, init, res) {
  if (res.ok && init.method && init.method !== 'GET' && path.startsWith('/transactions/') && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DOCS_CHANGED));
  }
}

// A request whose answer is not always JSON (a PDF for a print preview, or JSON when it was sent to a printer).
// The caller reads the Response; a failure is thrown as ApiError like request().
/** Request raw. */
export async function requestRaw(path, init = {}) {
  const res = await send(path, init);
  if (!res.ok) failed(res, path, await res.json().catch(() => null));
  return res;
}

// Throw the server's message as ApiError (and end the session on a 401).
/** Failed. */
function failed(res, path, data) {
  // FastAPI sends { detail: string } for HTTPException and { detail: [{ msg }] } for validation errors.
  const detail = data?.detail;
  const message = Array.isArray(detail) ? detail.map((d) => d.msg).join('; ') : detail ;
  if (res.status === 401 && path !== '/auth/login' && authToken) onSessionEnded?.(message || 'Please log in again.');
  throw new ApiError(message || `Request failed (${res.status})`);
}

// A fresh key for one draft document (see request's idempotencyKey).
/** New idempotency key. */
export const newIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// Message text for any caught error, ready for a toast.
/** Error text. */
export const errorText = (e) => (e instanceof Error ? e.message : String(e));

// Today as YYYY-MM-DD, the date format every backend date parameter expects. The PC's own date, not UTC's
// (toISOString would give yesterday's date in India before 05:30).
/** Today iso. */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Build a query string, dropping empty values.
/** Qs. */
export const qs = (params) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

// Screens ask the app shell to open another screen without importing it: the shell (App.jsx) listens for this event.
// The action bar's Close button uses goHome(), as the exe's Close returns to the main window.

export const OPEN_MODULE = 'vlqms-open-module';
/** Open module. */
export const openModule = (name) => window.dispatchEvent(new CustomEvent(OPEN_MODULE, { detail: name }));
/** Go home. */
export const goHome = () => openModule('Dashboard');

const SHEETS_START = 'vlqms-sheets-start';
/** Open Global Settings on its Google Sheets tab, on 'settings' (paste the sheet link) or 'transfer' (Transfer Data to Google Sheets), with the thing to use pulsing. */
export const openSheetSetup = (part) => {
  try { sessionStorage.setItem(SHEETS_START, part); } catch { /* the tab still opens, on its first part */ }
  openModule('Global Settings');
};
/** The part the dashboard's guide asked for (empty when the tab was opened any other way). Read-only, so a second render still sees it. */
export const peekSheetSetup = () => {
  try { return sessionStorage.getItem(SHEETS_START) || ''; } catch { return ''; }
};
/** Forget the part asked for, once the tab has used it. */
export const clearSheetSetup = () => {
  try { sessionStorage.removeItem(SHEETS_START); } catch { /* nothing to forget */ }
};

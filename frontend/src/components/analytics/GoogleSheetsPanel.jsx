// The Google Sheets tab of Global Settings (Administrator only; the server refuses anyone else): the sheet's settings only (link, access, daily
// time, encryption). "Transfer Data to Google Sheets" itself is on the Analytical Dashboard page., in the app's own look.
import { pageSub } from '../../lib/styles';
import SheetSettings from './SheetSettings';

/** The Global Settings tab: the Google Sheet settings. highlight="sheet" pulses the link box. */
export function GoogleSheetsPanel({ highlight = '' }) {
  return (
    <section aria-label="Google Sheet settings">
      <p className={pageSub}>The shop's Google Sheet, which the Analytical Dashboard reads. To copy data into it, use Transfer on the Analytical Dashboard. Administrator only.</p>
      <div className="mt-3"><SheetSettings highlight={highlight} /></div>
    </section>
  );
}

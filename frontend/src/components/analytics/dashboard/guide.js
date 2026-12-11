// The "data is not there" card of the Analytical Dashboard (ported from the module's setup-guide.js): when no Google Sheet is linked,
// or the linked one has no rows yet, it says so and points at the next step. The button opens the sheet settings or Transfer Data to
// Google Sheets (through S.options.openSetup) and pulses (the pulse is in setup-guide.css, off for people who asked for less motion).
import { S } from "./state";
import { add, byId, el } from "./dom";

/** The card for a dashboard answer whose Setup is "no_sheet" or "no_data". canManage: the user may use the next step. */
export function guideCard(setup, canManage) {
    const wrap = el("div", "md-guide");
    wrap.setAttribute("role", "status");
    const noSheet = setup === "no_sheet";
    add(wrap, el("h2", "", noSheet ? "Google Sheet is not linked" : "Data is not there"),
        el("p", "", noSheet
            ? "The dashboard reads its figures from a Google Sheet, and none is linked yet. Open the sheet settings and paste the sheet's link."
            : "The linked Google Sheet has no data yet. Transfer the data from the database to the sheet, then open the dashboard again."));
    if (canManage && S.options.openSetup) {
        const button = el("button", "an-btn md-attention", noSheet ? "Open sheet settings" : "Go to Transfer Data to Google Sheets");
        button.type = "button";
        button.addEventListener("click", () => S.options.openSetup(noSheet ? "settings" : "transfer"));
        add(wrap, add(el("div", "md-guide-actions"), button));
    } else {
        add(wrap, el("p", "", "Ask your administrator to do this for you."));
    }
    return wrap;
}

/** Show the card in the dashboard's body and hide the plain red line the dashboard would otherwise show. */
export function showGuide(result) {
    const messages = byId("anMessages");
    if (messages) messages.textContent = "";
    add(byId("anBody"), guideCard(result.Setup, !!S.options.canManage));
}

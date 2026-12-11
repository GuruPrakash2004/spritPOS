// The Analytical Dashboard's frame: loading, views, filters and breadcrumbs (ported from the module's dashboard.js).
import { S } from "./state";
import { drawCharts, grid, lockNow, requests, summary } from "./charts";
import { add, byId, el, linkButton, message, options } from "./dom";
import { hideTip } from "./tips";
import { drawTop } from "./trend";
import { winners } from "./winners";
import { showGuide } from "./guide";
import { analyticsCall } from "../analyticsApi";

/** Load. */
export async function load(refresh) {
    const mine = ++S.sequence;
    byId("anBody").setAttribute("aria-busy", "true");
    byId("anBody").style.opacity = ".55";
    try {
        const result = await analyticsCall("dashboard/screen", { query: S.query, refresh: !!refresh });
        if (mine !== S.sequence) return;      // an older answer
        draw(result);
    } catch (e) {
        if (mine !== S.sequence) return;
        byId("anMessages").textContent = "";
        message("bad", "The dashboard could not be loaded. " + e.message); if (import.meta.env.MODE === "test") console.error(e.stack);
    } finally {
        if (mine === S.sequence) { byId("anBody").style.opacity = ""; byId("anBody").removeAttribute("aria-busy"); }
    }
}

/** Go. */
export function go(changes) { Object.assign(S.query, changes); load(false); }
/** Open person. */
export function openPerson() { }      // softpay's person view is not part of the generic dashboard

/** Draw. */
export function draw(result) {
    S.screen = result;
    hideTip();
    lockNow();
    byId("anMessages").textContent = "";
    const body = byId("anBody");
    body.textContent = "";
    (result.Warnings || []).forEach(w => message("warn", w));
    byId("anAsOf").textContent = result.AsOf ? "Data as of " + result.AsOf : "";
    // (the "access requests waiting for you" strip is not shown in vLQMS)
    if (result.Error_ && result.Setup) {   // nothing linked, or nothing in it yet: a guide card, not a red line
        byId("anTitle").textContent = "Analytical Dashboard";
        byId("anSub").textContent = "";
        byId("anCrumbs").textContent = "";
        byId("anFilters").hidden = true;
        showGuide(result);
        return;
    }
    if (result.Error_) {
        message("bad", result.Error_);
        byId("anTitle").textContent = "Analytical Dashboard";
        byId("anSub").textContent = "";
        byId("anCrumbs").textContent = "";
        byId("anFilters").hidden = true;
        // keep a way back when only this selection was refused
        if (S.query.View || Object.keys(S.query.Filters).length) add(byId("anCrumbs"), linkButton("Back to the start", () => go({ View: "", Filters: {} })));
        return;
    }
    S.numberStyle = result.NumberStyle || "indian";
    S.query.View = result.View;
    S.query.Filters = {};
    result.Filters.forEach(f => { S.query.Filters[f.Id] = f.Value; });
    byId("anTitle").textContent = result.Title;
    byId("anSub").textContent = result.Subtitle;
    drawViews(result);
    drawFilters(result);
    drawCrumbs(result);
    if (result.Winners && result.Winners.length) add(body, winners(result.Winners));
    if (result.Summary && result.Summary.length) add(body, summary(result.Summary));
    drawTop(body, result);
    drawCharts(body, result.Charts.filter(c => !c.InHero));
    result.Grids.forEach(g => add(body, grid(g)));
    result.Notes.forEach(n => add(body, el("div", "an-note", n)));
    if (result.Requestable && result.Requestable.length) add(body, requests().askPanel(result.Requestable));
    if (!result.Cards.length && !result.Charts.length && !result.Grids.length) add(body, el("div", "an-none", "Nothing to show for this selection."));
}

/** Draw views. */
export function drawViews(r) {
    const bar = byId("anViews");
    bar.textContent = "";
    r.Views.forEach(v => {
        const b = el("button", "an-tab", v.Name);
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(v.Key === r.View));
        b.addEventListener("click", () => go({ View: v.Key }));
        add(bar, b);
    });
    bar.hidden = r.Views.length < 2;
}

/** One select per filter in dashboard.json ("All ..." first; a month filter lists its S.months newest first). */
export function drawFilters(r) {
    const holder = byId("anFilterList");
    holder.textContent = "";
    r.Filters.forEach(f => {
        if (!f.Options.length) return;
        const select = el("select", "an-input");
        select.dataset.filter = f.Id;
        const all = f.Type === "month" ? "All months" : "All";
        options(select, [["", all]].concat(f.Options.map(o => [o[0], f.Type === "month" ? monthName(o[0]) : o[1]])), f.Value);
        add(holder, add(el("label"), document.createTextNode(f.Label), select));
    });
    byId("anRefresh").hidden = !r.CanRefresh;
    byId("anFilters").hidden = !holder.childElementCount && !r.CanRefresh;
}

/** Month name. */
export function monthName(m) {
    const d = new Date(m + "-01T00:00:00");
    return isNaN(d) ? m : d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

// All > each chosen value filter, in the order of dashboard.json; a crumb clears the filters after it
/** Draw crumbs. */
export function drawCrumbs(r) {
    const nav = byId("anCrumbs");
    nav.textContent = "";
    const chosen = r.Filters.filter(f => f.Type === "value" && f.Value);
    if (!chosen.length) return;
    /** Keep up to. */
    const keepUpTo = n => {
        const filters = Object.assign({}, S.query.Filters);
        chosen.slice(n).forEach(f => { filters[f.Id] = ""; });
        go({ Filters: filters });
    };
    const parts = [["All", () => keepUpTo(0)]].concat(chosen.map((f, i) => [f.Label + ": " + f.Value, () => keepUpTo(i + 1)]));
    parts.forEach(([text, action], i) => {
        if (i) add(nav, el("span", "", "›"));
        add(nav, i < parts.length - 1 ? linkButton(text, action) : el("span", "", text));
    });
}

/** A point can filter the dashboard when it carries a Drill (the filters it sets) that is not already chosen. */
export function canDrill(p) {
    if (!p || !p.Drill || !S.screen) return false;
    return Object.keys(p.Drill).some(k => (S.query.Filters[k] || "") !== p.Drill[k]);
}
/** Drill. */
export function drill(d) {
    if (!d) return;
    go({ Filters: Object.assign({}, S.query.Filters, d) });
    window.scrollTo({ top: 0 });
}

/** Start the dashboard inside the screen React drew (ids anBody, anFilterList...). Returns the function that stops it. */
export function startDashboard(options = {}) {
    S.options = options;
    S.query = { View: "", Filters: {} };
    S.screen = null; S.sequence = 0;
    const filterList = byId("anFilterList");
    /** A filter's select changed: ask for the dashboard with it. */
    const onFilter = e => {
        const id = e.target.dataset.filter;
        if (!id) return;
        go({ Filters: Object.assign({}, S.query.Filters, { [id]: e.target.value }) });
    };
    /** Refresh button: read the Google Sheet again. */
    const onRefresh = () => load(true);
    filterList.addEventListener("change", onFilter);
    byId("anRefresh").addEventListener("click", onRefresh);
    window.addEventListener("scroll", hideTip, true);
    load(false);
    return () => {
        S.sequence += 1;
        filterList.removeEventListener("change", onFilter);
        byId("anRefresh")?.removeEventListener("click", onRefresh);
        window.removeEventListener("scroll", hideTip, true);
    };
}

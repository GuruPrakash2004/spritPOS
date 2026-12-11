// Charts, tables with locked columns, and the "what stands out" list of the Analytical Dashboard.
import { S } from "./state";
import { add, avatar, el, linkButton, svg } from "./dom";
import { canDrill, drill, load, openPerson } from "./frame";
import { closeMax, compact, niceMax, number } from "./numbers";
import { asRows, axisFor, legend, tableOf, usedSeries } from "./tables";
import { hideTip, hover } from "./tips";
import { areaChart } from "./trend";
import { AnalyticsLooks } from "./looks";
import { AnalyticsPin } from "./pin";
import { AnalyticsRequests } from "./requests";

// ------------------------------------------------------------ access requests: requests.js
let requests_ = null;
/** Requests. */
export function requests() {
    return requests_ || (requests_ = AnalyticsRequests.create({ el: el, add: add, linkButton: linkButton, reload: () => load(false) }));
}

// ------------------------------------------------------------ confidential details: pin.js
let pin_ = null;
/** Confidential. */
export function confidential() {
    return pin_ || (pin_ = AnalyticsPin.create({ el: el, add: add, linkButton: linkButton }));
}
/** Lock now. */
export function lockNow() { confidential().lockNow(); }
/** Charts under their section headings, in the order the headings first appear. */
export function drawCharts(body, charts) {
    const sections = new Map();
    charts.forEach(c => {
        const key = c.Heading || "";
        if (!sections.has(key)) sections.set(key, []);
        sections.get(key).push(c);
    });
    sections.forEach((list, heading) => {
        if (heading) add(body, el("h2", "an-section", heading));
        add(body, add(el("div", "an-charts"), ...list.map(chart)));
    });
}

/** Columns. */
export function columns(c) {
    const max = niceMax(Math.max(0, ...c.Points.map(p => p.Value)));
    const area = el("div", "an-area");
    c.Points.forEach(p => {
        const col = el("div", "an-col" + (p.Hidden ? " hid" : ""));
        if (!p.Hidden && p.Value > 0) { const bar = el("i"); bar.style.height = Math.max(1, p.Value / max * 100) + "%"; add(col, bar); }
        hover(col, p.Label, p.Hidden ? "Hidden to protect individuals" : p.Text);
        add(area, col);
    });
    const axis = add(el("div", "an-yaxis"), el("span", "", compact(max)), el("span", "", compact(max / 2)), el("span", "", "0"));
    const labels = add(el("div", "an-xaxis"), ...c.Points.map((p, i) => el("span", "", c.Points.length > 8 && i % 2 !== (c.Points.length - 1) % 2 ? "" : p.Label)));
    return add(el("div", "an-plot"), axis, area, labels);
}

/** Waterfall. */
export function waterfall(c) {
    // each step starts where the one before ended; totals start from zero
    let level = 0;
    const bars_ = c.Points.map(p => {
        const from = p.Move === "total" ? 0 : level;
        const to = p.Move === "total" ? p.Value : level + p.Value;
        level = to;
        return { p: p, low: Math.min(from, to), high: Math.max(from, to) };
    });
    const max = closeMax(Math.max(1, ...bars_.map(x => x.high)));
    const area = el("div", "an-area an-water");
    bars_.forEach(x => {
        const col = el("div", "an-col an-float");
        const piece = el("i", x.p.Move === "up" ? "an-up" : x.p.Move === "down" ? "an-down" : "an-total");
        piece.style.bottom = (x.low / max * 100) + "%";
        piece.style.height = Math.max(0.6, (x.high - x.low) / max * 100) + "%";
        hover(col, x.p.Label, x.p.Text);
        add(col, piece);
        add(area, col);
    });
    const labels = add(el("div", "an-xaxis an-wrapx"), ...c.Points.map(p => add(el("span"), el("b", "", p.Text), el("em", "", p.Label))));
    return add(el("div"), legend(["Total", "Added", "Taken away"], ["an-total", "an-up", "an-down"]),
        add(el("div", "an-plot"), axisFor(max), area, labels));
}

// most drawings live in js/AnalyticsLooks.js
let looks_ = null;
/** Looks. */
export function looks() {
    return looks_ || (looks_ = AnalyticsLooks.create({
        el: el, add: add, svg: svg, hover: hover, hideTip: hideTip, linkButton: linkButton, canDrill: canDrill, drill: drill,
        compact: compact, number: number, tableOf: tableOf, avatar: avatar, usedSeries: usedSeries
    }));
}

// every chart has a table of the same numbers (the department board already names and counts every tile)
/** Chart. */
export function chart(c) {
    const holder = el("div");
    let asTable = false;
    const toggle = linkButton("Show as table", () => { asTable = !asTable; fill(); });
    /** Fill. */
    function fill() {
        holder.textContent = "";
        hideTip();
        toggle.textContent = asTable ? "Show as chart" : "Show as table";
        if (c.Kind === "heat") add(holder, looks().draw(c));
        else if (!c.Points.length) add(holder, el("div", "an-none", "No data for this selection."));
        else if (asTable) add(holder, asRows(c));
        else if (c.Kind === "line") add(holder, areaChart(c.Points, c.Title));
        else add(holder, looks().draw(c) || { columns: columns, waterfall: waterfall }[c.Kind](c));
    }
    fill();
    const wide = c.Wide || c.Kind === "heat" || c.Kind === "waterfall" || c.Kind === "line" || c.Style === "checks" || c.Style === "quality";
    return add(el("div", "an-panel an-in" + (wide ? " an-wide" : "")),
        add(el("h3"), el("span", "", c.Title), c.Kind === "heat" ? null : toggle), holder,
        c.Note ? el("div", "an-note", c.Note) : null);
}

/** A short list of plain sentences at the top of a S.screen (Summary), "What stands out". */
export function summary(sentences) {
    const list = el("ul", "an-summarylist");
    sentences.forEach(s => add(list, el("li", "", s)));
    return add(el("div", "an-panel an-summary an-in"), el("h3", "", "What stands out"), list);
}

/** A table; when it has locked (encrypted) columns, the confidential-details box above it unlocks them with a PIN. */
export function grid(g) {
    const holder = el("div");
    /** Show. */
    const show = shown => {
        hideTip();
        holder.textContent = "";
        const data = shown || g;
        add(holder, data.Rows.length ? looks().table(data, openPerson) : el("div", "an-none", "No records."));
    };
    show(null);
    const SHOWN = 5;
    const more = g.Rows.length > SHOWN ? linkButton("Show all " + g.Rows.length, () => {
        // hiding is done in CSS, so sorting a column and unlocking columns keep working
        const open = holder.classList.toggle("an-collapsed") === false;
        more.textContent = open ? "Show fewer" : "Show all " + g.Rows.length;
    }) : null;
    if (more) { holder.classList.add("an-collapsed"); more.classList.add("an-showall"); }
    const locked = g.Confidential && g.Confidential.length;
    const vault = locked && g.CanUnlock
        ? confidential().box(g.Confidential, { key: g.Key, query: () => ({ View: S.query.View, Filters: S.query.Filters }), show: show })
        : null;
    return add(el("div", "an-block"), vault,
        add(el("div", "an-panel an-block"), el("h3", "", g.Title), holder, more,
            locked && !g.CanUnlock ? el("div", "an-note", g.Confidential.join(", ") + " stay locked: confidential details need extra access.") : null,
            g.Note ? el("div", "an-note", g.Note) : null));
}

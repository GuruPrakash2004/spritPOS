// Sortable tables and chart axes of the Analytical Dashboard.
import { add, el } from "./dom";
import { compact, compareKeys, sortKey } from "./numbers";

/** Table of. */
export function tableOf(headings, numeric, rows) {
    const head = el("tr");
    const body = el("tbody");
    const items = rows.map(cells => {
        const keys = [];
        const tr = add(el("tr"), ...cells.map((c, i) => {
            const td = el("td", numeric.indexOf(i) >= 0 ? "num" : "");
            if (c instanceof Node) add(td, c); else td.textContent = c;
            keys.push(sortKey(c instanceof Node ? (c.dataset.sort || c.textContent) : String(c)));
            return td;
        }));
        return { tr: tr, keys: keys };
    });
    items.forEach(item => add(body, item.tr));
    let sorted = -1, direction = 1;
    const columns_ = headings.map((h, i) => {
        const th = el("th", numeric.indexOf(i) >= 0 ? "num" : "");
        const button = el("button", "an-sort", h);
        button.type = "button";
        button.addEventListener("click", () => {
            direction = sorted === i ? -direction : (numeric.indexOf(i) >= 0 ? -1 : 1);
            sorted = i;
            items.slice().sort((a, b) => compareKeys(a.keys[i], b.keys[i], direction)).forEach(item => add(body, item.tr));
            columns_.forEach((other, n) => { if (n === i) other.setAttribute("aria-sort", direction > 0 ? "ascending" : "descending"); else other.removeAttribute("aria-sort"); });
        });
        add(th, button);
        add(head, th);
        return th;
    });
    return add(el("div", "an-tablewrap"), add(el("table", "an-table"), add(el("thead"), head), body));
}

/** Legend. */
export function legend(names, classes) {
    return add(el("div", "an-legend"), ...names.map((n, i) => add(el("span"), el("i", classes[i]), el("span", "", n))));
}
/** Axis for. */
export function axisFor(max, min) {
    return add(el("div", "an-yaxis"), el("span", "", compact(max)), el("span", "", compact((max + (min || 0)) / 2)), el("span", "", compact(min || 0)));
}
/** Month labels. */
export function monthLabels(points) {
    return add(el("div", "an-xaxis"), ...points.map((p, i) => el("span", "", points.length > 8 && i % 2 !== (points.length - 1) % 2 ? "" : p.Label)));
}

/** Which series have an amount in any month: the others are left out but keep their colour slot. */
export function usedSeries(c) {
    return c.Series.map((_, i) => i).filter(i => c.Points.some(p => p.Parts && Math.abs(p.Parts[i]) > 0.005));
}

/** As rows. */
export function asRows(c) {
    if (c.Kind === "stacked") {
        const used = usedSeries(c);
        return tableOf(["Period"].concat(used.map(i => c.Series[i]), ["Total"]), used.map((_, n) => n + 1).concat([used.length + 1]),
            c.Points.map(p => [p.Label].concat(used.map(i => p.Hidden ? "hidden" : p.PartTexts ? p.PartTexts[i] : "0"), [p.Hidden ? "hidden" : p.Text])));
    }
    if (c.Style === "checks") return tableOf(["Group", "To check", "Payslips"], [1, 2], c.Points.map(p => [p.Label, p.Text, String(p.Of_)]));
    const first = c.Style === "bands" ? "Band" : c.Style === "quality" ? "Detail" : c.Kind === "columns" || c.Kind === "line" ? "Period" : c.Kind === "waterfall" ? "Step" : "Group";
    return tableOf([first, "Value"], [1], c.Points.map(p => [p.Label, p.Text]));
}

// Summary cards, the trend panel (area chart) and the wheel of the Analytical Dashboard.
import { S } from "./state";
import { add, el, linkButton, still, svg } from "./dom";
import { drill, go } from "./frame";
import { compact, niceMax } from "./numbers";
import { tableOf } from "./tables";
import { hideTip, tipAt } from "./tips";
import { AnalyticsWheel } from "./wheel";

/** A smooth line through [x, y] pairs. The control points are level with their ends, so it never overshoots. */
export function smooth(points) {
    let d = "M" + points[0][0] + "," + points[0][1];
    for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1], [x1, y1] = points[i], mid = (x0 + x1) / 2;
        d += " C" + mid + "," + y0 + " " + mid + "," + y1 + " " + x1 + "," + y1;
    }
    return d;
}
/** Unbroken runs of shown points: the line stops at a hidden month instead of guessing across it. */
export function runs(points, X, Y) {
    const all = [[]];
    points.forEach((p, i) => { if (p.Hidden) all.push([]); else all[all.length - 1].push([X(i), Y(p.Value)]); });
    return all.filter(r => r.length);
}

/** Gradient fill. */
export function gradientFill(root, id) {
    const g = svg("linearGradient", { id: id, x1: 0, y1: 0, x2: 0, y2: 1 }, svg("defs", {}, root));
    svg("stop", { offset: 0, class: "an-fill0" }, g);
    svg("stop", { offset: 1, class: "an-fill1" }, g);
}

/** Sparkline. */
export function sparkline(points, id) {
    const w = 96, h = 34, max = Math.max(0, ...points.map(p => p.Value));
    if (points.length < 2 || !max) return null;
    const root = svg("svg", { width: w, height: h, viewBox: "0 0 " + w + " " + h, class: "an-spark", "aria-hidden": "true" });
    gradientFill(root, id);
    runs(points, i => i / (points.length - 1) * w, v => h - 3 - v / max * (h - 7)).forEach(run => {
        if (run.length < 2) { svg("circle", { cx: run[0][0], cy: run[0][1], r: 1.6, class: "an-dot" }, root); return; }
        const line = smooth(run);
        svg("path", { d: line + " L" + run[run.length - 1][0] + "," + h + " L" + run[0][0] + "," + h + " Z", fill: "url(#" + id + ")" }, root);
        svg("path", { d: line, class: "an-line" }, root);
    });
    return root;
}

/** Counts a plain number up from zero. The final text is already in place, so it is right even if no frame runs. */
export function countUp(node, text) {
    const m = /^(\d[\d,]*)(\.\d+)?(%?)$/.exec(text);
    if (!m || still()) return;
    const target = parseFloat((m[1] + (m[2] || "")).replace(/,/g, "")), digits = m[2] ? m[2].length - 1 : 0;
    let start = 0;
    /** Frame. */
    const frame = now => {
        start = start || now;
        const t = Math.min(1, (now - start) / 650), v = target * (1 - Math.pow(1 - t, 3));
        node.textContent = t === 1 ? text : v.toLocaleString(S.numberStyle === "indian" ? "en-IN" : "en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: m[1].indexOf(",") >= 0 }) + m[3];
        if (t < 1 && node.isConnected) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
}

/** Change on the month before, only when the card shows the latest month of its trend and its note does not say. */
export function changeChip(c) {
    const t = c.Trend;
    if (!t || t.length < 2 || /(up|down|no change|same as) /.test(c.Note || "")) return null;
    const last = t[t.length - 1], before = t[t.length - 2];
    if (last.Hidden || before.Hidden || !before.Value || last.Text !== c.Value) return null;
    const percent = (last.Value - before.Value) / Math.abs(before.Value) * 100;
    const arrow = Math.abs(percent) < 0.05 ? "▬" : percent > 0 ? "▲" : "▼";
    return el("div", "chip", arrow + " " + Math.abs(percent).toFixed(1) + "% on " + before.Label);
}

/** Draw top. */
export function drawTop(body, r) {
    const trends = r.Cards.filter(c => c.Trend && c.Trend.length > 1);
    const first = trends.find(c => c.Label === S.chosenCard) || trends[0] || null;
    const heroHolder = el("div", "an-heroholder");
    const buttons = [];
    /** Select. */
    const select = card => {
        buttons.forEach(([b, c]) => b.setAttribute("aria-pressed", String(c === card)));
        heroHolder.textContent = "";
        add(heroHolder, hero(card, r));
    };

    if (r.Cards.length) {
        const row = el("div", "an-cards");
        r.Cards.forEach((c, i) => {
            const linked = trends.indexOf(c) >= 0;
            const card = el(linked ? "button" : "div", "an-card an-in");
            card.style.animationDelay = (i * 40) + "ms";
            const value = el("div", "v", c.Value);
            add(card, el("div", "l", c.Label), value, changeChip(c), el("div", "s", c.Note || " "), linked ? sparkline(c.Trend, "anSpark" + i) : null);
            if (linked) {
                card.type = "button";
                card.title = "Show the trend: " + c.TrendTitle;
                card.addEventListener("click", () => { S.chosenCard = c.Label; select(c); });
                buttons.push([card, c]);
            }
            countUp(value, c.Value);
            add(row, card);
        });
        add(body, row);
    }

    const wheel = r.Wheel ? wheelPanel(r) : null;
    if (!first && !wheel) return;
    add(body, add(el("div", "an-top" + (first && wheel ? " two" : "")), first ? heroHolder : null, wheel));
    if (first) select(first);
}

/** Hero. */
export function hero(card, r) {
    const panel = el("div", "an-panel an-hero an-in");
    const holder = el("div");
    let asTable = false;
    const toggle = linkButton("Show as table", () => { asTable = !asTable; fill(); });
    const range = el("div", "an-seg");
    range.setAttribute("role", "group");
    range.setAttribute("aria-label", "Months shown");
    const choices = [3, 6, 12];
    const buttons = choices.map(n => {
        const b = el("button", "", n + "M");
        b.type = "button";
        b.addEventListener("click", () => { S.months = n; fill(); });
        add(range, b);
        return b;
    });
    range.hidden = card.Trend.length <= 3;
    /** Fill. */
    function fill() {
        const points = card.Trend.slice(-S.months);
        buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(choices[i] === S.months)));
        toggle.textContent = asTable ? "Show as chart" : "Show as table";
        holder.textContent = "";
        hideTip();
        if (asTable) add(holder, tableOf(["Period", "Value"], [1], points.map(p => [p.Label, p.Text])));
        else add(holder, areaChart(points, card.TrendTitle));
    }
    add(panel, add(el("div", "an-herohead"),
        add(el("div"), el("h3", "", card.TrendTitle), el("div", "an-note", r.Subtitle)),
        add(el("div", "an-herotools"), toggle, range)), holder);
    if (card.Trend.some(p => p.Hidden)) add(panel, el("div", "an-note", "× marks a month hidden to protect individuals."));
    fill();
    return panel;
}

/** One series over time: smooth line, soft fill, and a crosshair that follows the pointer or the arrow keys. */
export function areaChart(points, title) {
    const wrap = el("div", "an-areawrap");
    const H = 340, left = 46, right = 14, top = 14, bottom = 26, n = points.length;
    // counts get whole-number gridlines (there is no such thing as 2.5 people)
    const top_ = niceMax(Math.max(0, ...points.map(p => p.High !== undefined ? p.High : p.Value)));
    const max = points.every(p => Number.isInteger(p.Value)) ? Math.ceil(top_ / 4) * 4 : top_;
    let width = 0, at = -1;

    /** Paint. */
    function paint() {
        wrap.textContent = "";
        const inner = Math.max(10, width - left - right), tall = H - top - bottom;
        /** X. */
        const X = i => left + (n === 1 ? inner / 2 : i / (n - 1) * inner);
        /** Y. */
        const Y = v => top + tall - v / max * tall;
        const root = svg("svg", { width: width, height: H, tabindex: 0, role: "img",
            "aria-label": title + ". " + points.map(p => p.Label + " " + p.Text).join(", ") }, wrap);
        gradientFill(root, "anHeroFill");
        [0, 0.25, 0.5, 0.75, 1].forEach((t, i) => {
            svg("line", { x1: left, x2: width - right, y1: Y(t * max), y2: Y(t * max), class: i ? "an-gridline" : "an-baseline" }, root);
            svg("text", { x: left - 8, y: Y(t * max) + 3.5, "text-anchor": "end", class: "an-tick" }, root).textContent = compact(t * max);
        });
        const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(inner / 54))));
        points.forEach((p, i) => {
            if ((n - 1 - i) % every) return;
            svg("text", { x: X(i), y: H - 7, "text-anchor": i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle", class: "an-tick" }, root).textContent = p.Label;
        });
        // forecast points (Forecast: true, with Low and High) are drawn apart: a shaded range and a dashed line
        const firstForecast = points.findIndex(p => p.Forecast);
        const real = firstForecast < 0 ? n - 1 : firstForecast - 1;
        if (firstForecast > 0) {
            const fut = points.slice(real);                       // the last real point, then the forecast
            const xs = fut.map((_, k) => X(real + k));
            const hi = fut.map((p, k) => [xs[k], Y(k ? p.High : p.Value)]);
            const lo = fut.map((p, k) => [xs[k], Y(k ? p.Low : p.Value)]).reverse();
            svg("path", { d: "M" + hi.map(q => q.join(",")).join(" L") + " L" + lo.map(q => q.join(",")).join(" L") + " Z", class: "an-band" }, root);
            svg("path", { d: smooth(fut.map((p, k) => [xs[k], Y(p.Value)])), class: "an-line heavy an-forecast" }, root);
        }
        runs(points.map(p => p.Forecast ? Object.assign({}, p, { Hidden: true }) : p), X, Y).forEach(run => {
            if (run.length < 2) { svg("circle", { cx: run[0][0], cy: run[0][1], r: 3.5, class: "an-dot" }, root); return; }
            const line = smooth(run);
            svg("path", { d: line + " L" + run[run.length - 1][0] + "," + Y(0) + " L" + run[0][0] + "," + Y(0) + " Z", fill: "url(#anHeroFill)", class: "an-fadein" }, root);
            svg("path", { d: line, class: "an-line heavy an-drawn", pathLength: 1 }, root);
        });
        points.forEach((p, i) => { if (p.Hidden) svg("text", { x: X(i), y: Y(0) - 4, "text-anchor": "middle", class: "an-tick" }, root).textContent = "×"; });
        const end = points[real];
        if (!end.Hidden) {
            svg("circle", { cx: X(real), cy: Y(end.Value), r: 4, class: "an-dot an-ping" }, root);
            svg("circle", { cx: X(real), cy: Y(end.Value), r: 4, class: "an-dot" }, root);
        }
        const rule = svg("line", { y1: top, y2: top + tall, class: "an-cross", visibility: "hidden" }, root);
        const mark = svg("circle", { r: 5, class: "an-mark", visibility: "hidden" }, root);

        /** Point. */
        function point(i) {
            at = Math.max(0, Math.min(n - 1, i));
            const p = points[at];
            rule.setAttribute("x1", X(at)); rule.setAttribute("x2", X(at)); rule.setAttribute("visibility", "visible");
            mark.setAttribute("cx", X(at)); mark.setAttribute("cy", Y(p.Hidden ? 0 : p.Value));
            mark.setAttribute("visibility", p.Hidden ? "hidden" : "visible");
            const box = root.getBoundingClientRect();
            tipAt(p.Label, p.Hidden ? "Hidden to protect individuals" : p.Text, box.left + X(at), box.top + Y(p.Hidden ? 0 : p.Value));
        }
        /** Clear. */
        const clear = () => { at = -1; rule.setAttribute("visibility", "hidden"); mark.setAttribute("visibility", "hidden"); hideTip(); };
        root.addEventListener("pointermove", e => point(Math.round((e.clientX - root.getBoundingClientRect().left - left) / inner * (n - 1))));
        root.addEventListener("pointerleave", clear);
        root.addEventListener("blur", clear);
        root.addEventListener("focus", () => point(n - 1));
        root.addEventListener("keydown", e => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            point(at + (e.key === "ArrowLeft" ? -1 : 1));
        });
    }

    // drawn at its real width, and again when that changes
    const watcher = new ResizeObserver(() => {
        if (!wrap.isConnected) { watcher.disconnect(); return; }
        const w = Math.floor(wrap.clientWidth);
        if (w > 0 && w !== width) { width = w; paint(); }
    });
    watcher.observe(wrap);
    return wrap;
}

/** Wheel panel. */
export function wheelPanel(r) {
    const w = r.Wheel;
    const selected = w.Selected ? w.Points.findIndex(p => p.Label === w.Selected) : -1;
    const wheel = AnalyticsWheel.create(w.Points, {
        selected: selected,
        canPick: i => !!w.Points[i].Drill,
        pick: i => {
            const d = w.Points[i].Drill;
            if (i === selected) { const f = Object.assign({}, S.query.Filters); Object.keys(d).forEach(k => { f[k] = ""; }); go({ Filters: f }); }
            else drill(d);
        }
    });
    return add(el("div", "an-panel an-wheelpanel an-in"), el("h3", "", w.Title), el("div", "an-note", w.Note), wheel, wheel.caption,
        el("div", "an-note", selected >= 0 ? "Select the lit wedge again to show them all." : "Select a wedge to show only that one."));
}

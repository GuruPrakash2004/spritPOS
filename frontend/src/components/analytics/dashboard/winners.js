// The top-three folder ("Employee of the Month" style) of the Analytical Dashboard.
import { add, avatar, el } from "./dom";

/**
 * Top three of anything (Winners: Kind, Period, Rank 1-3, Name, Code, Designation, Department, Score, Achievements, Note, Photo):
 * a frosted folder that opens onto three printed cards, each with a photo, medal, score ring and ticked reasons.
 */
export const ORDINAL = ["", "1st", "2nd", "3rd"];
/** Winners. */
export function winners(list) {
    const kinds = [];
    list.forEach(w => { let g = kinds.find(k => k.kind === w.Kind); if (!g) kinds.push(g = { kind: w.Kind, period: w.Period, items: [] }); g.items.push(w); });
    const wrap = el("div", "an-folders");
    kinds.forEach(g => add(wrap, folder(g)));
    return wrap;
}
/** Folder. */
export function folder(g) {
    let open = true;
    const prints = g.items.map(w => {
        const pct = Math.max(0, Math.min(100, parseFloat(w.Score) || 0));
        const medal = el("span", "an-medal", String(w.Rank));
        medal.title = (ORDINAL[w.Rank] || "") + " place";
        const ring = el("div", "an-pring");
        ring.style.setProperty("--pct", pct);
        add(ring, el("b", "", String(Math.round(pct))), el("small", "", "/ 100"));
        const photo = add(el("div", "an-pphotowrap"), add(el("div", "an-pphoto"), avatar(w.Name, "print", w.Photo), el("span", "an-pshade"), medal), ring);
        const cap = add(el("div", "an-pcap"), el("span", "an-pname", w.Name), el("span", "an-pcode", ORDINAL[w.Rank] || ("No. " + w.Rank)),
            el("span", "an-pdet", [w.Designation, w.Department].filter(Boolean).join(" \u00b7 ")));
        const facts = el("ul", "an-pfacts");
        (w.Achievements || []).slice(0, 3).forEach(t => add(facts, el("li", "", t)));
        const card = add(el("div", "an-print"), add(el("div", "an-pin"), photo, cap, add(el("div", "an-pscore"), el("b", "", String(w.Kind || "").replace("Employee of the ", "")), el("span", "", w.Code || "")), facts));
        card.classList.add("rk" + Math.min(3, w.Rank));
        return card;
    });
    const row = add(el("div", "an-prints"), ...prints);
    const cover = add(el("div", "an-fcover"), el("div", "an-fsheen"),
        add(el("div", "an-fhead"), el("h3", "", g.kind), el("p", "", g.period), el("p", "", "Top " + g.items.length)),
        el("div", "an-fclip"));
    const back = add(el("div", "an-fback"), add(el("div", "an-fbacklabel"), el("b", "", g.kind), document.createTextNode(g.period || "")));
    const fold = add(el("div", "an-fshell"), back, cover, el("div", "an-fspine"));
    const hint = el("button", "an-fhint");
    hint.type = "button";
    const stage = add(el("div", "an-folder open"), el("div", "an-fglow"), fold, row);
    const note = g.items[0] && g.items[0].Note ? el("div", "an-fnote", g.items[0].Note) : null;
    /** Place. */
    function place() {
        // closed: every print shrinks to fit inside the folder, under the cover, centred on it
        const f = fold.getBoundingClientRect();
        prints.forEach((c, i) => {
            c.style.setProperty("--dx", "0px"); c.style.setProperty("--dy", "0px"); c.style.setProperty("--s", "1");
            const r = c.getBoundingClientRect();
            if (!r.width || !r.height || !f.width) return;
            const k = Math.min((f.width * 0.78) / r.width, (f.height * 0.82) / r.height);
            c.style.setProperty("--s", k.toFixed(3));
            c.style.setProperty("--dx", (f.left + f.width * 0.535 - (r.left + r.width / 2) + (i - 1) * 3).toFixed(1) + "px");
            c.style.setProperty("--dy", (f.top + f.height / 2 - (r.top + r.height / 2) + (i - 1) * 4).toFixed(1) + "px");
            c.style.setProperty("--r", [-2.2, 1.4, -0.8][i % 3] + "deg");
        });
    }
    /** Sync. */
    function sync() {
        stage.classList.toggle("open", open);
        hint.textContent = "";
        add(hint, el("i"), document.createTextNode(open ? "Close file" : "Open file"));
        hint.setAttribute("aria-expanded", String(open));
    }
    /** Toggle. */
    function toggle() { open = !open; sync(); }
    hint.addEventListener("click", toggle);
    fold.addEventListener("click", toggle);
    sync();
    const box = add(el("section", "an-ffile"), stage, hint);
    if (note) add(box, note);
    requestAnimationFrame(() => { place(); requestAnimationFrame(place); });
    let t = 0;
    /** Place the prints again after a resize, and stop listening once the folder has left the page. */
    const onResize = () => { if (!box.isConnected) { window.removeEventListener("resize", onResize); return; } clearTimeout(t); t = setTimeout(place, 120); };
    window.addEventListener("resize", onResize);
    return box;
}

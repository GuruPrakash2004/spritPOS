// Small DOM helpers of the Analytical Dashboard drawing code (ported from the module's dashboard.js).


/** The element with this id. */
export const byId = id => document.getElementById(id);

/** El. */
export function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}
/** Add. */
export function add(parent, ...children) { children.forEach(c => { if (c) parent.appendChild(c); }); return parent; }
/** Link button. */
export function linkButton(text, onClick) {
    const b = el("button", "an-link", text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
}
/** Options. */
export function options(select, list, value) {
    select.textContent = "";
    list.forEach(([v, t]) => { const o = el("option", "", t); o.value = v; add(select, o); });
    select.value = String(value);
}
/** Message. */
export function message(kind, text) { add(byId("anMessages"), el("div", "an-msg " + kind, text)); }

/** Hue of. */
export function hueOf(text) {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
    return h;
}
// A photo, when the screen supplies its address (a point's or card's Photo), sits over the initials; without one the initials stay.
export const noPhoto = new Set();
/** Avatar. */
export function avatar(name, cls, photo) {
    const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/);
    const node = el("span", "an-avatar" + (cls ? " " + cls : ""), ((words[0] || "?")[0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase());
    node.style.setProperty("--h", hueOf(name));
    node.setAttribute("aria-hidden", "true");
    if (photo && !noPhoto.has(photo)) {
        const img = el("img");
        img.alt = "";
        img.loading = "lazy";
        img.addEventListener("error", () => { noPhoto.add(photo); img.remove(); });
        img.src = photo;
        node.appendChild(img);
    }
    return node;
}

/** Still. */
export const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Svg. */
export function svg(tag, attrs, parent) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(k => node.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(node);
    return node;
}

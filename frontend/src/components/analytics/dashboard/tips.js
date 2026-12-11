// The hover tip of the Analytical Dashboard's charts.
import { add, byId, el } from "./dom";

/** Hover. */
export function hover(node, label, value) {
    node.tabIndex = 0;
    node.setAttribute("aria-label", label + ": " + value);
    /** Show. */
    const show = e => {
        const box = node.getBoundingClientRect();
        tipAt(label, value, e.clientX !== undefined ? e.clientX : box.left + box.width / 2, e.clientY !== undefined ? e.clientY : box.top);
    };
    node.addEventListener("mousemove", show);
    node.addEventListener("focus", () => show({}));
    node.addEventListener("mouseleave", hideTip);
    node.addEventListener("blur", hideTip);
}
/** Hide tip. */
export function hideTip() { byId("anTip").hidden = true; }
/** Tip at. */
export function tipAt(label, value, x, y) {
    const tip = byId("anTip");
    tip.textContent = "";
    add(tip, el("b", "", value), el("span", "", label));
    tip.hidden = false;
    tip.style.left = Math.max(8, Math.min(x + 12, window.innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = Math.max(8, y - tip.offsetHeight - 10) + "px";
}

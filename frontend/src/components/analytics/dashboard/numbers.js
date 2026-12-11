// Number layout, axis maximums and table sort keys of the Analytical Dashboard.
import { S } from "./state";

/** Nice max. */
export function niceMax(v) {
    if (v <= 4) return 4;
    const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 4 ? 4 : m <= 5 ? 5 : 10) * p;
}
/** Compact. */
export function compact(v) {
    /** Trim. */
    const trim = n => String(Math.round(n * 10) / 10);
    if (S.numberStyle === "international") {
        if (Math.abs(v) >= 1e9) return trim(v / 1e9) + " B";
        if (Math.abs(v) >= 1e6) return trim(v / 1e6) + " M";
        if (Math.abs(v) >= 1e3) return trim(v / 1e3) + " K";
        return trim(v);
    }
    if (v >= 1e7) return trim(v / 1e7) + " Cr";
    if (v >= 1e5) return trim(v / 1e5) + " L";
    if (v >= 1e3) return trim(v / 1e3) + " K";
    return trim(v);
}
/** Number. */
export function number(v) { return Number(v).toLocaleString(S.numberStyle === "indian" ? "en-IN" : "en-US"); }

/** What a cell sorts by: dates as dates, "12,345" or "4 of 5" as numbers, anything else as text; blanks last. */
export function sortKey(text) {
    const t = text.trim();
    if (!t || t === "-" || /^hidden$/i.test(t)) return null;
    let m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(t);
    if (m) return Date.UTC(+m[3], m[2] - 1, +m[1]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return Date.parse(t);
    m = /^([A-Z][a-z]{2}) (\d{2})$/.exec(t);
    if (m) { const month = "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[1]); if (month >= 0) return Date.UTC(2000 + +m[2], month / 3, 1); }
    // a leading currency sign (₹, $, € ...) does not make a money figure text
    m = /^[+-]?\d[\d,]*(\.\d+)?(?=$|%| of )/.exec(t.replace(/^([+-]?)[^\d\s+-]{1,3}(?=\d)/, "$1"));
    return m ? parseFloat(m[0].replace(/,/g, "")) : t;
}
/** Compare keys. */
export function compareKeys(a, b, direction) {
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
    if (typeof a === "number" && typeof b === "number") return (a - b) * direction;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }) * direction;
}

/** A tighter top than niceMax, so the small steps of a waterfall are as tall as an axis from zero allows. */
export function closeMax(v) {
    const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
    return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(step => m <= step) || 10) * p;
}

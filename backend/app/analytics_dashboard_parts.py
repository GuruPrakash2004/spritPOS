"""The card, wheel, stacked, heat and table parts of a dashboard screen (methods of Screen)."""
from __future__ import annotations

from .analytics_dashboard_config import Card, Chart
from .analytics_dashboard_values import (LOCKED, MAX_PARTS, cell_text, fmt, mask, month_label, num, singular)
from .analytics_engine import text

class PartsMixin:
    """The card, wheel, stacked, heat and table parts of a dashboard screen (methods of Screen)."""

    def card(self, c: Card) -> dict:
        """Card."""
        rows = self.rows(c.tab, c.where)
        value = None if rows is None else self.measure(c.tab, rows, c.measure)
        out = {"Label": c.label, "Value": fmt(value, c.format, c.decimals, self.cfg), "Note": c.note, "Trend": None, "TrendTitle": c.trend_title}
        if c.trend_title and rows is not None:
            pts = []
            for m in self.months_for(c.tab):
                v = self.measure(c.tab, self.rows(c.tab, c.where, only_month=m), c.measure)
                pts.append({"Label": month_label(m), "Value": v or 0, "Text": fmt(v, c.format, c.decimals, self.cfg), "Hidden": False})
            out["Trend"] = pts if len(pts) > 1 else None
        return out

    def wheel(self) -> dict | None:
        """Wheel."""
        w = self.cfg.wheel
        if w is None or (w.views and self.view.key not in w.views) or self.held_back(w.tab, "wheel", (w.measure,), (w.group_by,)):
            return None
        # like softpay: the wheel keeps every wedge when one is chosen, and lights the chosen one
        drill = self.drill_for(w.tab, w.group_by, "")
        own = set(drill) if drill else set()
        rows = self.rows(w.tab, [], ignore=own)
        if not rows:
            return None
        groups = sorted(self.groups(w.tab, rows, w.group_by, w.measure), key=lambda g: -g[1])[:12]
        if len(groups) < 2:
            return None                   # one wedge would be a whole circle: nothing to compare
        pts = [{"Label": k, "Value": v, "Text": fmt(v, "number", 0, self.cfg), "Drill": self.drill_for(w.tab, w.group_by, k)} for k, v in groups]
        selected = self.chosen[next(iter(drill))] if drill else ""
        return {"Title": w.title, "Note": w.note, "Points": pts, "Selected": selected}

    def _stacked(self, c: Chart, out: dict, months: list[str], f) -> dict:
        """Stacked."""
        if c.parts:
            parts = c.parts
            series = [label for label, _ in parts]
        else:
            # the biggest values of the series column over these months become parts; the rest is "Other"
            i = self.col(c.tab, c.series)
            all_rows = [r for m in months for r in (self.rows(c.tab, c.where, only_month=m) or [])]
            totals = sorted(self.groups(c.tab, all_rows, c.series, c.measure), key=lambda g: -g[1]) if i is not None else []
            keep = [k for k, _ in totals[:MAX_PARTS - 1]] if len(totals) > MAX_PARTS else [k for k, _ in totals]
            series = keep + (["Other"] if len(totals) > len(keep) else [])
        for m in months:
            rows = self.rows(c.tab, c.where, only_month=m) or []
            if c.parts:
                values = [self.measure(c.tab, rows, pm) or 0.0 for _, pm in parts]
            else:
                by = dict(self.groups(c.tab, rows, c.series, c.measure))
                values = [by.get(k, 0.0) for k in series[:len(keep)]]
                if len(series) > len(keep):
                    values.append(sum(v for k, v in by.items() if k not in keep))
            total = sum(values)
            out["Points"].append({"Label": month_label(m), "Value": total, "Text": f(total), "Hidden": False,
                                  "Parts": values, "PartTexts": [f(v) for v in values]})
        out["Series"] = series
        return out

    def _heat(self, c: Chart, out: dict, rows: list[list]) -> dict:
        """Heat."""
        ri, ci = self.col(c.tab, c.group_by), self.col(c.tab, c.columns_by)
        if ri is None or ci is None:
            return out
        across = sorted({cell_text(r[ci]).strip() or "(blank)" for r in rows})
        heat_rows = []
        for label in sorted({cell_text(r[ri]).strip() or "(blank)" for r in rows}):
            mine = [r for r in rows if (cell_text(r[ri]).strip() or "(blank)") == label]
            cells = []
            for a in across:
                part = [r for r in mine if (cell_text(r[ci]).strip() or "(blank)") == a]
                v = self.measure(c.tab, part, c.measure) or 0
                drill = {**(self.drill_for(c.tab, c.group_by, label) or {}), **(self.drill_for(c.tab, c.columns_by, a) or {})}
                cells.append({"Value": round(v, 2), "Drill": drill or None})
            heat_rows.append({"Label": label, "Cells": cells})
        out["Kind"], out["HeatRows"], out["HeatColumns"] = "heat", heat_rows, across
        many = c.unit or "groups"                     # the word for the tiles in a block, e.g. "departments"
        out["AcrossMany"], out["AcrossOne"] = many, singular(many)
        out["Points"] = [{"Label": "", "Value": 0}]           # the board draws from HeatRows
        return out

    def table(self, c: Chart, key: str) -> dict:
        """Table."""
        rows = self.rows(c.tab, c.where)
        out = {"Title": c.title, "Columns": [], "Rows": [], "Numeric": [], "EmpIds": [], "Note": c.note,
               "Key": key, "Confidential": [], "CanUnlock": False}
        if rows is None:
            out["Note"] = f"The sheet has no tab {c.tab} yet."
            return out
        secret = self.viewer.secrets.get(c.tab.lower(), set())
        rules = {name: self.access.column_rule(self.viewer.roles, c.tab, name) if not self.viewer.admin else "allow" for name in c.fields}
        idx = [(name, i) for name in c.fields if rules[name] != "deny" and (i := self.col(c.tab, name)) is not None]
        locked = {name for name, _ in idx if name.lower() in secret}
        unlocked = bool(locked) and self.viewer.reveal == key and self.may_unlock() and self.viewer.decrypt is not None
        out["Confidential"] = [n for n, _ in idx if n in locked]
        out["CanUnlock"] = bool(locked) and self.may_unlock()
        if locked and not self.may_unlock() and self.access.requests:
            self.needs["confidential"] = "Confidential details"
        if c.sort and (si := self.col(c.tab, c.sort)) is not None:
            rows = sorted(rows, key=lambda r: (num(r[si]) is None, -(num(r[si]) or 0), cell_text(r[si])))
        shown = rows[:c.top or 50]
        out["Columns"] = [n for n, _ in idx]
        def show(name, v, row):
            """Show."""
            if name in locked:
                if not unlocked or text(v) == "":
                    return LOCKED if text(v) else ""
                plain = self.viewer.decrypt(c.tab, name, row)
                return "Cannot be read" if plain is None else plain
            if rules[name] == "mask":
                return mask(cell_text(v))
            kind = c.formats.get(name)
            n = num(v) if kind else None
            if n is None:
                return cell_text(v)
            return fmt(n, kind, 0 if kind == "number" and n.is_integer() else 2, self.cfg)
        out["Rows"] = [[show(name, r[i], r) for name, i in idx] for r in shown]
        out["Numeric"] = [k for k, (name, i) in enumerate(idx) if shown and name not in locked and rules[name] != "mask"
                          and all(num(r[i]) is not None for r in shown if text(r[i]) != "")]
        if len(rows) > len(shown):
            out["Note"] = (c.note + " " if c.note else "") + f"The first {len(shown)} of {len(rows)} rows are shown."
        return out

"""The Top 3 winners, the Top 3 items, the insight grids and the forecast of a dashboard screen (methods of Screen)."""
from __future__ import annotations

import datetime as dt

from . import analytics_insights as ins
from .analytics_dashboard_config import Chart, Measure, TopList
from .analytics_dashboard_values import (FORECAST_MONTHS, _condition, cell_text, drink_photo, fmt, mask, month_label, month_of)

class ListsMixin:
    """The Top 3 winners, the Top 3 items, the insight grids and the forecast of a dashboard screen (methods of Screen)."""

    def winners(self) -> tuple[list[dict], list[str]]:
        """Top 3 of each "top" list (softpay's Employee of the Month). Only for a viewer who sees the tab by name."""
        out: list[dict] = []
        lines: list[str] = []
        for t in self.cfg.top:
            if (t.views and self.view.key not in t.views) or self.tab(t.tab) is None:
                continue
            if t.item:
                got, said = self._top_items(t)
                out.extend(got)
                lines.extend(said)
                continue
            if self.level(t.tab) != "named":
                self.needs[f"named:{t.tab.lower()}"] = f"Names and details in {t.tab}"
                continue
            tab = self.tab(t.tab)
            cols = [t.subject, t.name, *[c for c in (t.code, t.department, t.designation) if c]]
            if any(c not in tab.index for c in cols) or any(c.column not in tab.index for p in t.points for c in p.where):
                self.warnings.append(f"{t.kind}: a column is not in tab {t.tab}: check dashboard.json.")
                continue
            month = self.chosen[self.month_filter.id] if self.month_filter else ""
            mcol = self.month_filter.column_for(t.tab, tab.header) if self.month_filter else None
            if mcol and not month:
                month = max((month_of(r[tab.index[mcol]]) for r in tab.rows), default="")
            rows = self.rows(t.tab, t.where, only_month=month if mcol else "") or []
            si = tab.index[t.subject]
            by: dict[str, list[list]] = {}
            for r in rows:
                by.setdefault(cell_text(r[si]).strip(), []).append(r)
            by.pop("", None)
            tests = [[_condition(tab.index[c.column], c) for c in p.where] for p in t.points]
            scored = []
            for who, rs in by.items():
                total = len(rs)
                good = [sum(1 for r in rs if all(f(r) for f in fs)) for fs in tests]
                score = sum(p.weight * g / total for p, g in zip(t.points, good))
                scored.append((-round(score, 4), -good[0], cell_text(rs[0][tab.index[t.name]]).lower(), rs, good, total))
            period = month_label(month) if month and mcol else ""
            if len(scored) < t.min_people:
                lines.append(f"{t.kind}: not enough people to choose from yet (needs {t.min_people}).")
                continue
            scored.sort(key=lambda x: x[:3])
            weights = sum(p.weight for p in t.points)
            top = scored[0][0]
            tied = sum(1 for x in scored if x[0] == top)
            first = scored[:t.limit]
            start = len(out)
            for rank, (neg, _, _, rs, good, total) in enumerate(first, 1):
                def get(c, r0=rs[0]):
                    """Get."""
                    return cell_text(r0[tab.index[c]]).strip() if c else ""
                code = get(t.code)
                out.append({"Kind": t.kind, "Rank": rank, "Period": period, "EmpId": 0, "Code": code, "Name": get(t.name),
                            "Department": get(t.department), "Designation": get(t.designation),
                            "Score": f"{-neg * 100 / weights:.0f}",
                            "Achievements": [(p.reason or "{label}: {good} of {total}").format(label=p.label, good=g, total=total)
                                             for p, g in zip(t.points, good)],
                            "Note": (f"Tied on {-top * 100 / weights:.0f} with {tied - 1} {'other' if tied == 2 else 'others'}. "
                                     "Ranked by the first score part, then name.") if rank == 1 and tied > 1 else "",
                            "Photo": t.photo.replace("{code}", code) if t.photo and code else ""})
            lines.append(f"{t.kind}{' for ' + period if period else ''}: {out[start]['Name']} (score {out[start]['Score']}).")
        return out, lines

    # ---- management insights (see insights.py)

    def _add_forecast(self, c: Chart, out: dict, months: list[str], f) -> None:
        """Add forecast."""
        values = [p["Value"] for p in out["Points"]]
        today = dt.date.today().strftime("%Y-%m")
        partial = months[-1] == today                  # this month is still in progress: its total is not comparable yet
        base = (values[:-1] if partial else values)[-FORECAST_MONTHS:]   # only the latest months drive the forecast
        ahead = c.forecast + (1 if partial else 0)
        fc = ins.forecast(base, ahead)
        if fc is None:
            out["Note"] = (out["Note"] + " " if out["Note"] else "") + "Forecast needs at least 4 months of history."
            return
        skip = 1 if partial else 0                     # the in-progress month is not forecast, only the months after it
        for k in range(skip, ahead):
            m = ins.add_months(months[-1], k + 1 - skip)
            out["Points"].append({"Label": month_label(m), "Value": fc.values[k], "Text": f(fc.values[k]) + " (forecast)", "Hidden": False,
                                  "Forecast": True, "Low": fc.low[k], "High": fc.high[k]})
        bt = ins.backtest((values[:-1] if partial else values)[-(FORECAST_MONTHS + 3):])   # same method: learn from 6 months, check on the next 3
        note = f"Dashed = forecast from the last {min(len(base), FORECAST_MONTHS)} months, the shaded band is the likely range (about 80%)."
        if partial:
            note += " This month is still in progress, so it is left out of the forecast."
        if bt:
            note += f" Back-test: the same method, learning from {FORECAST_MONTHS} months, was about {bt['mape']:.0f}% off on the {bt['months']} months after them."
            if bt["mape"] > 50:
                note += " That is a rough guide only: the monthly figures swing too much to predict well yet."
        out["Note"] = (out["Note"] + " " if out["Note"] else "") + note

    def _top_items(self, t: TopList) -> tuple[list[dict], list[str]]:
        """"Top 3 sevas of the month": rank the subjects (not people) by a measure, with how each moved."""
        tab = self.tab(t.tab)
        si = self.col(t.tab, t.subject)
        if si is None:
            return [], []
        mcol = self.month_filter.column_for(t.tab, tab.header) if self.month_filter else None
        month = self._month_choice(t.tab) if mcol else ""
        amount_col = self.cfg.insights.amount if self.cfg.insights and self.cfg.insights.tab.lower() == t.tab.lower() else ""

        def by_item(m: str) -> dict[str, list[list]]:
            """By item."""
            buckets: dict[str, list[list]] = {}
            for r in self.rows(t.tab, t.where, only_month=m) or []:
                k = cell_text(r[si]).strip()
                if k:
                    buckets.setdefault(k, []).append(r)
            return buckets
        now = by_item(month)
        prev = by_item(ins.add_months(month, -1)) if month else {}
        year = by_item(ins.add_months(month, -12)) if month else {}
        score = {k: (self.measure(t.tab, v, t.rank_by) or 0.0) for k, v in now.items()}
        period = month_label(month) if month else ""
        if len(score) < t.min_people:
            return [], [f"{t.kind}: not enough different items to choose from yet (needs {t.min_people})."]
        ranked = sorted(score, key=lambda k: (-score[k], k.lower()))[:t.limit]
        top = score[ranked[0]] or 1.0
        out = []
        shown: set[str] = set()   # photos already on this list's cards
        for rank, k in enumerate(ranked, 1):
            rows_k = now[k]
            money_rank = t.rank_by is not None and t.rank_by.kind != "count"
            facts = [f"{fmt(score[k], 'money', 0, self.cfg)} sales" if money_rank else f"{len(rows_k)} row{'s' if len(rows_k) != 1 else ''}"]
            for label, other in (("on " + month_label(ins.add_months(month, -1)), prev), ("on the same month last year", year)):
                before = (self.measure(t.tab, other.get(k, []), t.rank_by) or 0.0 if money_rank else len(other.get(k, []))) if month else 0
                change = ins.pct_change(score[k] if money_rank else len(rows_k), before) if before else None
                if change is not None:
                    facts.append(f"{'▲' if change >= 0 else '▼'} {abs(change):.0f}% {label}")
            if amount_col and not money_rank:
                total = self.measure(t.tab, rows_k, Measure("sum", amount_col))
                facts.append(f"{fmt(total, 'money', 0, self.cfg)} sales")
            r0 = rows_k[0]
            group = cell_text(r0[tab.index[t.department]]).strip() if t.department and t.department in tab.index else ""
            photo = drink_photo(f"{group} {k}", k, shown)
            shown.add(photo)
            out.append({"Kind": t.kind, "Rank": rank, "Period": period, "EmpId": 0, "Code": "", "Name": k,
                        "Department": cell_text(r0[tab.index[t.department]]).strip() if t.department and t.department in tab.index else "",
                        "Designation": "", "Score": f"{score[k] * 100 / top:.0f}", "Achievements": facts, "Note": "",
                        "Photo": t.photo.replace("{code}", photo) if t.photo else ""})
        return out, [f"{t.kind}{' for ' + period if period else ''}: {ranked[0]} ({fmt(score[ranked[0]], "money", 0, self.cfg) if money_rank else len(now[ranked[0]])} {"sales" if money_rank else "rows"})."]

    def insight_grids(self, c: Chart, key: str) -> list[dict]:
        """Insight grids."""
        i, model = self.cfg.insights, self.model()
        grids: list[dict] = []
        if i is None or model is None:
            self.warnings.append("insights: add an \"insights\" section to dashboard.json and run the transfer.")
            return grids

        def grid(part: str, title: str, columns: list[str], rows: list[list], numeric: list[int], note: str = "") -> None:
            """Grid."""
            grids.append({"Title": title, "Columns": columns, "Rows": rows, "Numeric": numeric, "EmpIds": [], "Note": note,
                          "Key": f"{key}:{part}", "Confidential": [], "CanUnlock": False})
        month = self._month_choice(i.tab, model["last_month"]) or model["last_month"]
        money = lambda v: "" if v is None else fmt(v, "money", 0, self.cfg)   # noqa: E731
        for part in c.show:
            if part == "growth":
                rows = []
                for g in ins.growth(model, month, i.fy_start_month):
                    change = "no earlier data" if g["change"] is None else f"{'▲' if g['change'] >= 0 else '▼'} {abs(g['change']):.1f}%"
                    rows.append([g["label"], money(g["now"]), money(g["before"]) if g["before"] is not None else "–", change])
                bt = model.get("backtest")
                grid("growth", f"Revenue growth · {month_label(month)}", ["Compare", "Now", "Before", "Change"], rows, [1, 2],
                     f"Amounts are {i.amount} from {i.tab}. " + (f"Back-test: next-months forecast was about {bt['mape']:.0f}% off on the last {bt['months']} months." if bt else
                                                                  "Back-test needs about 8 months of history."))
            elif part == "promote":
                rows = [[p["item"], p["group"], p["why"]] for p in ins.promote(model, month, unit=i.unit)]
                grid("promote", f"Worth promoting in {month_label(ins.add_months(month, 1))}", ["Item", "Where", "Why"], rows, [],
                     "" if rows else "Nothing stands out yet: this needs a year of history (same month last year) or two months of rising sales.")
            elif part == "stockoutlook":
                if not i.stock.get("tab") or self.tab(i.stock["tab"]) is None:
                    self.warnings.append("insights: stockoutlook needs insights.stock (tab, item, qoh) and that tab in the sheet.")
                    continue
                out = ins.stock_outlook(model, self._viewer_dicts(i.stock["tab"]), i.stock, dt.date.today())
                if not out["have_history"]:
                    grid("stockrun", "Stock outlook", ["Item"], [], [], "Not enough sales history yet to judge how fast items sell.")
                    continue
                notes = f"Selling rate learned from {len(out['months'])} normal months of sales ({month_label(out['months'][0])} to {month_label(out['months'][-1])})."
                if out["left_out"]:
                    notes += f" Left out as unusually quiet: {', '.join(month_label(m) for m in out['left_out'])}."
                fmt_d = lambda d: "–" if d is None else f"{d:.0f}"   # noqa: E731
                run = sorted((r for r in out["rows"] if r["status"] in ("Order now", "Order soon")), key=lambda r: (r["days"], r["item"]))
                grid("stockrun", f"Running out soon ({len(run)} items)", ["Item", "Group", "Status", "In stock", "Sells / day", "Days left", "Suggested order"],
                     [[r["item"], r["group"], r["status"], f"{r['qoh']:.0f}", f"{r['rate']:.1f}", fmt_d(r["days"]), str(r["order"])] for r in run[:30]], [3, 4, 5, 6],
                     notes + " Suggested order covers 30 days of selling.")
                slow = sorted((r for r in out["rows"] if r["status"] in ("Not moving", "Over-stocked")), key=lambda r: (-r["value"], r["item"]))
                grid("stockslow", f"Slow or over-stocked ({len(slow)} items)", ["Item", "Group", "Status", "In stock", "Sells / day", "Days of stock", "Stock value"],
                     [[r["item"], r["group"], r["status"], f"{r['qoh']:.0f}", f"{r['rate']:.1f}", fmt_d(r["days"]), money(r["value"])] for r in slow[:30]], [3, 4, 5, 6],
                     "Biggest stock value first. Not moving = nothing sold in the months above; over-stocked = more than 180 days of selling in stock.")
            elif part == "pairs":
                rows = [[p["a"], p["b"], str(p["support"]), f"{p['confidence']}%", f"{p['lift']:.1f}x"] for p in model["pairs"][:12]]
                grid("pairs", "Booked together", ["Devotees who booked", "Often also book", "Devotees", "Chance", "Lift"], rows, [2, 3, 4],
                     f"Only pairs seen for at least {model['min_support']} different devotees are listed. Lift above 1 means more often than chance."
                     if rows else f"No pair has been booked by {model['min_support']} different devotees yet.")
            elif part == "renewals":
                if self.level(i.tab) != "named":
                    self.needs[f"named:{i.tab.lower()}"] = f"Names and details in {i.tab}"
                    continue
                rows = []
                phone_rule = "allow" if self.viewer.admin else self.access.column_rule(self.viewer.roles, i.tab, i.phone) if i.phone else "allow"
                for r in ins.renewals(self._dicts(i.tab), i, month):
                    phone = "" if phone_rule == "deny" else mask(cell_text(r["phone"])) if phone_rule == "mask" else cell_text(r["phone"])
                    rows.append([r["name"] or r["who"], phone, r["item"], r["date"]])
                grid("renewals", f"Due for a renewal call · booked in {month_label(ins.add_months(month, -12))}",
                     ["Devotee", "Mobile", "Seva", "Booked on"], rows, [],
                     "" if rows else "No one yet: this needs bookings from the same month last year.")
            elif part == "staffing":
                if not i.calendar_tab or self.tab(i.calendar_tab) is None:
                    self.warnings.append("insights: staffing needs calendarTab and calendarDate.")
                    continue
                rows = [[d["date"], d["weekday"], str(d["booked"]), f"{d['usual']:.1f}"]
                        for d in ins.staffing(model, self._viewer_dicts(i.calendar_tab), i, dt.date.today())]
                grid("staffing", "Busiest days in the next 4 weeks", ["Date", "Weekday", "Seva days booked", "Usual for this weekday"], rows, [2, 3],
                     "" if rows else "No seva days are booked in the next 4 weeks.")
        return grids

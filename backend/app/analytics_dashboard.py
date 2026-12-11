"""Builds one dashboard "screen" from the sheet and config/dashboard.json, in the shape softpay's dashboard script
draws (Cards with Trend, Wheel, Charts with Points, Grids). Every figure comes from the Google Sheet."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

from . import analytics_insights as ins
from .analytics_dashboard_config import Chart, Condition, DashboardConfig, Filter, Measure
from .analytics_dashboard_lists import ListsMixin
from .analytics_dashboard_parts import PartsMixin
from .analytics_dashboard_values import (MISSING, NEEDS_NAMES, TREND_MONTHS, _condition, cell_text, fmt, month_label, month_of, num)
from .analytics_sheetdata import Snapshot, Tab


@dataclass
class Query:
    view: str
    filters: dict[str, str]          # filter id -> chosen value ("" = all)


@dataclass
class Viewer:
    """Who is looking. grants: approved requests still running ("named:<tab>", "confidential")."""
    roles: set[str]
    admin: bool = False
    grants: set[str] = field(default_factory=set)
    secrets: dict[str, set[str]] = field(default_factory=dict)   # tab -> secret (encrypted) columns, lower case
    reveal: str = ""                 # "<view key>:<chart number>": the table whose secret cells may be decrypted
    decrypt: object = None           # callable(tab, column, row) -> plain text or None


class Screen(ListsMixin, PartsMixin):
    """Works out one answer. Rows are filtered per tab: a filter applies to a tab only when that tab has its column."""

    def __init__(self, cfg: DashboardConfig, snap: Snapshot, query: Query, roles: set[str], can_refresh: bool,
                 viewer: Viewer | None = None, instance: str = "", retrain: bool = False):
        """Init."""
        self.cfg, self.snap, self.roles, self.can_refresh = cfg, snap, roles, can_refresh
        self.instance, self._retrain, self._model_cache = instance, retrain, None
        self.viewer = viewer or Viewer(roles=set(roles), admin=can_refresh)
        self.access = cfg.access
        self.warnings: list[str] = []
        self.needs: dict[str, str] = {}          # what was held back -> what the user could ask for
        self._base: dict[str, list[list]] = {}   # tab -> the rows this viewer's figures may use
        self.left_out: dict[str, int] = {}       # tab -> people left out of totals by the privacy guard
        self.ignored: set[str] = set()           # filters not applied for this viewer
        self.month_filter = next((f for f in cfg.filters if f.type == "month"), None)
        self.views = [v for v in cfg.views if self._allowed(v.roles)]
        self.view = next((v for v in self.views if v.key == query.view), self.views[0] if self.views else None)
        self.options = {f.id: self._options(f) for f in cfg.filters}
        self.chosen: dict[str, str] = {}
        for f in cfg.filters:
            want = str(query.filters.get(f.id, "") if query.filters.get(f.id) is not None else "")
            values = [o[0] for o in self.options[f.id]]
            if f.id not in query.filters and f.type == "month" and f.default == "latest" and values:
                want = self._latest_month(f, values)
            self.chosen[f.id] = want if want in values else ""

    def _latest_month(self, f: Filter, values: list[str]) -> str:
        """The month a "latest" filter opens on: the newest month of the first tab it names. Looking at every tab would
        pick a future month as soon as one tab holds upcoming dates (e.g. seva days booked ahead)."""
        for name in f.columns:
            t = self.snap.tabs.get(name.lower())
            col = f.column_for(name, t.header) if t is not None else None
            if col is not None:
                newest = max((month_of(r[t.index[col]]) for r in t.rows), default="")
                if newest in values:
                    return newest
        return values[0]

    def _allowed(self, roles: set[str]) -> bool:
        """Allowed."""
        return not roles or bool(roles & self.roles)

    # ---- access

    def level(self, tab: str) -> str:
        """named | totals | none for this viewer on this tab."""
        if self.viewer.admin or f"named:{tab.lower()}" in self.viewer.grants:
            return "named"
        return self.access.level_for(self.viewer.roles, tab)

    def may_unlock(self) -> bool:
        """May unlock."""
        return self.viewer.admin or bool(self.viewer.roles & self.access.confidential_roles) or "confidential" in self.viewer.grants

    def safe_columns(self, tab: str) -> set[str] | None:
        """For a totals viewer of a person tab with access.dimensions: the only columns it may be sliced by."""
        if self.level(tab) != "totals" or tab.lower() not in self.access.subjects:
            return None
        return self.access.dimensions.get(tab.lower())

    def held_back(self, tab: str, kind: str = "", measures: tuple = (), slices: tuple = ()) -> bool:
        """True when this card or chart is not shown to this viewer (and notes what they could ask for)."""
        lvl = self.level(tab)
        if lvl == "named":
            return False
        safe = self.safe_columns(tab)
        sliced_safely = safe is None or all(c in safe for c in slices if c)
        if lvl == "totals" and kind not in NEEDS_NAMES and not any(m.kind in ("min", "max") for m in measures) and sliced_safely:
            return False
        self.needs[f"named:{tab.lower()}"] = f"Names and details in {tab}"
        return True

    def _dimensions(self, tab: str, t: Tab) -> list:
        """Every way the dashboard can slice this tab: filter columns, the month, group-by columns and where tests.
        People who look the same in all of them can only ever be counted together."""
        cols: set[str] = set()
        tests = []
        safe = self.access.dimensions.get(tab.lower())
        month_col = self.month_filter.column_for(tab, t.header) if self.month_filter else None
        if safe is not None:
            # only the listed columns (and the month); everything else is held back for totals viewers
            cols = {c for c in safe if c in t.index} | ({month_col} if month_col else set())
            return [(lambda r, i=t.index[c]: month_of(r[i])) if c == month_col else (lambda r, i=t.index[c]: cell_text(r[i]).strip())
                    for c in sorted(cols)]
        for f in self.cfg.filters:
            c = f.column_for(tab, t.header)
            if c:
                cols.add(c)
        w = self.cfg.wheel
        if w and w.tab.lower() == tab.lower():
            cols.add(w.group_by)
        for v in self.cfg.views:
            for item in v.cards + v.charts:
                if item.tab.lower() != tab.lower():
                    continue
                cols.update(x for x in (getattr(item, "group_by", ""), getattr(item, "columns_by", ""), getattr(item, "series", "")) if x)
                for cond in item.where:
                    if cond.column in t.index:
                        tests.append(_condition(t.index[cond.column], cond))
        getters = []
        for c in sorted(cols):
            if c in t.index:
                i = t.index[c]
                getters.append((lambda r, i=i: month_of(r[i])) if c == month_col else (lambda r, i=i: cell_text(r[i]).strip()))
        return getters + tests

    def base(self, tab_name: str) -> list[list] | None:
        """The rows this viewer's figures may use. On a person tab at "totals" level, people whose group (everyone
        who looks the same in every way the dashboard can slice the tab) is smaller than minGroup are left out of
        every figure. So no total, and no difference between totals, can show one or two people."""
        key = tab_name.lower()
        if key in self._base:
            return self._base[key]
        t = self.tab(tab_name)
        if t is None:
            return None
        rows = t.rows
        subject = self.access.subjects.get(key)
        if subject and self.level(tab_name) == "totals":
            if subject not in t.index:
                self.warnings.append(f"Tab {tab_name} has no column {subject} (access.subjects), so its figures are hidden.")
                rows = []
            else:
                si = t.index[subject]
                dims = self._dimensions(tab_name, t)
                signature: dict[str, set] = {}
                for r in rows:
                    signature.setdefault(cell_text(r[si]).strip(), set()).add(tuple(d(r) for d in dims))
                frozen = {p: frozenset(sig) for p, sig in signature.items()}
                size = Counter(frozen.values())
                small = {p for p, sig in frozen.items() if size[sig] < self.access.min_group or not p}
                if small:
                    self.left_out[tab_name] = len(small)
                    rows = [r for r in rows if cell_text(r[si]).strip() not in small]
        self._base[key] = rows
        return rows

    # ---- data access

    def tab(self, name: str) -> Tab | None:
        """Tab."""
        return self.snap.tabs.get(name.lower())

    def _options(self, f: Filter) -> list[tuple[str, str]]:
        """Options."""
        seen: set[str] = set()
        for name, t in self.snap.tabs.items():
            col = f.column_for(name, t.header)
            if col is None:
                continue
            i = t.index[col]
            for r in t.rows:
                v = month_of(r[i]) if f.type == "month" else cell_text(r[i]).strip()
                if v and v != "Hidden":
                    seen.add(v)
        if f.type == "month":
            return [(m, month_label(m)) for m in sorted(seen, reverse=True)]
        return [(v, v) for v in sorted(seen, key=lambda s: (num(s) is None, num(s) or 0, s.lower()))]

    def rows(self, tab_name: str, where: list[Condition], skip_month: bool = False, only_month: str = "",
             ignore: set[str] = frozenset()) -> list[list] | None:
        """Rows."""
        t = self.tab(tab_name)
        if t is None:
            return None
        base = self.base(tab_name)
        safe = self.safe_columns(tab_name)
        tests = []
        for f in self.cfg.filters:
            col = f.column_for(tab_name, t.header)
            if col is None or f.id in ignore:
                continue
            if safe is not None and f.type == "value" and col not in safe:
                if self.chosen[f.id]:
                    self.ignored.add(f"{f.label} does not apply to the {tab_name} figures at your access level.")
                continue
            i = t.index[col]
            if f.type == "month":
                value = only_month or ("" if skip_month else self.chosen[f.id])
                if value:
                    tests.append(lambda r, i=i, value=value: month_of(r[i]) == value)
            elif self.chosen[f.id]:
                tests.append(lambda r, i=i, value=self.chosen[f.id]: cell_text(r[i]).strip() == value)
        for c in where:
            if c.column not in t.index:
                self.warnings.append(f"Column {c.column} is not in tab {tab_name}.")
                return []
            tests.append(_condition(t.index[c.column], c))
        return [r for r in base if all(test(r) for test in tests)]

    def col(self, tab_name: str, column: str) -> int | None:
        """Col."""
        t = self.tab(tab_name)
        if t is None or column not in t.index:
            if t is not None:
                self.warnings.append(f"Column {column} is not in tab {tab_name}: check dashboard.json or run the transfer.")
            return None
        return t.index[column]

    def measure(self, tab_name: str, rows: list[list], m: Measure) -> float | None:
        """Measure."""
        if m.kind == "count":
            return float(len(rows))
        i = self.col(tab_name, m.column)
        if i is None:
            return None
        if m.kind == "distinct":
            return float(len({cell_text(r[i]).strip() for r in rows} - {""}))
        values = [v for r in rows if (v := num(r[i])) is not None]
        if not values:
            return 0.0 if m.kind == "sum" else None
        return {"sum": sum(values), "avg": sum(values) / len(values), "min": min(values), "max": max(values)}[m.kind]

    def months_for(self, tab_name: str) -> list[str]:
        """Months of this tab's month column, oldest first, ending at the chosen month, at most TREND_MONTHS."""
        f = self.month_filter
        t = self.tab(tab_name)
        if f is None or t is None:
            return []
        col = f.column_for(tab_name, t.header)
        if col is None:
            return []
        i = t.index[col]
        months = sorted({m for r in t.rows if (m := month_of(r[i]))})
        if self.chosen[f.id]:
            months = [m for m in months if m <= self.chosen[f.id]]
        return months[-TREND_MONTHS:]

    def drill_for(self, tab_name: str, column: str, value: str) -> dict | None:
        """The filter a click on this group would set, when one filters this column."""
        t = self.tab(tab_name)
        for f in self.cfg.filters:
            if f.type == "value" and t is not None and f.column_for(tab_name, t.header) == column:
                return {f.id: value}
        return None

    def groups(self, tab_name: str, rows: list[list], column: str, m: Measure) -> list[tuple[str, float]]:
        """Groups."""
        i = self.col(tab_name, column)
        if i is None:
            return []
        buckets: dict[str, list[list]] = {}
        for r in rows:
            buckets.setdefault(cell_text(r[i]).strip() or "(blank)", []).append(r)
        out = [(k, self.measure(tab_name, v, m)) for k, v in buckets.items()]
        return [(k, v) for k, v in out if v is not None]

    # ---- the answer

    def build(self) -> dict:
        """Build."""
        if self.view is None:
            return {"Error_": "You have no dashboard view. Ask the administrator for access."}
        filters = [{"Id": f.id, "Label": f.label, "Type": f.type, "Value": self.chosen[f.id],
                    "Options": [list(o) for o in self.options[f.id]]} for f in self.cfg.filters]
        cards = [self.card(c) for c in self.view.cards
                 if self._allowed(c.roles) and not self.held_back(c.tab, "card", (c.measure,), tuple(w.column for w in c.where))]
        charts, grids = [], []
        for n, c in enumerate(self.view.charts):
            slices = (c.group_by, c.columns_by, c.series, *[w.column for w in c.where])
            if not self._allowed(c.roles) or self.held_back(c.tab, c.kind, (c.measure, *[m for _, m in c.parts]), slices):
                continue
            if c.kind == "insights":
                grids.extend(self.insight_grids(c, f"{self.view.key}:{n}"))
            elif c.kind == "table":
                grids.append(self.table(c, f"{self.view.key}:{n}"))
            else:
                charts.append(self.chart(c))
        wheel = self.wheel()
        winners, summary = self.winners()
        held = len(self.needs)
        active = [f"{f.label}: {month_label(self.chosen[f.id]) if f.type == 'month' else self.chosen[f.id]}"
                  for f in self.cfg.filters if self.chosen[f.id]]
        missing = sorted({x.tab for x in self.view.cards + self.view.charts if self.tab(x.tab) is None})
        if missing:
            self.warnings.insert(0, "The sheet has no tab " + ", ".join(missing) + " yet. Run Transfer to Google Sheets.")
        notes = []
        for tab, n in self.left_out.items():
            notes.append(f"To protect individuals, {n} {'person' if n == 1 else 'people'} in groups smaller than "
                         f"{self.access.min_group} {'is' if n == 1 else 'are'} left out of the {tab} figures.")
        if held:
            notes.append("Some charts need more access and are not shown.")
        notes.extend(sorted(self.ignored))
        requestable = [] if not self.access.requests else [{"Value": k, "Label": v} for k, v in self.needs.items()]
        return {
            "Error_": "", "Title": self.cfg.title,
            "Subtitle": self.view.name + (" · " + " · ".join(active) if active else "") + (" · " + self.cfg.subtitle if self.cfg.subtitle else ""),
            "AsOf": self.snap.as_of, "View": self.view.key, "Views": [{"Key": v.key, "Name": v.name} for v in self.views],
            "Filters": filters, "CanRefresh": self.can_refresh, "NumberStyle": self.cfg.number_style,
            "Cards": cards, "Wheel": wheel, "Winners": winners, "Summary": summary, "Charts": charts, "Grids": grids, "Notes": notes,
            "Warnings": list(dict.fromkeys(self.warnings)), "Requestable": requestable,
            "CanApprove": self.viewer.admin or bool(self.viewer.roles & self.access.approvers),
            "PinSeconds": self.access.confidential_seconds,
        }

    def _dicts(self, tab_name: str) -> list[dict]:
        """Dicts."""
        t = self.tab(tab_name)
        return [dict(zip(t.header, r)) for r in t.rows] if t is not None else []

    def _viewer_dicts(self, tab_name: str) -> list[dict]:
        """Every row this viewer's figures may use, whatever the filters (filters narrow a chart, not what is learned).
        A viewer who does not see the tab by name gets the privacy guard's rows, so nothing learned from the people the
        guard leaves out can reach them (subtracting it from a chart would reveal those people's totals)."""
        t = self.tab(tab_name)
        if t is None:
            return []
        if self.level(tab_name) == "named":
            return self._dicts(tab_name)
        rows = self.rows(tab_name, [], ignore={f.id for f in self.cfg.filters}) or []
        return [dict(zip(t.header, r)) for r in rows]

    def model(self) -> dict | None:
        """The stored model, trained again when a transfer brought new data (or an admin pressed Refresh)."""
        i = self.cfg.insights
        if i is None or self.tab(i.tab) is None:
            return None
        if self._model_cache is not None:
            return self._model_cache
        from . import analytics_store as store
        calendar = self._viewer_dicts(i.calendar_tab) if i.calendar_tab and self.tab(i.calendar_tab) else None
        if self.level(i.tab) != "named":
            # learned from this viewer's rows only, and never stored or shared with anyone else
            m = ins.train(self._viewer_dicts(i.tab), i, calendar)
            m["as_of"] = self.snap.as_of
            self._model_cache = m
            return m
        m = None if (self._retrain or not self.instance) else store.get_model(self.instance)
        if m is None or m.get("as_of") != self.snap.as_of or m.get("v") != ins.MODEL_VERSION:
            m = ins.train(self._dicts(i.tab), i, calendar)
            m["as_of"] = self.snap.as_of
            if self.instance:
                store.save_model(self.instance, m)
        self._model_cache = m
        return m

    def _month_choice(self, tab_name: str, fallback: str = "") -> str:
        """The month filter's choice, else the newest month of this tab."""
        f = self.month_filter
        if f is not None and self.chosen.get(f.id):
            return self.chosen[f.id]
        t = self.tab(tab_name)
        col = f.column_for(tab_name, t.header) if (f is not None and t is not None) else None
        if col is None:
            return fallback
        return max((month_of(r[t.index[col]]) for r in t.rows), default=fallback)

    def chart(self, c: Chart) -> dict:
        """Chart."""
        out = {"Title": c.title, "Heading": c.heading, "Note": c.note, "Kind": c.kind, "Style": "", "Points": [],
               "Unit": c.unit, "Wide": c.wide}
        if self.tab(c.tab) is None:
            out["Note"] = f"The sheet has no tab {c.tab} yet."
            return out
        f = lambda v: fmt(v, c.format, c.decimals, self.cfg)   # noqa: E731

        if c.by_month and c.kind in ("columns", "line", "stacked"):
            months = self.months_for(c.tab)
            if not months:
                out["Note"] = (c.note + " " if c.note else "") + "This chart needs a month filter that covers tab " + c.tab + "."
            if c.kind == "stacked":
                return self._stacked(c, out, months, f)
            for m in months:
                v = self.measure(c.tab, self.rows(c.tab, c.where, only_month=m), c.measure)
                out["Points"].append({"Label": month_label(m), "Value": v or 0, "Text": f(v), "Hidden": False})
            if c.kind == "line":
                out["Kind"] = "line"
                if c.forecast and months:
                    self._add_forecast(c, out, months, f)
            return out

        rows = self.rows(c.tab, c.where) or []
        if c.kind in ("columns", "bars", "share"):
            groups = self.groups(c.tab, rows, c.group_by, c.measure)
            top = c.top or 12
            groups.sort(key=lambda g: -g[1])
            if len(groups) > top:
                out["Note"] = (c.note + " " if c.note else "") + f"The top {top} of {len(groups)} are shown."
                groups = groups[:top]
            if c.kind == "columns":            # columns read left to right in the groups' own order
                groups.sort(key=lambda g: (num(g[0]) is None, num(g[0]) or 0, g[0].lower()))
            out["Points"] = [{"Label": k, "Value": v, "Text": f(v), "Hidden": False, "Drill": self.drill_for(c.tab, c.group_by, k)}
                             for k, v in groups]
            if c.kind == "share":
                out["Kind"], out["Style"] = "bars", "share"
            return out
        if c.kind == "heat":
            return self._heat(c, out, rows)
        if c.kind == "bands":
            i = self.col(c.tab, c.column)
            values = [v for r in rows if i is not None and (v := num(r[i])) is not None]
            edges = c.bins
            for k in range(len(edges) - 1):
                lo, hi = edges[k], edges[k + 1]
                last = k == len(edges) - 2
                n = sum(1 for v in values if lo <= v < hi or (last and v == hi))
                out["Points"].append({"Label": f"{fmt(lo, c.format, 0, self.cfg)}–{fmt(hi, c.format, 0, self.cfg)}",
                                      "Value": n, "Text": str(n), "Hidden": False})
            outside = sum(1 for v in values if v < edges[0] or v > edges[-1])
            out["Kind"], out["Style"] = "columns", "bands"
            out["Tiles"] = [{"Label": "Counted", "Value": str(len(values) - outside), "Note": "in these bands"},
                            {"Label": "Outside", "Value": str(outside), "Note": "below or above"},
                            {"Label": "Blank", "Value": str(len(rows) - len(values)), "Note": "no number"}]
            return out
        if c.kind == "quality":
            total = len(rows)
            for name in c.fields:
                i = self.col(c.tab, name)
                if i is None:
                    continue
                filled = sum(1 for r in rows if cell_text(r[i]).strip().lower() not in MISSING)
                share = round(filled / total * 100) if total else 0
                out["Points"].append({"Label": name, "Value": share, "Text": f"{share}%", "Of_": total, "Hidden": False})
            out["Points"].sort(key=lambda p: p["Value"])
            out["Kind"], out["Style"] = "columns", "quality"
            return out
        return out

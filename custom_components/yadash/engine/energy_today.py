"""Today's energy cost from the Energy dashboard preferences (pure Python: the sensor in sensor.py feeds it recorder data).

The day is the local day (start = local midnight). For every source of the Energy dashboard (all grid import and export tariffs, gas):
  1. its cost / compensation statistic (stat_cost / stat_compensation), else the cost sensor Home Assistant makes for it itself
     (energy/info `cost_sensors`, what the dashboard shows), summed over today's hours;
  2. else each recorder interval's energy change times its active tariff (price entity history, or the fixed price)."""
from __future__ import annotations

from math import isfinite
from typing import Any

from .ev_cost import _tariff_average

ENTITY = "sensor.yadash_energy_today"


def _unit_factor(unit: str | None) -> float:
    """Price per kWh from a price in `unit` (EUR/kWh, EUR/MWh, EUR/Wh): the factor to multiply by."""
    u = (unit or "").lower()
    if u.endswith("/mwh"): return 0.001
    if u.endswith("/wh"): return 1000.0
    return 1.0


def grid_export_flows(source: dict) -> list[dict]:
    """Read old flow_to lists and unified grid sources with separate export tariffs."""
    if flows := source.get("flow_to"):
        return flows
    if not source.get("stat_energy_to"):
        return []
    return [{
        "stat_energy_to": source["stat_energy_to"],
        "stat_compensation": source.get("stat_compensation"),
        "entity_energy_price": source.get("entity_energy_price_export"),
        "number_energy_price": source.get("number_energy_price_export"),
    }]


def plan(prefs: dict | None) -> dict[str, list[dict]]:
    """Collect every grid import, grid export and gas meter with its own cost statistic and tariff."""
    out: dict[str, list[dict]] = {"import": [], "export": [], "gas": []}
    for s in (prefs or {}).get("energy_sources", []) or []:
        t = s.get("type")
        if t == "grid":
            for f in (s.get("flow_from") or ([s] if s.get("stat_energy_from") else [])):
                if f and f.get("stat_energy_from"):
                    out["import"].append({"energy": f["stat_energy_from"], "cost": f.get("stat_cost"), "price": f.get("entity_energy_price"), "fixed": f.get("number_energy_price")})
            for f in grid_export_flows(s):
                if f and f.get("stat_energy_to"):
                    out["export"].append({"energy": f["stat_energy_to"], "cost": f.get("stat_compensation"), "price": f.get("entity_energy_price"), "fixed": f.get("number_energy_price")})
        elif t == "gas" and s.get("stat_energy_from"):
            out["gas"].append({"energy": s["stat_energy_from"], "cost": s.get("stat_cost"), "price": s.get("entity_energy_price"), "fixed": s.get("number_energy_price")})
    return out


def has_sources(prefs: dict | None) -> dict[str, bool]:
    p = plan(prefs)
    return {"grid": bool(p["import"] or p["export"]), "gas": bool(p["gas"])}


def cost_stat(item: dict, cost_sensors: dict | None) -> str | None:
    """The statistic that holds this source's cost: the one set in the preferences, else Home Assistant's own cost sensor."""
    return item.get("cost") or (cost_sensors or {}).get(item["energy"])


def wanted(p: dict[str, list[dict]], cost_sensors: dict | None) -> dict[str, list[str]]:
    """What to read: energy statistics, cost statistics and price entities."""
    en, co, pr = [], [], []
    for items in p.values():
        for it in items:
            en.append(it["energy"])
            c = cost_stat(it, cost_sensors)
            if c: co.append(c)
            if it.get("price"): pr.append(it["price"])
    return {"energy": sorted(set(en)), "cost": sorted(set(co)), "price": sorted(set(pr))}


def total(rows: list[tuple[float, float]] | None, start: float, end: float | None = None) -> float | None:
    """Sum of the changes of today. rows = [(start timestamp of the hour or 5-minute step, change)]; None = no data at all."""
    r = [c for t, c in rows or [] if t >= start and (end is None or t < end) and c is not None]
    return round(sum(r), 6) if r else None


def hourly_prices(points: list[tuple[float, float]], start: float, end: float) -> dict[float, float]:
    """Time-weighted mean price per hour from the price entity's state changes: points = [(timestamp, price)] sorted, the first at or before `start`
    (the state the day began with). Returns {hour start: price}."""
    pts = sorted(p for p in points or [] if p[1] is not None)
    out: dict[float, float] = {}
    if not pts: return out
    h = start - (start % 3600) if start % 3600 else start   # the hour grid (local hours that are no whole UTC hours: the rows carry their own starts)
    while h < end:
        h2 = h + 3600; acc = 0.0; span = 0.0
        for i, (t, v) in enumerate(pts):
            t2 = pts[i + 1][0] if i + 1 < len(pts) else end
            a, b = max(t, h), min(t2, h2)
            if b > a: acc += v * (b - a); span += b - a
        if span: out[h] = acc / span
        elif h < pts[0][0]: out[h] = pts[0][1]   # before the first known state: that state
        h = h2
    return out


def _price_at(item, timestamp, end, prices, now_price, units, history):
    e = item.get("price")
    if e:
        if e in history:
            v = _tariff_average(*history[e], timestamp, min(timestamp + 300, end) if end is not None else timestamp + 300)
        else:
            v = (prices.get(e) or {}).get(timestamp - timestamp % 3600)
            if v is None: v = now_price.get(e)
        if v is not None and isfinite(v):
            return v * _unit_factor(units.get(e))
    if item.get("fixed") not in (None, ""):
        v = float(item["fixed"])
        if isfinite(v):
            return v
    return None


JUMP = 100.0   # kWh (or m³ of gas) in one 5-minute step: no home uses that. Such a change is a statistics glitch (an imported or restarted sum), never real use.


def _sane(rows: list | None) -> list:
    return [(t, c) for t, c in rows or [] if c is None or abs(c) <= JUMP]


def compute(p: dict[str, list[dict]], start: float, end: float | None, energy: dict[str, list], cost: dict[str, list], prices: dict[str, dict[float, float]] | None = None,
            now_price: dict[str, float] | None = None, cost_sensors: dict | None = None, units: dict[str, str] | None = None,
            *, price_history: dict[str, list[tuple[float, float | None]]] | None = None) -> dict[str, Any]:
    """Today's costs and energy totals from recorder intervals and price history.

    price_history maps each tariff entity to its timestamped states. Hourly prices and
    current prices are also accepted for callers without interval tariff history.
    """
    prices = prices or {}; now_price = now_price or {}; units = units or {}
    history = {}
    for entity, rows in (price_history or {}).items():
        if rows:
            times, values = zip(*sorted(dict(rows).items()))
            history[entity] = (times, tuple(v if v is not None and isfinite(v) else None for v in values))
    energy = {k: _sane(v) for k, v in (energy or {}).items()}   # a lifetime total that shows up as one change (e.g. -11831 kWh) would wreck today's kWh and cost
    res: dict[str, Any] = {}
    incomplete = set()
    for kind in ("import", "export", "gas"):
        amount = money = None
        for it in p.get(kind) or []:
            rows = [(t, change) for t, change in energy.get(it["energy"], [])
                    if t >= start and (end is None or t < end) and change is not None]
            if rows:
                amount = (amount or 0) + sum(change for _, change in rows)
            c = cost_stat(it, cost_sensors)
            m = total(cost.get(c), start, end) if c else None
            if rows:
                # A recorded zero is authoritative. Only fill missing intervals.
                covered = {t for t, value in cost.get(c) or [] if value is not None} if c else set()
                parts = [] if m is None else [m]
                for timestamp, change in rows:
                    if timestamp in covered:
                        continue
                    price = _price_at(it, timestamp, end, prices, now_price, units, history)
                    if price is None and change:
                        incomplete.add(kind)
                        break
                    if price is not None:
                        parts.append(change * price)
                else:
                    if parts:
                        m = round(sum(parts), 6)
            if m is not None:
                money = (money or 0) + m
        res[kind + "_amount"] = None if amount is None else round(amount, 3)
        res[kind + "_cost"] = None if money is None or kind in incomplete else round(money, 4)
    imp, comp, gas = res["import_cost"], res["export_cost"], res["gas_cost"]
    res["import_kwh"], res["export_kwh"], res["gas_amount"] = res.pop("import_amount"), res.pop("export_amount"), res.pop("gas_amount")
    res["compensation"] = res.pop("export_cost")
    res["electricity_cost"] = None if incomplete & {"import", "export"} or (imp is None and comp is None) else round((imp or 0) - (comp or 0), 4)
    parts = [x for x in (res["electricity_cost"], gas) if x is not None]
    res["cost"] = round(sum(parts), 4) if parts and not incomplete else None
    return res

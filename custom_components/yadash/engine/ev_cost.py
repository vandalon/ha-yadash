"""EV charge cost (pure Python: the sensor in sensor.py feeds it recorder data).

Within each recorder interval, weight the price by how long each tariff was active.
Group the result in quarter-hour or hourly periods to calculate solar share:
    cost = EV energy x (1 - solar share) x the energy-weighted price
Solar share (fair share: the car gets the same share of solar power as the whole house in that period):
    solar used = solar production - export (at least 0); house use = grid import + solar production - export (+ battery out - battery in)
    share = solar used / house use, clamped to 0..1. No solar sensor: share 0. Solar power is free.
A session: periods with charging, with gaps of at most one hour between them."""
from __future__ import annotations

from bisect import bisect_right
from typing import Any

ENTITY = "sensor.yadash_ev_charge_cost"
GAP = 3600.0   # s without charging that ends a session
MIN_KWH = 0.005   # less than this in a period is no charging (meter noise)


def sources(prefs: dict | None) -> dict[str, list[str]]:
    """The energy statistics of the Energy dashboard: {"import", "export", "solar", "battery_out", "battery_in"}."""
    out: dict[str, list[str]] = {"import": [], "export": [], "solar": [], "battery_out": [], "battery_in": []}
    for s in (prefs or {}).get("energy_sources", []) or []:
        t = s.get("type")
        if t == "grid":
            out["import"] += [f["stat_energy_from"] for f in (s.get("flow_from") or ([s] if s.get("stat_energy_from") else [])) if f and f.get("stat_energy_from")]
            out["export"] += [f["stat_energy_to"] for f in (s.get("flow_to") or ([s] if s.get("stat_energy_to") else [])) if f and f.get("stat_energy_to")]
        elif t == "solar" and s.get("stat_energy_from"): out["solar"].append(s["stat_energy_from"])
        elif t == "battery":
            if s.get("stat_energy_from"): out["battery_out"].append(s["stat_energy_from"])
            if s.get("stat_energy_to"): out["battery_in"].append(s["stat_energy_to"])
    return out


def step_of(price: list[tuple[float, float | None]]) -> int:
    """Display quarter-hour periods for quarter-hour tariffs, allowing for delayed reports."""
    for t, _ in price or []:
        quarter = round(t / 900)
        if quarter % 4 and abs(t - quarter * 900) <= 60:
            return 900
    return 3600


def _sum(rows: dict[str, list], ids: list[str], start: float, end: float, step: int) -> dict[float, float]:
    """5-minute changes of several statistics, summed per period start."""
    out: dict[float, float] = {}
    for i in ids:
        for t, ch in rows.get(i) or []:
            if not start <= t < end or not _valid_change(ch): continue
            k = start + (t - start) // step * step
            out[k] = out.get(k, 0.0) + ch
    return out


def _valid_change(change: float | None) -> bool:
    return change is not None and 0 <= change < 100


def has_meter_data(rows: dict[str, list], meters: list[str], start: float, end: float) -> bool:
    """Every configured meter has reported at least one usable value in this window."""
    return bool(meters) and all(any(start <= t < end and _valid_change(ch) for t, ch in rows.get(meter, [])) for meter in meters)


def _tariff_average(times: tuple[float, ...], values: tuple[float | None, ...], start: float, end: float) -> float | None:
    """Apply each tariff only to the part of the recorder interval where it was active."""
    index = bisect_right(times, start)
    if not index:
        return None
    pos, weighted = start, 0.0
    while pos < end:
        price = values[index - 1]
        if price is None:
            return None
        edge = min(end, times[index]) if index < len(times) else end
        weighted += (edge - pos) * price
        pos = edge
        index += 1
    return weighted / (end - start)


def periods(start: float, end: float, ev: list[str], src: dict[str, list[str]], rows: dict[str, list], price: list[tuple[float, float | None]], factor: float = 1.0) -> list[dict[str, Any]]:
    """Every period with EV energy: {t, kwh, share, price, cost}. factor: price unit -> per kWh."""
    step = step_of(price)
    E = _sum(rows, ev, start, end, 300)
    S = {k: _sum(rows, src.get(k) or [], start, end, step) for k in ("import", "export", "solar", "battery_out", "battery_in")}
    times, values = zip(*sorted(dict(price).items())) if price else ((), ())
    rates = {}
    bounds = {}
    for t, kwh in sorted(E.items()):
        if kwh <= 0 or not start <= t < end:
            continue
        key = start + (t - start) // step * step
        bounds[key] = (bounds[key][0] if key in bounds else t, t)
        total, weighted = rates.get(key, (0.0, 0.0))
        p = _tariff_average(times, values, t, min(t + 300, end))
        rates[key] = (total + kwh, None if p is None or weighted is None else weighted + kwh * p)
    out = []
    for t, (kwh, weighted) in rates.items():
        if kwh < MIN_KWH: continue
        g = lambda k: S[k].get(t, 0.0)   # noqa: E731
        used = max(0.0, g("solar") - g("export")); house = g("import") + g("solar") - g("export") + g("battery_out") - g("battery_in")
        share = min(1.0, max(0.0, used / house)) if house > 0 else (1.0 if used > 0 else 0.0)
        p = weighted / kwh if weighted is not None else None
        grid = kwh * (1 - share)
        cost = grid * p * factor if p is not None else (0.0 if grid == 0 else None)
        out.append({"t": t, "first": bounds[t][0], "last": bounds[t][1], "kwh": kwh, "share": share, "price": p, "cost": cost})
    return out


def summary(ps: list[dict], day_start: float, now: float) -> dict[str, Any]:
    """Today's cost and kWh, the days before today (for the month) and the last session (active when it charged in the last hour)."""
    today = [p for p in ps if p["t"] >= day_start]; before = [p for p in ps if p["t"] < day_start]
    sess: list[dict] = []
    for p in ps:
        if sess and p["first"] - sess[-1]["last"] > GAP: sess = []
        sess.append(p)
    r = lambda x: round(x, 4)   # noqa: E731
    def cost(rows):
        return None if any(p["cost"] is None for p in rows) else r(sum(p["cost"] for p in rows))
    return {"cost": cost(today), "kwh": r(sum(p["kwh"] for p in today)),
            "solar_kwh": r(sum(p["kwh"] * p["share"] for p in today)), "before": cost(before),
            "session_cost": cost(sess), "session_kwh": r(sum(p["kwh"] for p in sess)),
            "session_start": sess[0]["first"] if sess else None, "session_active": bool(sess) and now - sess[-1]["last"] <= GAP}


def month_days(prev: dict | None, day: str, cost: float | None, yesterday: str | None = None, yesterday_cost: float | None = None) -> dict[str, float]:
    """The cost per day of this month (stored on the sensor, restored after a restart): today and, when known, yesterday; other months go."""
    m = day[:7]
    out = {k: v for k, v in (prev or {}).items() if str(k)[:7] == m and isinstance(v, (int, float))}
    if yesterday and yesterday[:7] == m and yesterday_cost is not None: out[yesterday] = round(yesterday_cost, 4)
    if cost is not None: out[day] = round(cost, 4)
    return out

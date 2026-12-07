"""A made-up but natural household: the same numbers for the live sensors and for the past (backfill.py).

Every value is a function of the time, with fixed "random" noise per 5-minute slot, so a restart gives the same past.
House power is low at night with peaks in the morning and the evening; solar follows the season and a cloud factor
per day; grid = house - solar. Energy totals are the 5-minute sums of the power from START, so they always rise."""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

SLOT = 300   # seconds
TZ = ZoneInfo("Europe/Amsterdam")   # replaced by the Home Assistant time zone in setup
START = date(2026, 1, 1)
BASE = {"import": 9000.0, "export": 2500.0, "solar": 4000.0, "bat_out": 1500.0, "bat_in": 1700.0}   # kWh on START


def set_tz(name: str) -> None:
    global TZ
    TZ = ZoneInfo(name); _day_total.cache_clear()


def _noise(n: float) -> float:   # 0..1, the same for the same n
    return math.sin(n * 12.9898 + 78.233) * 43758.5453 % 1


def _g(h: float, mid: float, sd: float) -> float:
    return math.exp(-((h - mid) / sd) ** 2 / 2)


def local(t: float) -> datetime:
    return datetime.fromtimestamp(t, TZ)


def fridge(t: float) -> float:
    return 85 + 10 * _noise(t // SLOT) if (t // 60) % 50 < 18 else 2.0


def dishwasher(t: float) -> float:
    d = local(t); m = d.hour * 60 + d.minute
    if 20 * 60 <= m < 21 * 60 + 40 and d.toordinal() % 3 != 1:   # two days in three, from 20:00
        return 2050.0 if (m < 20 * 60 + 25 or 21 * 60 + 5 <= m < 21 * 60 + 20) else 65.0
    return 0.6


def tv(t: float) -> float:
    d = local(t); h = d.hour + d.minute / 60
    on = 18.5 <= h < 23.2 or (d.weekday() >= 5 and 9 <= h < 11.5)
    return 105 + 20 * _noise(t // SLOT + 7) if on else 0.8


def house(t: float) -> float:
    d = local(t); h = d.hour + d.minute / 60; day = d.toordinal()
    f = 0.85 + 0.3 * _noise(day)
    base = 170 + 900 * _g(h, 7.3, 0.6) + 300 * _g(h, 12.6, 0.8) + 1500 * _g(h, 18.1, 0.45) + 450 * _g(h, 20.5, 1.4) + 120 * _g(h, 23, 0.6)
    return round(base * f + 120 * (_noise(t // SLOT + 3) - 0.5) + fridge(t) + dishwasher(t) + tv(t), 0)


def solar(t: float) -> float:
    d = local(t); h = d.hour + d.minute / 60; doy = d.timetuple().tm_yday
    season = math.cos(2 * math.pi * (doy - 172) / 365)   # 1 in June, -1 in December
    length = 12.2 + 4.4 * season; rise = 13.2 - length / 2   # sun up 8:45-16:30 in December, 5:30-22:00 in June (Dutch summer time)
    x = (h - rise) / length
    if not 0 < x < 1: return 0.0
    cloud = 0.25 + 0.75 * _noise(d.toordinal() + 0.5)
    peak = 3600 * (0.6 + 0.35 * season) * cloud   # a 4 kWp roof
    return round(peak * math.sin(math.pi * x) ** 1.6 * (0.85 + 0.3 * _noise(t // SLOT + 11)), 0)


def grid(t: float) -> float:
    return house(t) - solar(t)


def battery(t: float) -> float:
    """Home battery power in W, positive = it gives power (evening and night), negative = it charges (morning and midday)."""
    h = local(t).hour + local(t).minute / 60
    return round(1200 * math.sin(2 * math.pi * (h - 15) / 24), 1)


def battery_soc(t: float) -> float:   # % : lowest at 03:00, highest at 15:00
    h = local(t).hour + local(t).minute / 60
    return round(50 - 45 * math.cos(2 * math.pi * (h - 3) / 24), 1)


def _flow(kind: str, t: float) -> float:   # W in the slot that starts at t
    if kind == "solar": return solar(t)
    if kind in ("bat_out", "bat_in"): b = battery(t); return max(b, 0.0) if kind == "bat_out" else max(-b, 0.0)
    g = grid(t)
    return max(g, 0.0) if kind == "import" else max(-g, 0.0)


def _midnight(d: date) -> float:
    return datetime(d.year, d.month, d.day, tzinfo=TZ).timestamp()


@lru_cache(maxsize=4096)
def _day_total(kind: str, d: date) -> float:
    a, b = _midnight(d), _midnight(d + timedelta(days=1))
    return sum(_flow(kind, s) for s in range(int(a), int(b), SLOT)) * SLOT / 3600 / 1000


@lru_cache(maxsize=4)
def _before(kind: str, d: date) -> float:   # kWh from START to midnight of d
    return sum(_day_total(kind, START + timedelta(days=i)) for i in range((d - START).days))


def energy(kind: str, t: float) -> float:
    """kWh total at time t (import, export or solar)."""
    d = local(t).date(); a = _midnight(d); s = a; e = 0.0
    while s + SLOT <= t:
        e += _flow(kind, s); s += SLOT
    e = (e + _flow(kind, s) * (t - s) / SLOT) * SLOT / 3600 / 1000
    return round(BASE[kind] + _before(kind, d) + e, 3)


def price(t: float) -> float:
    """EUR/kWh for the hour of t: cheap at night and at midday, expensive in the morning and evening."""
    d = local(t); h = d.hour
    p = 0.21 + 0.07 * _g(h, 8, 1.2) + 0.12 * _g(h, 18.5, 1.6) - 0.06 * _g(h, 13, 2) - 0.04 * _g(h, 3, 2.5)
    return round(p * (0.9 + 0.2 * _noise(d.toordinal() + 0.25)) + 0.015 * (_noise(d.toordinal() * 24 + h) - 0.5), 4)


def prices_of(day: date) -> list[dict]:
    a = _midnight(day)
    return [{"time": datetime.fromtimestamp(a + i * 3600, TZ).isoformat(), "price": price(a + i * 3600 + 1)} for i in range(24)]



# room: (mean °C, daily swing, heated in the morning/evening, mean humidity %)
ROOMS = {"living": (20.5, 1.2, True, 48), "bedroom": (17.5, 1.0, False, 55), "kelder": (13.0, 0.3, False, 72),
         "hobby": (19.0, 1.5, True, 45), "garage": (8.0, 2.0, False, 65)}


def temperature(room: str, t: float) -> float:
    m, sw, heat, _h = ROOMS[room]; d = local(t); h = d.hour + d.minute / 60
    v = m + sw * math.sin(2 * math.pi * (h - 9) / 24) + (1.2 * (_g(h, 7.5, 1) + _g(h, 19, 2)) if heat else 0)
    return round(v + 0.6 * (_noise(d.toordinal() + len(room)) - 0.5) + 0.15 * (_noise(t // SLOT + len(room)) - 0.5), 1)


def humidity(room: str, t: float) -> float:
    m = ROOMS[room][3]; d = local(t); h = d.hour + d.minute / 60
    v = m - 4 * math.sin(2 * math.pi * (h - 9) / 24) + (8 * _g(h, 7.3, 0.4) if room == "bedroom" else 0)
    return round(v + 6 * (_noise(d.toordinal() * 3 + len(room)) - 0.5) + 1.0 * (_noise(t // SLOT + 5 + len(room)) - 0.5), 0)

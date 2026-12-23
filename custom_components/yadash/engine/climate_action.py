"""Heating or cooling, for a climate device that does not say it (no hvac_action) while it is in an automatic mode (heat_cool, auto).
Any brand: it uses only the climate's own temperatures, its recent history and, when there is one, an outdoor temperature.
The YADASH sensor (sensor.py ClimateActionSensor) holds the result; the tile badge shows it (bubble.climate_mode_badge)."""
from __future__ import annotations

AUTO = ("heat_cool", "auto")
MARGIN = 1.0     # degrees around the target: inside it the target says little (a room a little warmer than the target can still be heated)
OUTDOOR = 5.0    # degrees between outdoor and indoor: colder outside rules out cooling, warmer outside rules out heating
SURE = 2.0       # the score a side needs to be shown

def action_sensor_id(climate_id: str) -> str:
    return "sensor.yadash_" + climate_id.split(".", 1)[1] + "_action"


def needs_estimate(attrs: dict) -> bool:
    """A climate that reports no hvac_action and has an automatic mode."""
    return "hvac_action" not in (attrs or {}) and any(m in ((attrs or {}).get("hvac_modes") or []) for m in AUTO)


def estimate(mode: str, cur, low, high, outdoor, prev: str | None) -> str:
    """The mode to show: in an automatic mode "heat" or "cool" when the signs together say so, else the mode itself (amber).
    All signs count together, as points for heat and for cool:
      - the target: more than MARGIN below it 2 points heat, above it 2 points cool; inside the margin half a point to the nearer side
      - history: the last result (kept by the sensor) 1.5 points
      - outdoor: OUTDOOR degrees colder than the room rules out cool (and 2 points heat); that much warmer rules out heat (and 2 points cool)
    A side needs SURE points and more than the other side."""
    if mode not in AUTO: return mode
    if cur is None: return prev if prev in ("heat", "cool") else mode
    pts = {"heat": 0.0, "cool": 0.0}
    if low is not None and cur < low - MARGIN: pts["heat"] += 2
    elif high is not None and cur > high + MARGIN: pts["cool"] += 2
    elif low is not None and cur < low: pts["heat"] += .5
    elif high is not None and cur > high: pts["cool"] += .5
    if prev in pts: pts[prev] += 1.5
    if outdoor is not None and outdoor <= cur - OUTDOOR: pts["heat"] += 2; pts["cool"] = float("-inf")
    if outdoor is not None and outdoor >= cur + OUTDOOR: pts["cool"] += 2; pts["heat"] = float("-inf")
    side = max(pts, key=pts.get); other = "cool" if side == "heat" else "heat"
    return side if pts[side] >= SURE and pts[side] > pts[other] else mode

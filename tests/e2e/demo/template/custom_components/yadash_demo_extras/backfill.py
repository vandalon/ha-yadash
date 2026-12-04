"""Seven days of past states and hourly statistics for the model.py sensors, so the graphs are full right away.

Runs 30 seconds after every start: it adds a state every 5 minutes where the history has none (the first start, or
while Home Assistant was off) and writes the hourly and 5-minute statistics again (the same numbers: model.py has no randomness)."""
from __future__ import annotations

import asyncio
import bisect
import logging
import time
from datetime import UTC, datetime

from homeassistant.components.recorder import get_instance
from homeassistant.components.recorder.db_schema import States, StatesMeta, StatisticsShortTerm
from homeassistant.components.recorder.models import StatisticMeanType
from homeassistant.components.recorder.statistics import async_import_statistics
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.recorder import session_scope

from .model import SLOT

_LOG = logging.getLogger(__name__)
DAYS = 7


def schedule(hass, entry):
    async def run(_now):
        try:
            await _run(hass, entry)
        except Exception:  # noqa: BLE001 - demo data only: log and go on
            _LOG.exception("backfill failed")
    entry.async_on_unload(async_call_later(hass, 30, run))


def _states(inst, rows, start, end):
    added = 0
    with session_scope(session=inst.get_session()) as s:
        for eid, fn in rows:
            meta = s.query(StatesMeta.metadata_id).filter(StatesMeta.entity_id == eid).scalar()
            if not meta: continue
            have = sorted(ts for (ts,) in s.query(States.last_updated_ts).filter(States.metadata_id == meta, States.last_updated_ts >= start))
            new = []
            for t in range(int(start), int(end), SLOT):
                i = bisect.bisect_left(have, t)
                if i < len(have) and have[i] < t + SLOT: continue   # this slot has a state already
                new.append(States(metadata_id=meta, state=str(fn(t)), last_updated_ts=t, last_changed_ts=None, last_reported_ts=None, old_state_id=None, attributes_id=None, origin_idx=0))
            s.add_all(new); added += len(new)
    return added


async def _run(hass, entry):
    from .sensor import LIVE
    inst = get_instance(hass)
    await inst.async_db_ready
    reg = er.async_get(hass)
    ids = {e.unique_id: e.entity_id for e in er.async_entries_for_config_entry(reg, entry.entry_id)}
    rows = [(ids[f"{dev}_{key}"], fn, unit, dc, sc) for dev, key, _n, unit, dc, sc, fn, _p in LIVE if f"{dev}_{key}" in ids]
    while time.time() % SLOT < 40 or time.time() % 3600 < 70:   # not while the recorder makes the statistics of the slot (hour) that just ended
        await asyncio.sleep(10)
    now = time.time(); start = (now - DAYS * 86400) // SLOT * SLOT
    n = await inst.async_add_executor_job(_states, inst, [(r[0], r[1]) for r in rows], start, now // SLOT * SLOT)
    h0, h1 = int(start // 3600 * 3600 + 3600), int(now // 3600 * 3600)   # every full hour of the window
    for eid, fn, unit, dc, sc in rows:
        total = sc == "total_increasing"
        meta = {"source": "recorder", "statistic_id": eid, "name": None, "unit_of_measurement": unit, "has_sum": total,
                "mean_type": StatisticMeanType.NONE if total else StatisticMeanType.ARITHMETIC,
                "unit_class": {"power": "power", "energy": "energy", "temperature": "temperature"}.get(str(dc) if dc else "", None)}
        stats = []
        for h in range(h0, h1, 3600):
            st = datetime.fromtimestamp(h, UTC)
            if total:
                v = fn(h + 3600); stats.append({"start": st, "state": v, "sum": v})   # sum = the meter total: the same after every start
            else:
                vs = [fn(h + i * SLOT) for i in range(3600 // SLOT)]
                stats.append({"start": st, "mean": sum(vs) / len(vs), "min": min(vs), "max": max(vs)})
        async_import_statistics(hass, meta, stats)
        short = []   # the 5-minute statistics too: the YADASH "Today" cost reads them
        for t in range(int(start), int(now // SLOT * SLOT), SLOT):   # up to the last finished slot: the recorder goes on from its sum
            st = datetime.fromtimestamp(t, UTC)
            if total:
                v = fn(t + SLOT); short.append({"start": st, "state": v, "sum": v})
            else:
                v = fn(t); short.append({"start": st, "mean": v, "min": v, "max": v})
        inst.async_import_statistics(dict(meta), short, StatisticsShortTerm)
    _LOG.info("backfill: %d past states, statistics for %d sensors", n, len(rows))

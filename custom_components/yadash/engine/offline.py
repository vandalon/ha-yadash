"""Offline devices, found in Python every few minutes (sensor.py OfflineDevicesSensor) instead of a live template that read every state:
that template re-rendered on every state change of the house, in every alert sensor. Same rules as the template it replaces (and as
packages/offline_devices.yaml), per DEVICE: one connectivity binary_sensor decides, else all its relevant entities are unavailable;
only after 10 minutes; disabled devices, ignored devices and ignored entities left out; a media player or remote counts only when loud."""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

RELEVANT = ("light", "switch", "sensor", "binary_sensor", "cover", "climate", "lock", "fan", "media_player", "vacuum", "camera", "humidifier",
            "water_heater", "siren", "alarm_control_panel", "device_tracker", "remote", "valve", "lawn_mower")
OFFLINE_AFTER = timedelta(minutes=10)
SCAN_EVERY = timedelta(minutes=5)


def scan(states: dict[str, tuple[str, dict, datetime]], ent_dev: dict[str, str], dev_ents: dict[str, list[str]], devices: dict[str, dict[str, Any]],
         ign_e: set[str], ign_d: set[str], loud: set[str], now: datetime) -> list[dict[str, str]]:
    """states: entity id -> (state, attributes, last_changed); ent_dev: entity id -> device id; dev_ents: device id -> its enabled entities;
    devices: device id -> {"name", "disabled", "area"}. Returns [{"n": name, "d": device id, "a": area name}] in the order of the old template."""
    lim = now - OFFLINE_AFTER
    ids = sorted(states)
    cand = [ent_dev[e] for e in ids if states[e][0] == "unavailable" and ent_dev.get(e)]
    cand += [ent_dev[e] for e in ids if e.startswith("binary_sensor.") and states[e][1].get("device_class") == "connectivity" and states[e][0] != "on" and ent_dev.get(e)]
    out, seen = [], set()
    for d in cand:
        if d in seen or d in ign_d: continue
        seen.add(d)
        dv = devices.get(d) or {}
        if dv.get("disabled"): continue
        ents = [e for e in dev_ents.get(d, []) if e not in ign_e]
        st = lambda e: states.get(e) or (None, {}, None)
        conn = [e for e in ents if e.startswith("binary_sensor.") and st(e)[1].get("device_class") == "connectivity"]
        rel = [e for e in ents if e.split(".")[0] in RELEVANT and st(e)[1].get("restored") is not True]
        rel = [e for e in rel if e.split(".")[0] not in ("media_player", "remote")] + [e for e in rel if e in loud]
        un = [e for e in rel if st(e)[0] == "unavailable"]
        if len(conn) == 1:
            off = st(conn[0])[0] in ("off", "unavailable") and st(conn[0])[2] < lim
        else:
            off = bool(rel) and len(un) == len(rel) and all(st(e)[2] < lim for e in un)
        if off: out.append({"n": dv.get("name"), "d": d, "a": dv.get("area") or ""})
    return out


FAILED_STATES = {"setup_error": "failed", "migration_error": "failed", "failed_unload": "failed", "setup_retry": "retry"}


def failed_integrations(entries, prev: dict[str, dict[str, str]]) -> dict[str, dict[str, str]]:
    """entries: (entry id, title, domain, state value, reason, disabled) per config entry; prev: the result of the last scan.
    Returns entry id -> {"k": "integration", "n", "m", "i", "s"}. Each retry passes through setup_in_progress: an entry that was listed
    stays listed then, else the alert count goes 1 -> 0 -> 1 at every retry."""
    out = {}
    for eid, title, dom, st, reason, off in entries:
        if off: continue
        if st in FAILED_STATES:
            s = FAILED_STATES[st]
            out[eid] = {"k": "integration", "n": title or dom, "m": reason or ("Retrying setup" if s == "retry" else "Setup failed"), "i": dom, "s": s}
        elif st == "setup_in_progress" and eid in prev: out[eid] = prev[eid]
    return out

"""Alert ignore list: entities and devices you never want in the alerts, by id (the Ignore button) or by glob pattern."""
from __future__ import annotations

from fnmatch import fnmatchcase
from typing import Any, Iterable


def clean_patterns(patterns: Iterable[Any] | str | None) -> list[str]:
    """The patterns as a list: one per line (a text) or per item, trimmed, empty ones left out."""
    if isinstance(patterns, str): patterns = patterns.splitlines()
    return [p.strip() for p in patterns or [] if isinstance(p, str) and p.strip()]


def matches(patterns: Iterable[Any] | str | None, *texts: Any) -> bool:
    """True when any glob pattern (* ? [..], case-insensitive) matches any of the texts (entity_id, friendly name, device name)."""
    ps = [p.lower() for p in clean_patterns(patterns)]
    ts = [t.lower() for t in texts if isinstance(t, str) and t]
    return any(fnmatchcase(t, p) for p in ps for t in ts)


def ignored(snap: dict, al: dict) -> tuple[set[str], set[str]]:
    """(entity ids, device ids) left out of the alerts: home.alerts exclude (entities) and ignore_devices, plus every entity whose
    entity_id or friendly name and every device whose name matches one of ignore_patterns."""
    ents = {e for e in al.get("exclude") or [] if isinstance(e, str)}
    devs = {d for d in al.get("ignore_devices") or [] if isinstance(d, str)}
    pats = clean_patterns(al.get("ignore_patterns"))
    if pats:
        for e, v in (snap.get("states") or {}).items():
            if matches(pats, e, ((v or {}).get("attributes") or {}).get("friendly_name")): ents.add(e)
        for d in snap.get("devices") or []:
            if matches(pats, d.get("name_by_user"), d.get("name")): devs.add(d["id"])
    return ents, devs

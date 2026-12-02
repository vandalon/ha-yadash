"""Keep the settings that the LG (custom:webos-touchpad) and Apple TV (custom:atv-touchpad) remote cards saved into the managed dashboard.

The cards write their whole config back through lovelace/config/save (button rows, tile order, hidden apps, speeds, haptics, ...).
YADASH rebuilds the dashboard and would overwrite that on every start. merge_remote_cards() copies the card-saved keys onto the new cards.

Precedence rule (per key, per card):
  * The generated card carries a marker key "yadash_gen": the generated card as YADASH wrote it last time. The cards keep unknown keys, so it survives their saves.
  * A key whose generated value differs from the marker (the owner changed that option in YADASH) wins over the stored value.
  * A key whose generated value equals the marker (option untouched), or any key when there is no marker yet, keeps the stored (card-saved) value.
    A key missing in the stored card then stays missing: the card deleted it on purpose (back to its default). Without a marker the generated value stays.
  * A stored key that YADASH does not generate is kept (card-saved keys, card_mod, ...), unless the marker shows YADASH generated it before
    (the owner cleared the option): then it goes.
Consequence: with no marker (first run after the upgrade) the card's stored values win once. Cards are matched by type + entity, then by order of
appearance (a card that exists twice, in the two pop-ups of one player, keeps each copy's own settings). A new, renamed or removed entity gets nothing.
"""
from __future__ import annotations

import copy
from typing import Any

TYPES = ("custom:webos-touchpad", "custom:atv-touchpad")
MARK = "yadash_gen"
_FIXED = ("type", "entity", MARK)


def _cards(node: Any, out: list[dict]) -> list[dict]:
    if isinstance(node, dict):
        if node.get("type") in TYPES and isinstance(node.get("entity"), str): out.append(node)
        for v in node.values(): _cards(v, out)
    elif isinstance(node, list):
        for v in node: _cards(v, out)
    return out


def _merge(old: dict, new: dict) -> dict:
    mark = old.get(MARK) if isinstance(old.get(MARK), dict) else None
    gen = {k: copy.deepcopy(v) for k, v in new.items() if k not in _FIXED}
    out = dict(new)
    for k in list(gen):
        if mark is not None and k in mark and mark[k] != gen[k]: continue   # the owner changed this option: the new value wins
        if mark is not None and k not in mark: continue                      # newly generated option: wins
        if k in old: out[k] = copy.deepcopy(old[k])
        elif mark is not None: out.pop(k, None)                              # the card removed it (no marker: unknown, the generated value stays)
    for k, v in old.items():
        if k in _FIXED or k in new: continue
        if mark is not None and k in mark: continue                          # generated before, not any more: cleared option
        out[k] = copy.deepcopy(v)
    out[MARK] = gen
    return out


def merge_remote_cards(stored: Any, new: Any) -> Any:
    """Write the card-saved keys of the stored dashboard onto the remote cards of the new one (in place). Never raises on odd stored data."""
    try:
        mine = _cards(new, [])
        if not mine: return new
        old_by: dict[tuple, list[dict]] = {}
        for c in _cards(stored, []) if stored else []:
            old_by.setdefault((c["type"], c["entity"]), []).append(c)
        seen: dict[tuple, int] = {}
        for c in mine:
            key = (c["type"], c["entity"]); i = seen.get(key, 0); seen[key] = i + 1
            olds = old_by.get(key, [])
            merged = _merge(olds[i] if i < len(olds) else {}, c)
            c.clear(); c.update(merged)
    except Exception:  # noqa: BLE001 - odd stored data: the generated dashboard is written as it is
        return new
    return new

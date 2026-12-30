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
With no marker the stored values win once. A remote is matched by its own card ID
or by the pop-up and entity that contain it. Ambiguous copies without IDs are left alone.
"""
from __future__ import annotations

import copy
from typing import Any

LG = "custom:webos-touchpad"
MANAGED_LG = "custom:yadash-webos-touchpad"
TYPES = (LG, MANAGED_LG, "custom:atv-touchpad")
MARK = "yadash_gen"
REMOTE_ID = "yadash_remote_id"
_FIXED = ("type", "entity", MARK, REMOTE_ID)


def remote_cards(node: Any, popup: str = ""):
    if isinstance(node, dict):
        if isinstance(node.get("hash"), str):
            popup = node["hash"]
        if node.get("type") in TYPES and isinstance(node.get("entity"), str):
            layout = node.get("view_layout")
            identity = str((layout.get("yadash_id") if isinstance(layout, dict) else None) or node.get("yadash_id") or node.get("card_id") or "")
            kind = LG if node["type"] == MANAGED_LG else node["type"]  # Keep the existing managed ID through the LG upgrade.
            yield node, (popup, kind, node["entity"], identity)
        for key, value in node.items():
            if key != MARK:
                yield from remote_cards(value, popup)
    elif isinstance(node, list):
        active = popup
        for value in node:
            if isinstance(value, dict) and isinstance(value.get("hash"), str):
                active = value["hash"]
            yield from remote_cards(value, active)


def _index(node):
    out = {}
    for card, path in remote_cards(node):
        out.setdefault(path, []).append(card)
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
    """Preserve settings without transferring them to another copy of a remote."""
    old_by = _index(stored)
    for path, cards in _index(new).items():
        old = old_by.get(path, [])
        for card in cards:
            if len(cards) != 1 or len(old) > 1:
                continue
            card[REMOTE_ID] = "|".join(path)
            merged = _merge(old[0] if old else {}, card)
            card.clear()
            card.update(merged)
    return new

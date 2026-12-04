"""Appliance names in all languages, from i18n/<lang>.json (section "appliances"), for names that people type (device names, entity
names in their own language). Detection reads English first: the registry's translation_key and original_name, and the states of
enum sensors, are English in any Home Assistant language.

KEEP UP TO DATE: when YADASH learns a new kind of appliance, add its key to i18n/en.json and its names to every other language file,
map the key to an icon below, and add the English words to engine/appliances.py too.

Rules for a word: lower case, as people write it. A word of 4 letters or fewer must be the whole word (so "ovn" never matches inside
another word); a longer word may start a word ("wasmachine" also finds "wasmachines"). The first icon that matches wins, so a
dishwasher ("lave-vaisselle") is checked before a washing machine ("lave-linge").
"""
from __future__ import annotations

from .i18n import all_words

_W = all_words("appliances")
ICONS = (("dishwasher", "mdi:dishwasher"), ("dryer", "mdi:tumble-dryer"), ("washing_machine", "mdi:washing-machine"), ("microwave", "mdi:microwave"), ("oven", "mdi:stove"))   # match order: microwave before oven
APPLIANCE_NAMES: dict[str, tuple[str, ...]] = {icon: _W.get(k, ()) for k, icon in ICONS}
MICROWAVE_NAMES: tuple[str, ...] = _W.get("microwave", ())   # a microwave oven is a microwave, not an oven (a combi microwave oven is an oven)
VACUUM_NAMES: tuple[str, ...] = _W.get("vacuum", ())   # a robot vacuum or its dock: own card, never an appliance

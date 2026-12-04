"""A room icon from the room name, for an area without an icon. The room words come from i18n/<lang>.json (section "rooms"), all
languages at once, because people name rooms in their own language whatever the Home Assistant language is.

Rules for a word: lower case, as people write it (accents and case do not matter). A word of 4 letters or fewer must be a whole
word (so "bad" never matches inside "badge"); a longer word may sit anywhere in a word, for compounds such as "Kinderslaapkamer" or
"Elternschlafzimmer". A word that starts with "=" is always a whole word ("=stofa" finds "Stofa" but not "Forstofa"). The first kind below that matches wins: a laundry room ("bijkeuken", "Waschküche") before a kitchen, a
shed ("tuinhuis", "Gartenhaus") before a garden, an office ("skrifstofa") before a living room ("stofa").
"""
from __future__ import annotations

import re
import unicodedata
from functools import lru_cache

from .i18n import all_words

ICONS = (("sauna", "mdi:sauna"), ("laundry", "mdi:washing-machine"), ("bathroom", "mdi:shower"), ("toilet", "mdi:toilet"),
         ("child", "mdi:teddy-bear"), ("cinema", "mdi:theater"), ("gym", "mdi:dumbbell"), ("office", "mdi:desk"), ("dining", "mdi:silverware-fork-knife"),
         ("living", "mdi:sofa"), ("kitchen", "mdi:chef-hat"), ("bedroom", "mdi:bed"), ("hobby", "mdi:palette"),
         ("workshop", "mdi:hammer-wrench"), ("garage", "mdi:garage"), ("shed", "mdi:warehouse"), ("balcony", "mdi:balcony"),
         ("garden", "mdi:flower"), ("attic", "mdi:home-roof"), ("basement", "mdi:stairs-down"), ("stairs", "mdi:stairs"),
         ("hall", "mdi:coat-rack"))


def _plain(s: str) -> str:
    """Lower case without accents: "Küche" -> "kuche", "Straße" -> "strasse"."""
    return "".join(c for c in unicodedata.normalize("NFKD", s.casefold()) if not unicodedata.combining(c))


def _rx(words) -> re.Pattern | None:
    ws = sorted({_plain(w) for w in words if w}, key=len, reverse=True)
    if not ws: return None
    whole = lambda w: r"(?<![^\W\d_])" + re.escape(w.lstrip("=")) + r"(?![^\W\d_])"
    return re.compile("|".join(whole(w) if len(w) <= 4 or w.startswith("=") else re.escape(w) for w in ws))


_W = all_words("rooms")
_RULES = tuple((rx, icon) for k, icon in ICONS if (rx := _rx(_W.get(k, ()))))   # compiled once, at import


@lru_cache(maxsize=512)
def guess(name: str | None) -> str | None:
    """The mdi icon for a room name, or None when no room word is in it."""
    t = _plain(name or "")
    if not t: return None
    return next((icon for rx, icon in _RULES if rx.search(t)), None)

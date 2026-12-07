"""The Outside group is a Home group like the room groups: unit "group:<Outside heading>", placed by home.order (no own option)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

BASE = {"home": {"outdoor_temperature": "sensor.living_temperature"}, "media": {"players": []}}


def heads(out):
    res = []
    for c in out["config"]["views"][0]["sections"][1]["cards"]:
        c = c.get("card") or c
        if c.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card"): res.append(c["chips"][0].get("content"))
    return res


def gen(order=None, **home):
    return T.gen({"media": BASE["media"], "home": {**BASE["home"], **home, **({"order": order} if order is not None else {})}})


def items(out): return out["home_units"]["items"]


def test_outside_is_a_group_after_the_room_groups():
    out = gen()
    assert heads(out) == ["Ground", "First", "Outside"]
    assert [u for u in items(out) if u.startswith("group:")] == ["group:Ground", "group:First", "group:Outside"]
    assert out["home_units"]["sections"]["items"]["outside"] == ["group:Outside"]
    assert "group:__outside__" not in items(out)


def test_outside_placed_by_home_order_like_any_group():
    it = items(gen()); units = [u for u in it if not u.startswith("group:")]
    assert heads(gen(units + ["group:Outside", "group:Ground", "group:First"])) == ["Outside", "Ground", "First"]
    assert heads(gen(units + ["group:Ground", "group:Outside", "group:First"])) == ["Ground", "Outside", "First"]
    assert heads(gen(units + ["group:Ground", "group:First", "group:Outside"])) == ["Ground", "First", "Outside"]


def test_unit_between_outside_and_a_group():
    it = items(gen()); units = [u for u in it if not u.startswith("group:")]
    seq = units[1:] + ["group:Ground", units[0], "group:Outside", "group:First"]   # a Home unit between two groups (the carousel case): it stays there
    out = gen(seq)
    assert items(out) == seq
    assert heads(out) == ["Ground", "Outside", "First"]


def test_old_outside_entries_are_ignored():
    it = items(gen())
    assert gen([u.replace("group:Outside", "group:__outside__") for u in it], outside_after="")["config"] == gen()["config"]

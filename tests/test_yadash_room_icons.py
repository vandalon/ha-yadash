"""Room icon from the room name when the area has no icon: all languages at once, compounds, the user's icon wins."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

R = T._load("room_icons")


@pytest.mark.parametrize("name,icon", [
    ("Kitchen", "mdi:chef-hat"), ("Living Room", "mdi:sofa"), ("Master bedroom", "mdi:bed"), ("Hallway", "mdi:coat-rack"),
    ("Slaapkamer Sam", "mdi:bed"), ("Kinderslaapkamer", "mdi:teddy-bear"), ("Woonkamer", "mdi:sofa"), ("Bijkeuken", "mdi:washing-machine"),
    ("Tuinhuis", "mdi:warehouse"), ("Achtertuin", "mdi:flower"), ("Zolder", "mdi:home-roof"), ("Hal", "mdi:coat-rack"),
    ("Kinderzimmer", "mdi:teddy-bear"), ("Elternschlafzimmer", "mdi:bed"), ("Waschküche", "mdi:washing-machine"), ("Gäste-WC", "mdi:toilet"),
    ("Bad", "mdi:shower"), ("Wohnküche", "mdi:sofa"), ("Salle de bain", "mdi:shower"), ("Cuisine", "mdi:chef-hat"), ("Grenier", "mdi:home-roof"),
    ("Dormitorio principal", "mdi:bed"), ("Baño", "mdi:shower"), ("BANO", "mdi:shower"), ("Sala da pranzo", "mdi:silverware-fork-knife"),
    ("Soggiorno", "mdi:sofa"), ("Kök", "mdi:chef-hat"), ("Sypialnia", "mdi:bed"), ("Sauna", "mdi:sauna"),
    ("Кухня", "mdi:chef-hat"), ("Спальня", "mdi:bed"), ("Гостиная", "mdi:sofa"), ("Kuchyně", "mdi:chef-hat"), ("Ložnice", "mdi:bed"),
    ("Pracovna", "mdi:desk"), ("Pracovňa", "mdi:desk"), ("Fürdőszoba", "mdi:shower"), ("Mosókonyha", "mdi:washing-machine"), ("Dormitor", "mdi:bed"),
    ("Yatak odası", "mdi:bed"), ("Κουζίνα", "mdi:chef-hat"), ("Skrifstofa", "mdi:desk"), ("Setustofa", "mdi:sofa"), ("Stofa", "mdi:sofa"), ("Forstofa", "mdi:coat-rack"), ("Vinnustofa", "mdi:hammer-wrench"), ("Kupaonica", "mdi:shower"),
    ("Svetainė", "mdi:sofa"), ("Вітальня", "mdi:sofa"), ("Spavaća soba", "mdi:bed"), ("Schlofzëmmer", "mdi:bed"),
])
def test_guess(name, icon):
    assert R.guess(name) == icon


@pytest.mark.parametrize("name", ["Sam", "Badge", "Hallo", "", None, "Zone 3"])
def test_no_guess(name):
    assert R.guess(name) is None


def test_generator_guesses_and_user_icon_wins():
    s = T.snap()
    bed = next(a for a in s["areas"] if a["area_id"] == "bedroom")   # an area without an icon
    bed["name"] = "Slaapkamer Sam"
    assert '"mdi:bed"' in json.dumps(T.gen(s=s)["config"])
    bed["icon"] = "mdi:rocket"   # an icon set in Home Assistant wins
    j = json.dumps(T.gen(s=s)["config"])
    assert '"mdi:rocket"' in j and '"mdi:bed"' not in j
    bed["icon"] = None   # an icon set in YADASH wins too
    j = json.dumps(T.gen({"rooms": {"bedroom": {"icon": "mdi:castle"}}}, s)["config"])
    assert '"mdi:castle"' in j and '"mdi:bed"' not in j
    bed["name"] = "Sam"   # no room word: the old door icon
    assert '"mdi:door"' in json.dumps(T.gen(s=s)["config"])


def test_every_room_word_gives_its_own_icon():
    """No word of one kind may be caught by a kind that is checked earlier (in any language): "pracovna" is an office, not a laundry."""
    icons = dict(R.ICONS)
    bad = [(p.stem, k, w, R.guess(w)) for p in sorted((Path(T.PKG).parent / "i18n").glob("*.json"))
           for k, ws in json.loads(p.read_text(encoding="utf-8")).get("rooms", {}).items() for w in ws if R.guess(w.lstrip("=")) != icons[k]]
    assert not bad, bad

"""Room tile: a custom-set icon (hue:, ...) waits until its set is registered. ha-icon looks the set up only once and stays empty if it is
missing, and the tile loads before Lovelace resources, so setting the icon directly gave random empty circles after a refresh."""
from pathlib import Path

JS = (Path(__file__).parent.parent / "custom_components" / "yadash" / "frontend" / "yadash-room-tile.js").read_text()


def test_room_icon_waits_for_its_icon_set():
    assert 'setIcon(this._e.icon, c.icon || "mdi:door")' in JS
    assert 'this._e.icon.setAttribute("icon"' not in JS
    assert "window.customIcons[p]" in JS and "window.customIconsets[p]" in JS

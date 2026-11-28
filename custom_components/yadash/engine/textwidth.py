"""Approximate rendered width of a room name on the tile (Roboto 500, 14 px), so the tile can hide the appliance time
left when it does not fit. Per-character advance widths in em (Roboto Medium); unknown characters count as 0.58 em."""
W = {**{c: .56 for c in "abcdeghknopqsuvxyz"}, "f": .35, "i": .25, "j": .25, "l": .25, "m": .87, "r": .34, "t": .33, "w": .76,
     **{c: .64 for c in "ABCDEFGHKNOPQRSUVXYZ"}, "I": .28, "J": .55, "L": .54, "M": .87, "T": .61, "W": .87,
     " ": .25, "-": .28, "'": .17, ".": .27, **{c: .56 for c in "0123456789"}}


def text_px(s: str, size: float = 14.0) -> float:
    return round(sum(W.get(c, .58) for c in s) * size, 1)

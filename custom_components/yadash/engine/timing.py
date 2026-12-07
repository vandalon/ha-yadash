"""Debug timing of the dashboard build: off unless the logger custom_components.yadash is at debug.

One line per build step group, for example:
YADASH timing generate: 812 ms | prep 40 | status+safety 120 | ...
"""
from __future__ import annotations

import logging
import time

_LOGGER = logging.getLogger("custom_components.yadash.timing")


def enabled() -> bool:
    return _LOGGER.isEnabledFor(logging.DEBUG)


class Laps:
    """Lap times in ms. Does nothing (one attribute check per lap) when debug logging is off."""

    def __init__(self, what: str, on: bool | None = None) -> None:
        self.what = what; self.on = enabled() if on is None else on; self.laps: list[tuple[str, float]] = []; self.extra: list[str] = []
        self.t0 = self.t = time.perf_counter() if self.on else 0.0

    def __call__(self, name: str) -> None:
        if self.on:
            now = time.perf_counter(); self.laps.append((name, (now - self.t) * 1000)); self.t = now

    def note(self, text: str) -> None:
        if self.on: self.extra.append(text)

    def log(self) -> None:
        if self.on:
            parts = [f"{n} {ms:.0f}" for n, ms in self.laps] + self.extra
            _LOGGER.debug("YADASH timing %s: %.0f ms | %s", self.what, (time.perf_counter() - self.t0) * 1000, " | ".join(parts))

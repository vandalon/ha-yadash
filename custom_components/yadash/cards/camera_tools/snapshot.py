"""Snapshot validation + on-disk cache (pure Python, no Home Assistant needed)."""
from __future__ import annotations

import io
import os
import re
import tempfile
import time
from pathlib import Path

MIN_BYTES = 1500       # smaller than this is never a real picture
BLACK_MAX = 6          # brightest pixel (0-255) at or below this = a black frame


def check_image(data: bytes) -> str | None:
    """None when `data` is a complete, non-black picture, else the reason it is not."""
    if not data or len(data) < MIN_BYTES:
        return "empty"
    try:
        from PIL import Image, ImageStat
    except ImportError:  # no Pillow: only the file markers can be checked
        if data[:2] == b"\xff\xd8" and data.rstrip(b"\x00")[-2:] != b"\xff\xd9":
            return "truncated"
        return None
    try:
        im = Image.open(io.BytesIO(data))
        im.load()  # raises on a half picture (truncated file)
    except Exception:  # noqa: BLE001 - any decoder error = not a usable picture
        return "truncated"
    small = im.convert("L")
    small.thumbnail((64, 64))
    if ImageStat.Stat(small).extrema[0][1] <= BLACK_MAX:
        return "black"
    return None


def cache_file(directory: str | Path, entity_id: str) -> Path:
    return Path(directory) / (re.sub(r"[^a-z0-9_.]", "_", entity_id.lower()) + ".jpg")


def read_cache(path: Path) -> tuple[bytes, float] | None:
    """(bytes, saved-at epoch) of the cached picture, or None."""
    try:
        data, ts = path.read_bytes(), path.stat().st_mtime
    except OSError:
        return None
    return (data, ts) if data else None


def write_cache(path: Path, data: bytes) -> None:
    """Atomic: a reader never sees a half-written file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def age(ts: float) -> int:
    return max(0, int(time.time() - ts))

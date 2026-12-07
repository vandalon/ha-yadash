"""Two fake speakers for play, volume and group tests: no real device, every command only changes the entity state."""
from homeassistant.components.media_player import (MediaPlayerDeviceClass, MediaPlayerEntity, MediaPlayerEntityFeature as F,
                                                   MediaPlayerState, MediaType, RepeatMode)
from homeassistant.util import dt as dt_util

from . import device

# (title, artist, album, seconds)
TRACKS = [("Morning Light", "The Demo Band", "First Tests", 215), ("A Very Long Song Title That Does Not Fit On One Line", "Demo Orchestra and Friends", "Long Names", 372),
          ("Night Drive", "Fake Speaker Trio", "First Tests", 187)]
SOURCES = ["Playlist", "Radio", "Line-in"]


class Speaker(MediaPlayerEntity):
    _attr_has_entity_name = True
    _attr_name = None
    _attr_should_poll = False
    _attr_device_class = MediaPlayerDeviceClass.SPEAKER
    _attr_media_content_type = MediaType.MUSIC
    _attr_source_list = SOURCES
    _attr_supported_features = (F.PLAY | F.PAUSE | F.STOP | F.VOLUME_SET | F.VOLUME_STEP | F.VOLUME_MUTE | F.NEXT_TRACK | F.PREVIOUS_TRACK
                                | F.SEEK | F.SELECT_SOURCE | F.SHUFFLE_SET | F.REPEAT_SET | F.GROUPING)

    def __init__(self, key):
        self._attr_device_info = device(key); self._attr_unique_id = f"{key}_player"
        self._attr_state = MediaPlayerState.PAUSED; self._attr_volume_level = 0.3; self._attr_is_volume_muted = False
        self._attr_source = SOURCES[0]; self._attr_shuffle = False; self._attr_repeat = RepeatMode.OFF; self._attr_group_members = []
        self._i = 0; self._pos = 0.0; self._track()

    def _track(self):
        t = TRACKS[self._i % len(TRACKS)]
        self._attr_media_title, self._attr_media_artist, self._attr_media_album_name, self._attr_media_duration = t
        self._attr_media_position = self._pos; self._attr_media_position_updated_at = dt_util.utcnow()

    def _now(self):
        """The position now: it runs on while the speaker plays."""
        if self._attr_state == MediaPlayerState.PLAYING:
            self._pos = min(self._attr_media_duration, self._pos + (dt_util.utcnow() - self._attr_media_position_updated_at).total_seconds())
        self._attr_media_position = self._pos; self._attr_media_position_updated_at = dt_util.utcnow()

    def _write(self, state=None):
        self._now()
        if state: self._attr_state = state
        self.async_write_ha_state()

    async def async_media_play(self): self._write(MediaPlayerState.PLAYING)
    async def async_media_pause(self): self._write(MediaPlayerState.PAUSED)

    async def async_media_stop(self):
        self._pos = 0.0; self._attr_media_position_updated_at = dt_util.utcnow(); self._write(MediaPlayerState.IDLE)

    async def _skip(self, step):
        self._i += step; self._pos = 0.0; self._track(); self.async_write_ha_state()

    async def async_media_next_track(self): await self._skip(1)
    async def async_media_previous_track(self): await self._skip(-1)

    async def async_media_seek(self, position):
        self._pos = float(position); self._attr_media_position_updated_at = dt_util.utcnow(); self._write()

    async def async_set_volume_level(self, volume):
        self._attr_volume_level = max(0.0, min(1.0, volume)); self.async_write_ha_state()

    async def async_mute_volume(self, mute):
        self._attr_is_volume_muted = mute; self.async_write_ha_state()

    async def async_select_source(self, source):
        self._attr_source = source; self.async_write_ha_state()

    async def async_set_shuffle(self, shuffle):
        self._attr_shuffle = shuffle; self.async_write_ha_state()

    async def async_set_repeat(self, repeat):
        self._attr_repeat = repeat; self.async_write_ha_state()

    async def async_join_players(self, group_members):
        self._attr_group_members = [self.entity_id, *[m for m in group_members if m != self.entity_id]]; self.async_write_ha_state()

    async def async_unjoin_player(self):
        self._attr_group_members = []; self.async_write_ha_state()


async def async_setup_entry(hass, entry, add):
    add([Speaker(k) for k in ("speaker_1", "speaker_2")])

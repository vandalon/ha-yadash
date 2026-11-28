"""Constants for YADASH."""
DOMAIN = "yadash"
SIGNAL_GENERATED = "yadash_generated_{}"
SENSOR_MIN_INTERVAL = 10   # seconds: a room / alert sensor writes at most once per interval (a trailing write lands the last value); FAST_ATTRS bypass it
ROOM_MIN_INTERVAL = 10   # seconds: idle push interval per room tile (a trailing push lands the last value)
ROOM_FAST_INTERVAL = 1   # seconds: push interval while a room is "active" (after a push, for ROOM_BURST seconds)
ROOM_SLOW_ATTRS = ("appliances", "appliance_left")   # the only room attributes that are throttled (plus the temperature / humidity text of the tile); the rest is pushed at once
ROOM_BURST = 20   # seconds a room stays active after a push
SENSOR_FAST_ATTRS =("playing", "alert")   # media and alert changes apply at once
SENSOR_JITTER = (0.05, 0.25)   # seconds: the first template render of the sensors is spread over this window (avoids a render burst at startup / regenerate)
# own cards that are not bundled (bundle.py): card type -> the integration that provides it (Repairs issue when used but missing)
EXTRA_CARDS = {"atv-touchpad": "apple_tv_remote", "webos-touchpad": "webos_pointer", "chat-assistant": "chat_assistant",
               "trail-map-card": "ble_map", "ble-map": "ble_map", "mhi-ac-card": "mhi_ac_card", "vacuum-rooms": "vacuum_tools"}
# the card types each bundled own card provides (custom:<type>): a missing card is only reported when the generated dashboard really uses one of them
CARD_TYPES = {"popup_card": ("popup-card",), "media_carousel": ("media-carousel",), "sonos_cards": ("sonos-favorites", "sonos-radio-banner", "sonos-station", "sonos-loading", "advanced-media-card", "sonos-player"),
              "weather_cards": ("weather-chart-card", "weather-panel", "weather-icon"), "alert_glance": ("alert-glance", "alert-list"), "price_bars": ("price-bars",),
              "blind_dual_card": ("blind-dual-card", "blind-panels-card"), "tts_pill": ("tts-pill",), "camera_tools": ("camera-snapshot-card",), "tv_remote": ("tv-remote-card",),
              "webos_pointer": ("webos-touchpad",), "apple_tv_remote": ("atv-touchpad",)}   # front_door_tools and card_styles have no card type: never reported


def missing_own_cards(cards: dict, used: set) -> list:
    """The integrations whose own card the dashboard uses but nothing provides (cards: integration -> 'bundle' | 'standalone' | 'missing' | 'unused')."""
    return sorted(d for d, st in cards.items() if st == "missing" and used & set(CARD_TYPES.get(d, ())))


# community (HACS) cards the generated dashboard needs (custom-only cards of hidden sections are not listed): card type prefix -> (name, words in the resource url)
HACS_CARDS = {
    "mushroom-": ("Mushroom", ("mushroom",)),
    "bubble-card": ("Bubble Card", ("bubble-card", "bubble-pop-up")),
    "apexcharts-card": ("ApexCharts Card", ("apexcharts-card",)),
    "power-flow-card-plus": ("Power Flow Card Plus", ("power-flow-card-plus",)),
}
HUE_ICONS_URL = ("hass-hue-icons", "hue-icons")

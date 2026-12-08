"""The camera image of the demo 3D printer: with it, the printer's door counts as the door of a device (hidden on the doors tile)."""
import base64

from homeassistant.util import dt as dt_util

from homeassistant.components.image import ImageEntity

from . import device

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")


class PrinterCamera(ImageEntity):
    _attr_has_entity_name = True
    _attr_name = "Camera"
    _attr_content_type = "image/png"

    def __init__(self, hass):
        super().__init__(hass)
        self._attr_device_info = device("printer"); self._attr_unique_id = "printer_camera"; self._attr_image_last_updated = dt_util.utcnow()

    async def async_image(self):
        return PNG


async def async_setup_entry(hass, entry, add):
    add([PrinterCamera(hass)])

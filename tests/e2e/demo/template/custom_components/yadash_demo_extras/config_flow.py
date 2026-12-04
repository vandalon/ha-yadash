"""One step, no questions: the demo seed (scripts/seed_extras.py) adds the entry."""
from homeassistant import config_entries

from . import DOMAIN


class Flow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        return self.async_create_entry(title="YADASH demo extras", data={})

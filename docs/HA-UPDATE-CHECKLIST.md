# YADASH: Home Assistant update checklist

Run this in the beta week of each month, before the new release reaches the box. It takes about 30 minutes. Home Assistant publishes the beta in the first week and the release in the first Wednesday of the next month.

## 1. Read the release notes

1. Open the "Breaking changes" and "For developers" parts of the beta release notes.
2. Search them for these words: `lovelace`, `frontend`, `websocket`, `hacs`, `marketplace`, `device_info`, `DeviceInfo`, `config_flow`, `step_id`, `options flow`, `registry`, `hass.data`.
3. Note each hit in the log at the end of this file.

## 2. Run the canary tests against the beta

The canary tests check the names and call signatures that YADASH takes from the inside of Home Assistant. They are in `tests/test_yadash_ha_canary.py`. Without Home Assistant installed they skip.

```bash
python3 -m venv /tmp/ha-beta && /tmp/ha-beta/bin/pip install --pre homeassistant pytest voluptuous
/tmp/ha-beta/bin/python -m pytest tests/test_yadash_ha_canary.py -q
```

If a test fails, the failure message names the missing name. Fix it in the code or add a fallback, and run the whole test suite again.

## 3. Start the beta and read the log

1. Update a test instance (or the box, after a backup) to the beta.
2. Open Settings, System, Logs. Search for `yadash` and then for `deprecat`.
3. Fix each warning that names YADASH. A warning that gives a removal date is a task for this month.
4. Open the dashboard and edit mode once. Make sure that the room tiles, a pop-up and Done work.

## 4. The places where YADASH reaches into Home Assistant

A change in one of these breaks YADASH first. The canary tests cover them.

| Place | Where | What breaks | Fallback |
|---|---|---|---|
| Dashboard storage: `LOVELACE_DATA`, `LovelaceStorage`, `.dashboards` | `__init__.py` `_async_write` | The dashboard is not saved. A Repairs issue about the dashboard save shows. | The saved dashboard stays as it was. |
| Panel registration: `async_register_built_in_panel`, `hass.data["frontend_panels"]` | `__init__.py` | The sidebar entry is missing. | None. |
| `hass.data["frontend_extra_module_url"]`, `["frontend_themes"]` | `__init__.py`, `ws.py` | Missing cards are not detected, and the theme list is empty. | Both read with a default. |
| `hass.data["energy"]["cost_sensors"]` | `sensor.py` (energy today) | HA's own cost sensors are not found: the cost falls back to hourly kWh x price. | Read with a default; the fallback keeps working. |
| Store commands: `hass.data["websocket_api"]` (HACS and Marketplace) | `cards_install.py` | The card install step fails. | The wizard shows a link per card. |
| Registry events and fields | `__init__.py` `_WATCH` | The dashboard is not made again after a change. | None. |
| Restore state: `last_states` | `__init__.py` | Old hide switches lose their value once. | `getattr` with a default. |
| Energy preferences: `energy.data.async_get_manager` | `__init__.py` | The power section has no default sensors. | Returns `None`. |

## 5. Dates to watch

| Date | Change | Status |
|---|---|---|
| 2026.12 | `DeviceInfo` as a dictionary is deprecated. YADASH makes no device. | Nothing to do. |
| 2026.12 | A configuration entry update listener together with a reload in a flow is an error. If helper entities change, YADASH reloads inside its own listener only. | Check the log. |
| 2027.5 | A flow result without `step_id` stops working. | Covered by `test_every_flow_screen_gives_a_step_id`. |
| 2027.6 | `show_advanced_options` is removed. YADASH does not use it. | Nothing to do. |
| 2027.10 | `DeviceEntry.config_entries` is removed. YADASH does not use it. | Nothing to do. |

## 6. After the release

1. If YADASH needs a newer Home Assistant, raise the minimum version in `custom_components/yadash/hacs.json`. Use a version that you ran the tests on.
2. Add a line to the log below.

## Log

| Month | Beta | Result |
|---|---|---|
| 2026-11 | 2026.11 | Checklist made. Canary tests added. Not run against a beta yet. |

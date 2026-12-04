# YADASH

*Yet Another Dashboard: the auto-generated, UI-configurable Home Assistant dashboard.*

YADASH is a Home Assistant integration. It reads your areas, devices, entities and floors and builds a complete dashboard: a room tile and a pop-up for each area, a media carousel, and a Home column with people, status, power, alerts, climate, vacuum, cameras and an Assist chip. You change the result in the dashboard itself (edit mode) or in the integration options. One install gives you the dashboard and all its own cards.

Screenshots will follow.

## Install from the Marketplace

[![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=vandalon&repository=ha-yadash&category=integration)

YADASH is not in the default Marketplace list yet. You add it as a custom repository. This needs Home Assistant 2026.11 or newer (the Marketplace replaced HACS in that version) and a connection to GitHub, which the Marketplace asks for the first time.

1. Go to Settings > Marketplace.
2. In the upper-right corner, select **Add from link**.
3. Under **GitHub link**, enter `https://github.com/vandalon/ha-yadash` and select **Add**. If asked for the type, choose **Integration**, then select **Add** again.
4. Open **YADASH** in the Marketplace and select **Install**.
5. Restart Home Assistant.
6. Go to Settings > Devices & services > Add integration, and choose **YADASH**.

The repository has a `hacs.json` file in its root. The Marketplace still reads that file name.

Manual install: copy the folder `custom_components/yadash` into the `custom_components` folder of your Home Assistant configuration, and restart.

Updates: the Marketplace shows a new version when a release is published here. Install it and restart Home Assistant. The dashboard is rebuilt by itself.

## Before you start

- Home Assistant 2026.9.0 or newer. To install from the Marketplace you need 2026.11 or newer.
- Areas and floors set up in Home Assistant. A device without an area appears in no room.
- Community cards: see "Requirements" below. The setup flow offers to install them from the Marketplace.
- The cards that YADASH ships (pop-up, media carousel, media player, weather, alerts and others) are inside this integration. You do not install them separately.

## Known limits

- One legacy card, `tv_touchpad`, is not included. The generic TV remote and the LG and Apple TV remotes replace it.
- Some cards load only when Home Assistant has the matching device (LG webOS TV, Apple TV).
- Several features need Home Assistant to run for a while before they work (for example, the energy and price cards need data).
- This is a young project. Expect rough edges and report them in the issue tracker.

## Privacy

YADASH runs inside your Home Assistant. Some cards fetch pictures or data from outside hosts (for example artwork and radio logos). The optional chat assistant uses the service you configure.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). Tests: `pip install pytest aiohttp pillow` then `python3 -m pytest tests`. The browser test suite and demo Home Assistant are described in [docs/e2e/README.md](docs/e2e/README.md).

License: MIT, see [LICENSE](LICENSE). Bundled third-party material is listed in [NOTICE.md](NOTICE.md).

---


## Areas and floors are required

YADASH builds the rooms of the dashboard from the **areas** (and **floors**) you set up in Home Assistant. A device
that has no area appears in no room, and a house without any areas gets a dashboard without rooms. The setup wizard
warns you when it finds no areas, or devices without one, and the dashboard then shows a card that says the same; you can
still go on, and the rooms appear by themselves once the areas are there.

How to fix it:

1. In Home Assistant open **Settings > Areas, labels & zones** and add each room as an area (for example Kitchen,
   Living room, Bedroom). Add floors too if you like: each floor becomes a group of rooms on the dashboard, rooms
   without a floor go in a group called Other.
2. Give every device its area: open the device (Settings > Devices & services, then the device) and choose its area.
   A single entity can also get its own area in its settings.
3. That is all: the dashboard is rebuilt by itself a few seconds after an area, floor or device changes.

## Set up

Adding the integration offers **Quick setup** (everything found automatically) or a short **wizard**: the name and web
address of the dashboard, then a summary (with the community cards that are missing) and Generate. Rooms follow the
Home Assistant floors and areas. Everything else (devices per room, media players, Home sections, style) is set on the
dashboard itself, in edit mode.

Afterwards, Configure opens a short menu: run the wizard again (it keeps what you edited) or install community cards. Everything else is
changed on the dashboard itself, in edit mode (bar: Rooms, Players, Settings): rooms, cards, media players, the Home
column and its sections (including energy, alerts and the voice assistant), and the global settings (title, address,
sidebar, admin only, theme and style, currency, and Reset to defaults with Undo). Every field is a picker; there are no YAML fields.

## Edit mode on the dashboard

Every logged-in user sees a small cog in the bottom right corner of the generated dashboard (or use Configure, Edit the
dashboard). It puts the whole dashboard in edit mode, like Home Assistant's own dashboard editor: everything you can
change gets a light dashed outline (highlighted under the pointer), and a tap opens its settings instead of its normal
action.

- A room tile: the room (name, icon, sensors on the tile, devices shown, extra entities, main light, and its details:
  featured lights, motion, pets, appliances, order of the parts, headings, graphs). **Open room** opens the
  room pop-up to change its cards. **Tile: badge and indicators** sets the sensors per indicator (motion badge,
  which badge wins, alert badge, open doors and windows, appliances with icon, colour and finish time, light count,
  playing); empty means found in the room.
- A media player: kind, name, room, idle picture, TV, move to the front while playing, input button, talk field, and for a music player the rooms of the viewing device in which the main screen shows it (needs device location);
  move it earlier or later in the list of players, or take it off the dashboard. These settings are per player,
  shared by every carousel that shows it.
- A carousel (on the Home screen or in a room pop-up): that carousel's **Media players** dialog: which players and
  their order (players from other rooms too), the main player, and which player it shows: what is playing, a select
  helper (the same slide on every screen) or always the main player. A room carousel can be turned off (a card per
  player). By default a room shows its own players; one player is just its card. **Settings** per player opens the
  player's own settings.
- A group heading: that room group (name, icon, rooms, position). **Rooms** in the bar: all room groups (also to
  bring back a hidden room), with Reset to Home Assistant floors.
- **Players** in the bar: the Home carousel (as above); **All players** there lists every player the dashboard knows.
- A Home column card: only its part (People, Weather, Cameras, Front door lock, Robot vacuum, Alerts, Voice assistant,
  Talk field, Climate (thermostat + air conditioners, found automatically; a name and pop-up card each), Outside, Energy), with Show on the dashboard and Reset to defaults for that part.
  **All Home settings** there opens the whole Home column, with every part (also the ones switched off).
- In an open Home pop-up (Energy, Weather, People, Cameras, Alerts, ...): tap a card to hide it or move it; **Add card**
  adds one with the card's own editor; **Cards** lists every card (hidden ones too) with Reset; **Settings** opens
  that part of the Home column (for Energy: the sensors, price bars hours and graph hours).
- A talk field's **Presets** button: its talk presets (shared list, its own list, or none).
- In an open room pop-up, a card: show or hide it (only on the dashboard; the device keeps working), move it up or
  down, "Reset to defaults". In edit mode: tap opens a room or pop-up, press and hold lifts an item so you can drag it to a new place inside its group, hold and release opens its settings (a right-click too). Drag the bar on the right edge of a room tile or a Home pop-up card to resize it. **Add card** adds a card with the card's own visual editor and a live preview; added
  cards (orange outline) open their editor: edit, move or remove. They are stored in the room's options, so they
  survive regeneration.
- In a room pop-up, the cameras found in the room are a part of their own, **Cameras**, with a heading like Motion
  or Doors and windows. A camera does not go into another part: press and hold it to move the whole Cameras part, and
  use its x to hide it. A camera card of your own (Add card) also goes in this part, and it replaces the cameras that YADASH finds.

Leave edit mode with the cog, Done or Esc. Changes are saved when you choose Save (Cancel discards them); the page
reloads its config by itself. With edit mode off nothing on the dashboard changes. Cards are recognised by their room
and entity, so the generated dashboard needs no extra ids. Edit mode and Configure write the same options.

## Requirements

Community cards (Marketplace, Frontend). The wizard summary lists the ones the dashboard uses but that are missing and offers
**Install community cards**: tick the cards (needed ones are ticked, optional ones not), they are installed from the
built-in Marketplace (or HACS on older Home Assistant versions), and the result says what to do next (reload the browser). Without the Marketplace,
or when an install fails, each card gets a My Home Assistant link that opens it in the Marketplace. A Repairs issue (with the
same install flow) appears when a needed card is missing. Nothing is installed without your choice.

| Card | Used for | Needed |
|---|---|---|
| [Mushroom](https://github.com/piitaya/lovelace-mushroom) | chips, room tiles, lights, entities, people, climate, fans, locks, vacuum | required |
| [ApexCharts Card](https://github.com/RomRider/apexcharts-card) | sensor graphs in room pop-ups, energy price graph | required for graphs (turn graphs off per room otherwise) |
| [Power Flow Card Plus](https://github.com/flixlix/power-flow-card-plus) | energy flow in the Energy pop-up | only with an Energy dashboard |
| [hass-hue-icons](https://github.com/arallsopp/hass-hue-icons) | `hue:` area icons | optional: without it they become mdi icons |

## Bundled cards

The own cards come with this integration: pop-up, media carousel, media player and favourites, talk field (with the
intercom endpoint), weather, alerts, price bars, blinds, front door tools, card styles, camera tools (snapshot tile
with its picture cache), the chat assistant card, the glass theme, the vacuum room picker, the person trail map, the air conditioner card and the TV remotes with a touchpad for LG webOS and Apple TV (loaded only when Home Assistant has
such a TV; the plain TV remote card works with any TV).

The media player shows a star next to the song title: filled when the song is a Music Assistant favorite, and a tap
changes it. It works for songs played by Music Assistant and for Apple Music songs on the Sonos itself. Radio, TV,
AirPlay and the Sonos's local files have no star. Turn it off with "Show favorite star" in the card editor.

Dashboard behaviour (built in, each with its own switch under Settings > Dashboard behaviour and in Configure): haptic
feedback, slider guard, loading big cards only when needed, a cover while reconnecting, preparing pop-ups in the
background, Escape closes dialogs, keeping floating buttons in place, and the two-finger volume dial (on by default: it
takes over two-finger pinch-zoom and scrolling). They act only on the YADASH dashboard. When one of them is also
installed as its own integration, that one is used and the bundled copy is not loaded, so nothing loads twice.

LG TV pointer side channel: the LG touchpad can send pointer movement over its own connection, which can feel smoother.
It is off by default. To turn it on, open Configure, then Dashboard behaviour, and restart Home Assistant. The port is
8124 by default, and your device must be able to reach it. The side channel uses HTTPS when Home Assistant has its own
certificate, else HTTP. If only a proxy adds HTTPS, the side channel cannot connect. If the connection fails,
the touchpad uses the normal Home Assistant connection. If you also installed `webos_pointer` as its own integration,
turn the side channel on or off in that integration instead.

Only the legacy `tv_touchpad` card is not bundled.

## Not in this version

Kept when they are already in the stored options (for example from an import), but not offered in the setup or
options: the chips in the top bar of Home (Settings > General > Top chips: alarm, weather, open doors and windows, lights on, energy, media playing, alerts, updates, location, presence; at most 6, suggested from what your system has) and your own custom chips, device location and the BLE room map, the 3D printer section, the vacuum map
pop-up, the cars pop-up, air conditioner cards, custom pop-ups and card overrides.

## Managed dashboard

The dashboard is **managed**: the integration rewrites it on every options change, on area / device / entity / floor
registry changes (debounced 15 s) and when you call `yadash.regenerate`. Edits made in the dashboard editor are
overwritten; use the dashboard edit mode and its Settings for your own overrides. Removing the integration deletes the generated dashboard.

## Domain tabs

If you switch on Settings > Domain tabs in edit mode, the dashboard gets extra tabs after Home. Each tab shows one kind of device: lights, switches, fans, covers, climate, media, locks, vacuums, sensors, binary sensors, cameras or toggles (`input_boolean`).

- Sensors, binary sensors, covers and media players are grouped by device class. The other kinds are grouped by room.
- The tabs show every device of that kind, also the hidden ones. A device is hidden if it is hidden in Home Assistant or hidden in a YADASH room. Hidden tiles are slightly dimmed.
- Lights, switches, fans and toggles get one switch for the whole tab and one switch per group (`custom:yadash-master-card`). These switches do not change hidden devices.
- On the Switches tab, a switch counts as power if its device class is outlet, it has a power sensor, or its name has plug, socket, outlet, light or lamp. These are grouped by room. All other switches are in one group "Other switches" at the end, without a master switch.
- If a light, switch or fan has a power sensor (on the same device, or named `sensor.<name>_power`), its card shows the power use. The power is the load through the switch. A plug's own use (`*_device_power`) is used only when the device has no other power sensor. The group and tab switches show the total. A faint graph behind the text shows the last 24 hours.
- In the same settings you tick which kinds get a tab, and you drag them to set the tab order.
- Settings entities (configuration and diagnostic) are left out. Edit mode does not change these tabs.
- If "Hide the top bar" is on, pull down at the top of the page to see the tabs.

## While Home Assistant starts

YADASH is a normal Home Assistant dashboard (Settings > Dashboards), so it exists from the first moment of a start. If it
is your default dashboard, a "Home Assistant is starting" screen covers it until Home Assistant has started. Close the
screen with the cross or Esc. Nothing has to be set up: YADASH adds its own dashboard resource
(`/local/yadash/yadash-switch.js`). An existing install is moved over by itself; a copy of the old dashboard stays in
`.storage/yadash.backup_*`. Change the title, icon and address in the YADASH settings, not in Settings > Dashboards:
YADASH writes them again.

Two limits. If your dashboard resources are listed in YAML, add that resource yourself. If your Home Assistant had no
`config/www` folder before YADASH, restart once more.

## Electric cars

Cars are found by device, with no brand or entity id built in: a device with a battery sensor (device class battery, %) plus
at least one of range (distance), a charging or plug state, a charge limit (a number in %), a device tracker, a climate or a
lock. A device with only a battery (a phone) is not a car. Chargers are devices with power and energy sensors and a charging
or plug state (or a name that says charger / wallbox), and are shown in the pop-up of a car in the same area or listed by you.

Each car gets a Home tile (battery, range, charging) and a pop-up: the **Electric car** card (battery ring, range, plug and
charging state, time to full, charge limit marker), tiles (charging, plug, lock, climate, linked charger), a charge limit
slider and a map. Every block only shows when its entity exists; **Add card** works as in the other pop-ups. Tap the tile in
edit mode for **Electric cars**: the cars and chargers are chips with the found ones as the default, plus a name per car.
The card can also be used on its own: `type: custom:yadash-ev-card`, `battery: sensor.xxx`; the other entities are found on
the same device (visual editor included). A personal car tile (`home.car`) keeps its own tile and pop-up.


### Charging control

A car's pop-up can show controls from [EV Smart Charging](https://github.com/jonasbkarlsson/ev_smart_charging) or [Solar Energy Management](https://github.com/traktore-org/sem-community) (SEM).

- EV Smart Charging: status, start and stop, the charger switch, **EV connected**, **Continuous**, **Keep powered** and the charging plan with the price per time slot.
- SEM: status, charge mode, the targets **At least** and **Up to**, **Charge by**, pause, charging power, session energy, solar share and the charging plan with the price per time slot.

YADASH picks the setup that reads the battery sensor of the car. With one car, it picks the only setup, EV Smart Charging first. If more than one setup exists, **Electric cars** in edit mode has a **Charging control** choice per car.

If both EV Smart Charging and SEM can serve a car, its pop-up has an **EVSC | SEM** switch next to the **Charging** heading. Each user can change it. The switch only selects which controls show. It does not change EV Smart Charging or SEM, so both can still operate the charger.

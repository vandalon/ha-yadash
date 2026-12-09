# YADASH

*Yet Another Dashboard: the auto-generated, UI-configurable Home Assistant dashboard.*

YADASH is a Home Assistant integration. It reads your areas, devices, entities and floors and builds a complete dashboard: a room tile and a pop-up for each area, a media carousel, and a Home column with people, status, power, alerts, climate, vacuum, cameras and an Assist chip. You change the result in the dashboard itself (edit mode) or in the integration options. One install gives you the dashboard and all its own cards.

<p>
  <a href="docs/screenshots/desktop.webp"><img src="docs/screenshots/desktop.webp" alt="YADASH on a desktop screen" height="240"></a>&nbsp;&nbsp;
  <a href="docs/screenshots/phone.webp"><img src="docs/screenshots/phone.webp" alt="YADASH on a phone, dark" height="240"></a>&nbsp;&nbsp;
  <a href="docs/screenshots/phone-light.webp"><img src="docs/screenshots/phone-light.webp" alt="YADASH on a phone, light" height="240"></a>
</p>

Select a screenshot to see it at full size.

<p>
  <a href="https://www.youtube.com/watch?v=uCHaDaiNXGw"><img src="https://img.youtube.com/vi/uCHaDaiNXGw/hqdefault.jpg" alt="Watch the YADASH video on YouTube" width="480"></a>
</p>

Click the picture to watch the YADASH video on YouTube.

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
- Bubble Card 3.4.3 or later. It is the only community card that YADASH needs. The setup flow offers to install it from the Marketplace.
- The cards that YADASH ships (pop-up, media carousel, media player, weather, alerts and others) are inside this integration. You do not install them separately.

## Known limits

- This is a young project. Expect rough edges and report them in the issue tracker.

## Privacy

YADASH runs inside your Home Assistant. Some cards fetch pictures or data from outside hosts (for example artwork and radio logos). The optional chat assistant uses the service you configure.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). Tests: `pip install pytest aiohttp pillow` then `python3 -m pytest tests`. The browser test suite and demo Home Assistant are described in [docs/e2e/README.md](docs/e2e/README.md).

License: MIT, see [LICENSE](LICENSE). Bundled third-party material is listed in [NOTICE.md](NOTICE.md).

---


## Add a language

YADASH keeps its text in two places. Home Assistant text (setup, options, entity names, repairs) is in `strings.json` and `translations/<language>.json`. The text that belongs to YADASH itself is in `custom_components/yadash/i18n/<language>.json`. Home Assistant checks that the files in `translations/` contain only its own keys, so the YADASH text has a separate folder.

To add a language:

1. Copy `i18n/en.json` to `i18n/<code>.json`. Use the language code as the file name, for example `de.json` or `pt-BR.json`.
2. Translate the values. Do not change the keys. You can leave out a key, and YADASH then uses the English text.
3. For the setup screens, copy `translations/en.json` to `translations/<code>.json` and translate it.
4. Run `python3 -m pytest -q tests --ignore=tests/e2e`. The tests make sure that every file is valid JSON and uses only keys that `en.json` has.

The `appliances` section holds the names that people give their appliances, in lower case. YADASH reads the names of all languages at the same time, because a person can name a device in any language. A name of 4 letters or fewer must match a whole word. If YADASH learns a new kind of appliance, add its key to `en.json` and its names to every other language file.

## Areas and floors are required

YADASH builds the rooms of the dashboard from the **areas** (and **floors**) you set up in Home Assistant. A device
that has no area appears in no room, and a house without any areas gets a dashboard without rooms. The setup wizard
warns you when it finds no areas, or devices without one, and the dashboard then shows a card that says the same; you can
still go on, and the rooms appear by themselves once the areas are there.

How to fix it:

1. In Home Assistant open **Settings > Areas, labels & zones** and add each room as an area (for example Kitchen,
   Living room, Bedroom). Add floors too if you like: each floor becomes a group of rooms on the dashboard, rooms
   without a floor go in a group called Other. An area without an icon gets an icon from its name (for example a bed
   for "Bedroom", "Slaapkamer" or "Schlafzimmer"). An icon that you set on the area, or in YADASH, always wins.
2. Give every device its area: open the device (Settings > Devices & services, then the device) and choose its area.
   A single entity can also get its own area in its settings.
3. That is all: the dashboard is rebuilt by itself a few seconds after an area, floor or device changes.

## Set up

Adding the integration offers **Quick setup** (everything found automatically) or a short **wizard**: the name, web
address and icon of the dashboard, the main weather entity (asked only when you have more than one), the media players
of the main carousel, and a summary (with the community cards that are missing). Last, the wizard asks if YADASH
should be your default dashboard. It does this only if you say yes. Rooms follow the
Home Assistant floors and areas. Everything else (devices per room, media players, Home sections, style) is set on the
dashboard itself, in edit mode.

Afterwards, Configure opens a short menu: **Run the setup wizard again** (it keeps what you edited), **Dashboard behaviour**,
**Custom cards** (install community cards) and **Save and close**. Everything else is
changed on the dashboard itself, in edit mode (bar: Rooms, Players, Settings): rooms, cards, media players, the Home
column and its sections (including energy, alerts and the voice assistant), and the global settings (title, address,
sidebar, admin only, theme and style, currency, and Reset to defaults with Undo). Every field is a picker; there are no YAML fields.

## Edit mode on the dashboard

Every logged-in user sees a small cog in the bottom right corner of the generated dashboard. It puts the whole dashboard in edit mode, like Home Assistant's own dashboard editor: everything you can
change gets a light dashed outline (highlighted under the pointer), and a tap opens its settings instead of its normal
action.

- A room tile: the room (name, icon, sensors on the tile, devices shown, extra entities, main light, and its details:
  featured lights, motion, pets, appliances, order of the parts, headings, graphs). **Open room** opens the
  room pop-up to change its cards. **Tile: badge and indicators** sets the sensors per indicator (motion badge,
  which badge wins, alert badge, open doors and windows, appliances with icon, colour and finish time, light count,
  playing); empty means found in the room. The room tile also shows the power use of the room. This includes power
  sensors that are hidden in Home Assistant and the own use of a plug.
- A sensor in the room list: **Show as graph** (off by default). Sensors of the same kind, for example temperature,
  share one graph. The room setting **One graph per kind of sensor** works only for sensors that have this switch on.
- A media player: kind, name, room, idle picture, TV, move to the front while playing, input button, talk field, and for a music player the rooms of the viewing device in which the main screen shows it (needs device location);
  move it earlier or later in the list of players, or take it off the dashboard. These settings are per player,
  shared by every carousel that shows it.
  **Volume control** (every player) picks the player whose volume the volume chip and the two-finger dial change.
  Automatic: a Music Assistant player uses its Sonos. A TV uses the receiver or soundbar of its room while that one is on
  with the TV as its source (TV, ARC, eARC). Without a clear match, the player uses its own volume. Self: always the player
  itself. You can also pick a media player.
  If that player has no volume level, the volume chip shows minus, mute and plus buttons (only the ones it supports)
  and the two-finger dial is off for it. TV and Apple TV cards have this volume chip too.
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
**Install community cards**: tick the cards, they are installed from the
built-in Marketplace (or HACS on older Home Assistant versions), and the result says what to do next (reload the browser). Without the Marketplace,
or when an install fails, each card gets a My Home Assistant link that opens it in the Marketplace. A Repairs issue (with the
same install flow) appears when a needed card is missing. Nothing is installed without your choice.

| Card | Used for | Needed |
|---|---|---|
| [Bubble Card](https://github.com/Clooos/Bubble-Card) 3.4.3 or later | buttons, switches, lights, people, climate, fans, the robot vacuum, scenes | required |

YADASH no longer uses Mushroom, Power Flow Card Plus, ApexCharts Card or Hue icons. If no card of your own uses them, you can remove them. If Hue icons is still installed, YADASH uses its `hue:` icons. Without it, YADASH uses mdi icons.

A Bubble card that is narrow on the screen (for example a half-width tile) shows only its icon, name and state: no plus and minus, no buttons and no slider. A narrow light slider works as an on / off button. The width is measured on the page, so it follows the phone, tablet or desktop layout.

## Bundled cards

The own cards come with this integration: pop-up, media carousel, media player and favourites, talk field (with the
intercom endpoint), weather, alerts, price bars, sensor graphs (the room and energy graphs), blinds, front door tools, card styles, camera tools (snapshot tile
with its picture cache), the chat assistant card, the glass theme, the vacuum room picker, the person trail map, the air conditioner card and the TV remotes with a touchpad for LG webOS and Apple TV (loaded only when Home Assistant has
such a TV; the plain TV remote card works with any TV), the light slider card (`custom:yadash-light-slider`) and the
master switch card (`custom:yadash-master-card`) and the chips card (`custom:yadash-chips-card`, the group headings and the chips on the music cards).

The media player shows a star next to the song title: filled when the song is a Music Assistant favorite, and a tap
changes it. It works for songs played by Music Assistant and for Apple Music songs on the Sonos itself. Radio, TV,
AirPlay and the Sonos's local files have no star. Turn it off with "Show favorite star" in the card editor.

Album art cache: Home Assistant keeps album covers on its own disk, so every phone and browser loads them fast. You set
the size in the settings of a music player in edit mode (default 100 MB, 0 turns it off). The size counts for the whole
server. The settings also show how big the cache is now, and an administrator can clear it there. When the cache is
full, the covers used longest ago go first.

Dashboard behaviour (built in, each with its own switch): haptic feedback ("Vibrate on touch", under Settings > General),
Escape closes dialogs and the two-finger volume dial (on by default: it takes over two-finger pinch-zoom and scrolling).
These last two are under Settings > Dashboard behaviour in edit mode and in Configure. Five more switches are only in
Configure, under Dashboard behaviour: slider guard, loading big cards only when needed, a cover while reconnecting,
preparing pop-ups in the background and keeping floating buttons in place. They are always on in edit mode. They act only on the YADASH dashboard. When one of them is also
installed as its own integration, that one is used and the bundled copy is not loaded, so nothing loads twice.

LG TV pointer side channel: the LG touchpad can send pointer movement over its own connection, which can feel smoother.
It is off by default. To turn it on, open Configure, then Dashboard behaviour, and restart Home Assistant. The port is
8124 by default, and your device must be able to reach it. The side channel uses HTTPS when Home Assistant has its own
certificate, else HTTP. If only a proxy adds HTTPS, the side channel cannot connect. If the connection fails,
the touchpad uses the normal Home Assistant connection. If you also installed `webos_pointer` as its own integration,
turn the side channel on or off in that integration instead.

## Energy pop-up

The Energy pop-up on Home shows, from top to bottom:

- The electricity price graph (prices only), the power graph and the gas price graph with the gas use. When EnergyZero
  is set up, the gas graph shows tomorrow's gas price as one extra bar with an outline and the label "tomorrow":
  tomorrow's market price plus today's taxes and costs.
- The energy flow card of Home Assistant itself (today, in kWh, from the Energy dashboard). Water is off by default.
  To show it, tap the flow card in edit mode and turn on "Energy flow: show water".
- Three cost tiles: gas, electricity and "Total today". Every amount has 2 decimals, with the decimal mark of the
  Home Assistant language. A narrow gas tile leaves out the word "Gas".
- The "Live top power users" list: the devices that use the most power now.

## Lights and colors

Each light is a slider with a power button and a color button. Tap the slider to set the brightness at that place.
Every light that has colors gets its own color pop-up: brightness, white and color sliders, the white tones (Warm,
Neutral, Cool) and a row of color dots. Hold a color dot to save the light's current color into it, or tap the + dot to
add the current color as a new dot (up to 12). The dots are the same for every light, and only an administrator can
change them. You remove a dot in the YADASH settings, with the color presets.

## Home tiles and badges

The small tiles at the top of Home show a small icon badge only when there is something to say. People: how many
people are home. Lock: an open lock while a lock is open. Alarm: a shield when armed, a red siren when triggered. Car:
a bolt while charging, a plug when plugged in. Weather: a warning sign while a weather warning is active (Meteoalarm,
KNMI, DWD, NWS and similar).

## Top tiles

You choose the tiles at the top of the main screen in Settings > Main screen sections > Top tiles. Tap the tiles in
the order you want them. Tap a selected tile to hide it. The picker uses the same data as edit mode: a tile that you
hide with its ✕ is not selected in the picker, and a tile that you hide in the picker shows in Settings > Hidden items.
The tiles are people, cameras, doors and windows, locks, alarm, weather and cars. A tile shows only when your system
has something for it.

## Glass theme

The glass theme gives cards and pop-ups a glass look, in light and dark mode. In light mode the bright UI colors are
pastel (room tiles, icons, chips, alerts, price and energy bars). The colors of a light stay exact. The buttons on a
Bubble card (for example the play and dock buttons of a vacuum, or the climate box) have a light glass fill and a clear
rim, so they are easy to see.

## Appliances

YADASH shows appliances that run, with the time left. Every appliance has a type: washing machine, dryer, dishwasher,
oven, microwave, EV charger, heat pump, boiler or other. YADASH finds the type by itself. To change it, open the room
settings, then Appliances, then the cog of the appliance. The type sets the icon, the color and the power at which the
appliance counts as running. "Other" shows the icon of the device itself. Switch this off with "Detect appliances" in
Settings > General. To find an appliance, YADASH reads the English names in the Home Assistant
registry first. It also knows the names of appliances in 31 languages, because a person can name a device in any
language. To add a language, see "Add a language" above.

## Managed dashboard

The dashboard is **managed**: the integration rewrites it on every options change, on area / device / entity / floor
registry changes (debounced 15 s) and when you call `yadash.regenerate`. Edits made in the dashboard editor are
overwritten; use the dashboard edit mode and its Settings for your own overrides. Removing the integration deletes the generated dashboard.

## Domain tabs

If you switch on Settings > Domain tabs in edit mode, the dashboard gets extra tabs after Home. Each tab shows one kind of device: lights, switches, fans, covers, climate, media, locks, vacuums, sensors, binary sensors, cameras or toggles (`input_boolean`).

- Sensors, binary sensors, covers and media players are grouped by device class. The other kinds are grouped by room.
- The tabs show every device of that kind, also the hidden ones. A device is hidden if it is hidden in Home Assistant or hidden in a YADASH room. Hidden tiles are slightly dimmed.
- Lights, switches, fans and toggles get one switch for the whole tab and one switch per group (`custom:yadash-master-card`). These switches do not change hidden devices.
- On the Switches tab, a switch counts as power if its device class is outlet, it has a power sensor, or its name has plug, socket, outlet, light or lamp (or the Dutch words stekker or stopcontact). These are grouped by room. All other switches are in one group "Other switches" at the end, without a master switch.
- A switch that Home Assistant shows as another type ("Show as": fan, light, cover, lock, siren or valve) is left off the Switches tab. Its new entity is on the tab of that type.
- If a light, switch, fan or toggle has a power sensor (on the same device, or named `sensor.<name>_power`), its card shows the power use. The power is the load through the switch. A plug's own use (`*_device_power`) is used only when the device has no other power sensor. The group and tab switches show the total. A faint graph behind the text shows the last 24 hours.
- The Cameras tab shows a picture of each camera, grouped by room. The picture refreshes every 10 seconds. Tap it to open the live view.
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
charging state, time to full, charge limit marker), tiles (charging, plug, lock, linked charger), the car's climate control
(on or off and the target temperature), a charge limit slider and a map. Every block only shows when its entity exists;
**Add card** works as in the other pop-ups.
A car's climate control is in its pop-up and not in the Home climate list. YADASH finds it on the same device as the car's
battery, range, charging or location entity. Else it takes a climate entity of a car integration (for example Tesla, Audi,
Volkswagen, BMW, Kia, Hyundai or Renault). In **Settings per car**, **Climate control** adds one to the pop-up by hand. A climate picked
by hand also stays on Home. "None" stops the automatic pick. A climate entity that matches no car stays on Home.
With two or more cars, Home shows one car tile and one **Cars** pop-up. A row of car names at the top of the pop-up selects
the car to show. The first car shows when the pop-up opens. The tile is green if any car charges. Else its color and battery
badge show the car with the lowest battery (red below 20%, orange below 40%, else blue). Tap the tile in
edit mode for **Electric cars**: the cars and chargers are chips with the found ones as the default, plus a name, location and climate control per car.
The card can also be used on its own: `type: custom:yadash-ev-card`, `battery: sensor.xxx`; the other entities are found on
the same device (visual editor included). A personal car tile (`home.car`) keeps its own tile and pop-up.


### Charging control

A car's pop-up can show controls from [EV Smart Charging](https://github.com/jonasbkarlsson/ev_smart_charging) or [Solar Energy Management](https://github.com/traktore-org/sem-community) (SEM).

- EV Smart Charging: status, start and stop, the charger switch, **EV connected**, **Continuous**, **Keep powered** and the charging plan with the price per time slot.
- SEM: status, charge mode, the targets **At least** and **Up to**, **Charge by**, pause, charging power, session energy, solar share and the charging plan with the price per time slot.

YADASH picks the setup that reads the battery sensor of the car. With one car, it picks the only setup, EV Smart Charging first. If more than one setup exists, **Electric cars** in edit mode has a **Charging control** choice per car.

If both EV Smart Charging and SEM can serve a car, its pop-up has an **EVSC | SEM** switch next to the **Charging** heading. Each user can change it. The switch only selects which controls show. It does not change EV Smart Charging or SEM, so both can still operate the charger.

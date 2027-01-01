# YADASH reference

This page has the details of YADASH. For the install steps and a short overview, see the [README](../README.md).

## Add a language

YADASH keeps its text in two places. Home Assistant text (setup, options, entity names, repairs) is in `strings.json` and `translations/<language>.json`. The text that belongs to YADASH itself is in `custom_components/yadash/i18n/<language>.json`. Home Assistant checks that the files in `translations/` contain only its own keys, so the YADASH text has a separate folder.

To add a language:

1. Copy `i18n/en.json` to `i18n/<code>.json`. Use the language code as the file name, for example `de.json` or `pt-BR.json`.
2. Translate the values. Do not change the keys. You can leave out a key, and YADASH then uses the English text.
3. For the setup screens, copy `translations/en.json` to `translations/<code>.json` and translate it.
4. Run `python3 -m pytest -q tests --ignore=tests/e2e`. The tests make sure that every file is valid JSON and uses only keys that `en.json` has.

The `appliances` section holds the names that people give their appliances, in lower case. YADASH reads the names of all languages at the same time, because a person can name a device in any language. A name of 4 letters or fewer must match a whole word. If YADASH learns a new kind of appliance, add its key to `en.json` and its names to every other language file.

## Areas and floors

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
sidebar, admin only, theme and style, currency, and Reset to defaults with Undo). The integration settings use forms. Cards you add can also have a YAML editor.

## Edit mode on the dashboard

A small cog in the bottom right corner of the generated dashboard opens edit mode. With the default settings, only administrators see it. To let every user edit, switch off **Only administrators can edit** in Settings > General. Some settings stay for administrators only (the global settings, the cards on Home and in rooms, the color dots and the top tiles). It puts the whole dashboard in edit mode, like Home Assistant's own dashboard editor: everything you can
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
- [Belongs to](#belongs-to) controls who sees a room, group, Home section or card.
- **Players** in the bar: the Home carousel (as above); **All players** there lists every player the dashboard knows.
- A Home column card: only its part (People, Weather, Cameras, Locks, Alarm, Robot vacuum, Electric cars, Alerts, Doors and windows, Voice assistant,
  Announce field, Media players, Climate (thermostat + air conditioners, found automatically; a name and pop-up card each), Outside, Energy), with Show on the dashboard and Reset to defaults for that part.
  **All Home settings** there opens the whole Home column, with every part (also the ones switched off).
- In an open Home pop-up (Energy, Weather, People, Cameras, Alerts, ...): tap a card to hide it or move it; **Add card**
  adds one with the card's own editor; **Cards** lists every card (hidden ones too) with Reset; **Settings** opens
  that part of the Home column (for Energy: the sensors, price bars hours and graph hours).
- To open a pop-up from another pop-up, see [Add a custom pop-up](#add-a-custom-pop-up).
- A talk field's **Presets** button: its talk presets (shared list, its own list, or none).
- In an open room pop-up, a card: show or hide it (only on the dashboard; the device keeps working), move it up or
  down, "Reset to defaults". In edit mode: tap opens a room or pop-up, press and hold lifts an item so you can drag it to a new place inside its group, hold and release opens its settings (a right-click too). Drag the bar on the right edge of a room tile or a Home pop-up card to resize it. **Add card** adds a card with the card's own visual editor and a live preview; added
  cards (orange outline) open their editor: edit, move or remove. They are stored in the room's options, so they
  survive regeneration.
- In a room pop-up, the cameras found in the room are a part of their own, **Cameras**, with a heading like Motion
  or Doors and windows. A camera does not go into another part: press and hold it to move the whole Cameras part, and
  use its x to hide it. A camera card of your own (Add card) also goes in this part, and it replaces the cameras that YADASH finds.
- In a room pop-up, fans have their own part, **Fans**, after the lights. The scenes and scripts of the room are one row of buttons that wraps where the screen ends. A button shows its name without the room name ("Bedroom Relax" shows as "Relax") when **Shorten device names** is on in Settings > General.
- Names: Home Assistant puts the device name before the name of an entity ("Hall sensor Occupancy"). The settings of a card in a room pop-up have the switch **Name without the device name**. With it on, YADASH shows only the name of that entity ("Occupancy"). The switch is per entity and it is off by default.
- A group of your own in a room pop-up folds when you tap its heading. The editor of a room card has **Tap** and **Press and hold** (Automatic, Toggle, Show more info or Nothing), and a card that you added has the switch **Automatic height**.

When editing a card, **Save** puts the change in the current draft. In the edit bar, **Done** applies the draft and leaves edit mode. **Cancel** in the edit bar discards the draft. The dashboard reloads its configuration after saving. Edit mode and Configure write the same options.

## Belongs to

In edit mode, open an item's settings and choose one or more Home Assistant people under **Belongs to**. Each person needs a linked user account. Clear the field to share the item with everyone who can see its parent. Administrators and accounts under **Settings > General > Users who can see all rooms and groups** can see all assigned items.

- **Rooms and groups.** A room inherits its group's owners unless you assign owners to the room itself. Room assignments also cover the room pop-up and its nested controls.
- **Cards.** Tap a room entity or a card you added to set its owners. On Home, **Belongs to (this card)** applies to the selected card. The section setting applies to its generated cards and pop-ups. A card inside a restricted section or room can narrow the audience further.
- **People.** Open the People section and add a row under **Who can see each person and map**. Pick the person whose location you want to show, then choose the people who may see it. Include that person if they should see themselves. The Home count includes only visible people.
- **Electric cars.** In the car settings, select the battery sensor and set **Belongs to** for that car. The picker, lowest battery level and charging badge use only visible cars.
- **Alerts.** Home alert counts, alert lists and the doors and windows summary follow room assignments. Entity and car assignments also filter matching alerts. Failed integrations have no room and remain shared with everyone who sees Alerts.

These settings change what YADASH displays. They do not change Home Assistant permissions or hide data in the shared dashboard configuration, sensors or history. Keep safety warnings visible to everyone who needs them.

## Requirements

The setup summary offers **Install custom cards** when Bubble Card is missing. Select it to install the supported version, then reload the browser. You can also start the install from Repairs. If the Marketplace is unavailable or the install fails, follow the link in the setup result.

After an upgrade, **YADASH: old card entries** in Repairs lists standalone card integrations whose files are missing. YADASH loads its bundled cards where needed. You can remove the listed entries in **Settings → Devices & services → Integrations**, then restart Home Assistant to clear the notice.

YADASH supports [Bubble Card 3.4.3](https://github.com/Clooos/Bubble-Card/releases/tag/v3.4.3). It uses the card's templates and styles for buttons, lights, people, climate, fans and scenes. Setup leaves an existing installation unchanged. At startup YADASH logs a warning if the Marketplace reports a different installed version. For manual installs, check the version yourself. Changing Bubble Card affects every dashboard that uses it.

YADASH no longer uses Mushroom, Power Flow Card Plus, ApexCharts Card or Hue icons. If no card of your own uses them, you can remove them. If Hue icons is still installed, YADASH uses its `hue:` icons. Without it, YADASH uses mdi icons.

A Bubble card that is narrow on the screen (for example a half-width tile) shows only its icon, name and state: no plus and minus, no buttons and no slider. A narrow light slider works as an on / off button. The width is measured on the page, so it follows the phone, tablet or desktop layout.

## Bundled cards

YADASH includes these cards and tools — pop-up, media carousel, media player and favourites, talk field (with the
intercom endpoint), weather, alerts, price bars, sensor graphs (the room and energy graphs), blinds, front door tools, card styles, camera tools (snapshot tile
with its picture cache), the chat assistant card, the glass theme, the vacuum card and room picker, electric car and charging controls, the person trail map, the air conditioner card and the TV remotes with a touchpad for LG webOS and Apple TV (loaded only when Home Assistant has
such a TV; the plain TV remote card works with any TV), the light slider card (`custom:yadash-light-slider`) and the
master switch card (`custom:yadash-master-card`) and the chips card (`custom:yadash-chips-card`, the group headings and the chips on the music cards).

The media player shows a filled star when the song is a favorite in Music Assistant. Tap the star to add or remove the favorite. For Apple Music or Spotify playing directly on Sonos, YADASH uses the service's track ID to find the exact song in Music Assistant. If the Music Assistant connection is missing or unavailable, tap the dimmed star for setup help. The star stays hidden if the track cannot be identified or **Show favorite star** is off.

When you move Spotify playback between Music Assistant and the linked Sonos speaker, YADASH carries over the queue, the track and its position. In Music Assistant search, choose a service to browse and play its results. Artists with the same name keep their own discographies. Home Assistant administrators can give YADASH its own accounts and speaker connections for these features. See [Sonos and Music Assistant connections](SONOS-CONNECTIONS.md).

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

In the LG remote, drag an app to reorder the sources. Use the gear to hide sources or bring them back. When you close the settings, YADASH saves the order and visibility for that TV on the dashboard.

The LG touchpad uses the normal Home Assistant connection by default. You can turn on its faster pointer connection in Configure under Dashboard behaviour, then restart Home Assistant. If you installed `webos_pointer` separately, use that integration's setting. The faster connection needs HTTPS and access to its port, 8124 by default. If it cannot connect, the touchpad uses the normal connection.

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

Tiles that are on glow softly in their on color (switches, fans, unlocked locks, open shutters, cleaning vacuums and binary sensors). Settings > Colors has the on color of each type and one **Glow strength** slider (25 is the default, 100 is four times as strong).

## Home tiles and badges

The People badge counts visible people at home. An open lock means a lock is unlocked. The alarm shows a shield when armed and a red siren when triggered. The car shows a bolt while charging and a plug when connected. Its ring shows the lowest visible battery level.

The weather tile shows a warning when a detected binary sensor is on or a warning count is above zero. YADASH looks for enabled, visible sensors from `meteoalarm`, `knmi`, `dwd_weather_warnings`, `nws_alerts`, `weatheralerts`, `meteoalert` and `met_alerts`. Except for Meteoalarm, the entity ID or original name must contain a warning term such as `warn` or `alert`.

## Alerts

The alerts pop-up on Home lists safety sensors, low batteries, offline devices and integrations that failed to start or keep retrying. The alert tile shows a number for each group. A room tile shows a red dot for an alert in that room, or an orange dot with a battery icon for a low battery. The sensor **YADASH offline devices** does the offline check every 5 minutes.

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
rim, so they are easy to see. The top bar is see-through at the top of the page. After you scroll down, it gets a dark tint and a light blur, and the docked sidebar on a computer does the same.

Lite mode (Settings > Style) is for older tablets: no blur behind cards, pop-ups and menus, no shadows and no animations. It changes only the device where you switch it on.

## Appliances

YADASH shows appliances that run, with the time left. Every appliance has a type: washing machine, dryer, dishwasher,
oven, microwave, EV charger, heat pump, boiler or other. YADASH finds the type by itself. To change it, open the room
settings, then Appliances, then the cog of the appliance. The type sets the icon, the color and the power at which the
appliance counts as running. "Other" shows the icon of the device itself. Switch this off with "Detect appliances" in
Settings > General. To find an appliance, YADASH reads the English names in the Home Assistant
registry first. It also knows the names of appliances in 31 languages, because a person can name a device in any
language. To add a language, see "Add a language" above.

Each appliance in a room needs its own running sensor. To hide an appliance, tap its name in **Room settings > Appliances**. If someone else saves changes to the room's appliances while your editor is open, reopen the settings and apply your changes again.

### Choose a card for one appliance

In edit mode, tap the appliance or its running sensor in the room pop-up. You can also open **Room settings > Appliances** and tap the cog beside the appliance. Under **Card in the pop-up**, choose **Compact row** (default), **Tile card** or **Custom card**.

Administrators can choose an installed card or enter its type, such as `custom:ha-appliance-card`. Configure it in the visual editor or YAML, check the preview, then select **Use card** and **Save**. The card replaces the appliance row in **Appliances**. The room tile still uses the running sensor and time settings. Choose **Edit card** to change it later. Saving a standard row or tile removes the custom configuration.

## Managed dashboard

The dashboard is **managed**: the integration rewrites it on every options change, on area / device / entity / floor
registry changes (debounced 15 s) and when you call `yadash.regenerate`. Edits made in the dashboard editor are
overwritten; use the dashboard edit mode and its Settings for your own overrides. Removing the integration deletes the generated dashboard.

### Add a custom pop-up

For example, add a button in the Robot vacuum pop-up (`#vacuum`) that opens a second pop-up called `#vacuum-remote`.

1. Enter YADASH edit mode and open the Robot vacuum pop-up. Open **Cards > Add card** and choose **Pop-up card**.
2. In the code editor, set a unique `hash` and put the cards that should open under `cards`. Select **Add**.

   ```yaml
   type: custom:popup-card
   hash: "#vacuum-remote"
   name: Vacuum remote
   cards:
     - type: markdown
       content: Replace this with your remote card.
   ```

3. In the same parent pop-up, add a **Button** card. Set its tap action to **Navigate** and its navigation path to `#vacuum-remote`. You can also edit an existing button.

   ```yaml
   type: button
   name: Vacuum remote
   icon: mdi:gamepad-variant
   tap_action:
     action: navigate
     navigation_path: "#vacuum-remote"
   ```

4. Select **Done** in the edit bar. Open the Robot vacuum pop-up and try the button.

To change or remove the pop-up later, open the parent's **Cards** list in edit mode, select **Edit** beside the added pop-up, then choose **Save** or **Remove**. Select **Done** to apply the change. Remove the navigation button too if you no longer need it.

For a pop-up linked from the main screen, open **YADASH edit mode → Settings → Custom pop-ups**. Administrators can use **Add pop-up** or **Edit** to set the name, hash, height, and closing behavior. Add and edit cards in the **Cards** list, and drag the handles to change their order. Changes to cards are saved with the pop-up.

Use **Show code editor** for other options, such as a conditional pop-up's conditions or a card's grid size. Bubble pop-ups and cards without a compatible visual editor open in YAML. On Home, add a Button with a **Navigate** tap action and use the pop-up's hash as its path. Update that path if you change the hash. The definition takes up no space on Home and still works after a rebuild or when a group is folded.

YADASH moves existing definitions saved through Home's **Add card** into **Custom pop-ups**. This includes a Pop-up Card or Bubble Card pop-up saved directly on Home, or immediately inside a conditional card. Definitions already in `advanced.custom_popups` also appear in the list. Navigation buttons, other visible cards and definitions inside other cards retain their scope. A definition saved only in Home Assistant's dashboard editor needs to be copied into **Custom pop-ups** before a rebuild.

Give every pop-up its own hash. A built-in pop-up keeps its hash, and a definition in **Custom pop-ups** takes precedence over a nested pop-up with the same hash. Older duplicates appear in the list, with the last definition taking precedence. Removing that definition also removes its older copies so they do not return on the next rebuild.

## Domain tabs

If you switch on Settings > Domain tabs in edit mode, the dashboard gets extra tabs after Home. Only administrators see these tabs, and also the SEM tab. Each tab shows one kind of device: lights, switches, fans, covers, climate, media, locks, vacuums, sensors, binary sensors, cameras or toggles (`input_boolean`).

- Sensors, binary sensors, covers and media players are grouped by device class. The other kinds are grouped by room.
- The tabs show every device of that kind, also the hidden ones. A device is hidden if it is hidden in Home Assistant or hidden in a YADASH room. Hidden tiles are slightly dimmed.
- Lights, switches, fans and toggles get one switch for the whole tab and one switch per group (`custom:yadash-master-card`). These switches do not change hidden devices.
- On the Switches tab, a switch counts as power if its device class is outlet, it has a power sensor, or its name has plug, socket, outlet, light or lamp (or the Dutch words stekker or stopcontact). These are grouped by room. All other switches are in one group "Other switches" at the end, without a master switch.
- A switch that Home Assistant shows as another type ("Show as": fan, light, cover, lock, siren or valve) is left off the Switches tab. Its new entity is on the tab of that type.
- If a light, switch, fan or toggle has a power sensor (on the same device, or named `sensor.<name>_power`), its card shows the power use. The power is the load through the switch. A plug's own use (`*_device_power`) is used only when the device has no other power sensor. The group and tab switches show the total. A faint graph behind the text shows the last 24 hours.
- The Cameras tab shows a picture of each camera, grouped by room. The picture refreshes every 10 seconds. Tap it to open the live view.
- A search field at the top of a tab filters the tiles by name, entity id or group. A tap on a group heading folds the group. On the Sensors and Binary sensors tabs, a device with several sensors gets its own sub-heading, and counters (daily, monthly, lifetime) are in a folded "... totals" group.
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

Tap the Home car tile to see the selected car. The **Electric car** card shows battery level, range, plug and charging state, time to full and the charge limit. The pop-up can also show charging controls, the lock, a linked charger, climate controls, a charge limit slider and a map. Each block needs a matching entity. Use **Add card** to add your own cards.

When a charger is linked to the car, its switch sets the charging status while the switch is available. If the switch is unavailable or missing, YADASH uses a current power reading, then the car's own charging status. **Charger input** shows the measured draw in W or kW when a reading is available.

A car's climate control is in its pop-up and not in the Home climate list. YADASH finds it on the same device as the car's
battery, range, charging or location entity. Else it takes a climate entity of a car integration (for example Tesla, Audi,
Volkswagen, BMW, Kia, Hyundai or Renault). In **Settings per car**, **Climate control** adds one to the pop-up by hand. A climate picked
by hand also stays on Home. "None" stops the automatic pick. A climate entity that matches no car stays on Home.
With two or more cars, Home shows one car tile and one **Cars** pop-up. A row of car names at the top of the pop-up selects
the car to show. The first visible car is selected initially. The tile is green if any visible car charges. Else its color and battery
ring show the visible car with the lowest battery (red below 20%, orange below 40%, else blue). Tap the tile in
edit mode for **Electric cars**: the cars and chargers are chips with the found ones as the default, plus owners, name, location and climate control per car.
The card can also be used on its own: `type: custom:yadash-ev-card`, `battery: sensor.xxx`; the other entities are found on
the same device (visual editor included). A personal car tile (`home.car`) keeps its own tile and pop-up.


### Charging control

A car's pop-up can show controls from [EV Smart Charging](https://github.com/jonasbkarlsson/ev_smart_charging) or [Solar Energy Management](https://github.com/traktore-org/sem-community) (SEM).

- EV Smart Charging: status, start and stop, the charger switch, **EV connected**, **Continuous**, **Keep powered** and the charging plan with the price per time slot.
- SEM: status, charge mode, the targets **At least** and **Up to**, **Charge by**, pause, charging power, session energy, solar share and the charging plan with the price per time slot. The **Charge now** button sets the charge mode to now and switches the charger on. The mode from before comes back when charging is done, when you pause, when you unplug the car, or when you tap the button again.

If SEM no longer offers the previous mode, YADASH turns the charger off. When a cost total covers multiple chargers, the card labels it **All chargers**. A dash means the cost is unavailable. A monthly total marked **partial** covers only the days for which YADASH has a cost.

YADASH picks the setup that reads the battery sensor of the car. With one car, it picks the only setup, EV Smart Charging first. If more than one setup exists, **Electric cars** in edit mode has a **Charging control** choice per car.

If both EV Smart Charging and SEM can serve a car, its pop-up has an **EVSC | SEM** switch next to the **Charging** heading. Each user can change it. The switch only selects which controls show. It does not change EV Smart Charging or SEM, so both can still operate the charger.

## People and places

The People pop-up shows where each person is. For a person who is away, YADASH shows the town when a tracker gives it (the Companion app, or a town or address attribute of another tracker such as iCloud3 or Life360). Else it shows the distance from home. The setting **Look up the town online** in the People pop-up is off by default. When it is on and no tracker gives a town, YADASH sends the position to OpenStreetMap and shows the town. It asks again only after a move of more than 500 m, and at most once per 5 minutes per person.

The People overview and the individual map show the age of the location from the active tracker. The label **Tracker** means YADASH used the tracker's last Home Assistant update because a GPS fix time was unavailable. The active device name appears when a person has more than one linked tracker.

## Services

- `yadash.regenerate` builds the dashboard again.
- `yadash.charge_now` starts the charging of a car with SEM.
- `yadash.sonos_takeover` moves the Music Assistant queue to native Sonos playback. `yadash.sonos_handback` moves the native Sonos queue to Music Assistant. `yadash.sonos_top_up` adds related tracks. [Set up the player connections](SONOS-CONNECTIONS.md).
- `yadash.webos_move`, `webos_click`, `webos_scroll`, `webos_clear_channels`, `webos_scan_channels` and `webos_sort_channels` are for an LG TV.

The services `sonos_cards.*` and `webos_pointer.*` from before 0.4.9 no longer work. Change an automation or script that calls them to the new names.

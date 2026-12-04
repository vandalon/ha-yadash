# Changelog

## Unreleased

- BUG: room tiles kept old values after YADASH reloaded (this happens after a Home Assistant start when there are alerts). The tiles now connect again by themselves.
- BUG: a room tile now shows a new name, subtitle, pet or badge setting at once, and a tile that moves to another room no longer gets the values of the old room.
- BUG: making the dashboard is much faster on homes with many devices. Appliance detection and speaker matching no longer scan all entities again for each room or speaker.
- BUG: edit mode no longer fails with an error when a Music Assistant player is not in the entity registry.
- BUG: rare errors in edit mode when two requests used the same snapshot at the same time.
- BUG: a new device without a room, or the removal of a YADASH sensor, no longer makes the whole dashboard again.
- BUG: the power graphs on the domain tabs load the history once for all cards, not once per card.
- BUG: an open pop-up uses less processor time: the place for the settings button is no longer searched again every second.
- BUG: the LG TV pointer no longer freezes when the connection to the TV breaks. It goes back to the normal Home Assistant connection.
- BUG: a refused Music Assistant request no longer leaves a connection open.

## 0.3.14

- FEATURE: the YADASH dashboard uses the glass theme and the Ocean background by default. It applies only to the YADASH dashboard, so your other dashboards keep their own theme. A theme or background that you chose in Settings stays. To turn them off, pick "None" in Settings > Style.
- CHORE: README: new screenshots (desktop, phone dark and light), and the "Not in this version" part is removed.

## 0.3.13

- BUG: edit mode starts and saves faster on systems with many entities. Finding the Music Assistant twin of each speaker no longer reads all entities again for every card.
- FEATURE: domain tabs. If you switch on Settings > Domain tabs, the dashboard gets extra tabs after Home, one per kind of device (lights, switches, sensors and more). Sensors, binary sensors, covers and media players are grouped by type, the others by room. Hidden devices show too, slightly dimmed. Lights, switches, fans and toggles get one switch for the whole tab and one per group. These switches do not change hidden devices. If a device has a power sensor, its card and the group and tab switches show the power use, with a faint graph of the last 24 hours behind it. You choose the tabs and their order in the same place. Off by default. On the Switches tab, switches that power something (plugs, outlets, lights, or with a power sensor) are grouped by room, and the other switches are in one group "Other switches" without a master switch. The power shown is the power that goes through the switch, not the plug's own use (`*_device_power`, used only when there is nothing else). A switch that Home Assistant shows as a fan, light, cover, lock, siren or valve ("Show as") is left off the Switches tab, because its new entity has its own tab.
- CHORE: YADASH no longer needs Bubble Card. The light sliders in room pop-ups are now a YADASH card (`custom:yadash-light-slider`): you drag anywhere on the pill to set the brightness, down to off. The palette and power buttons, the icon tap and the long press work as before.
- BUG: rooms showed "Configuration error" instead of the light sliders when Bubble Card was not installed.
- BUG: the power on a room tile also counts power sensors that are hidden in Home Assistant, including a plug's own use.
- BUG: in edit mode the page or room pop-up no longer jumps to the top after you remove or change something.
- BUG: if you touch or move the page a little in edit mode, the menu bar now stays. It hides only after about 30 px of real movement, and it comes back about 0.1 s after the movement stops. After you lift your finger, the slow end of a fling counts as stopped.
- FEATURE: the cameras in a room pop-up are now their own part, "Cameras", with a heading. A camera card of your own goes there too. In edit mode you move or hide that part like Motion or Doors and windows. Before, a camera sat under Devices but on a row of its own, and a drop next to another device did not work.
- BUG: the edit gear no longer shows on top of the startup screen. After the startup screen goes away, the gear comes back.
- CHORE: the "Location" chip in the top bar and its pop-up are removed. If your saved settings still list the chip, YADASH skips it. The `sensor.this_device_area` support stays.
- BUG: the media favorites card looked up missing covers in the Dutch Apple Music store. It now uses the country of your Home Assistant (Settings > System > General), or the US store if none is set.
- CHORE: the vacuum map zoom script is removed. It needed a helper (`input_text.vacuum_map_view`) that YADASH does not create. The vacuum room picker works as before.
- BUG: the media cards and "Play on Sonos" found a Music Assistant stream only on port 8097. They now read the stream port from Music Assistant. If Music Assistant cannot tell, they use 8097, its default.
- FEATURE: a microwave is now found as an appliance, with its own icon. Before, YADASH skipped it so that it did not show as an oven.
- FEATURE: appliance detection works in all European languages. YADASH first reads the English names that Home Assistant keeps for each entity (in any language). For names that you type, such as a smart plug called "Lave-linge" or "Pralka", it has a built-in list of washing machine, dryer, dishwasher, oven and microwave names in about 30 European languages. Each language has its own file in `i18n/<language>.json`, and the README tells you how to add a language.
- CHORE: code comments and examples use neutral names instead of the author's own rooms and stations.
- CHORE: the hidden option `use_existing_helpers` and the old helper names (`sensor.room_<area>`, `sensor.alerts_errors`, `sensor.alerts_warnings`) are removed. YADASH always uses its own helpers. If your saved settings still have the option, YADASH ignores it.
- BUG: room tiles with an icon from an icon pack (for example `hue:room-living` from hass-hue-icons) often showed an empty circle after a page refresh. The tile now waits until the icon pack is loaded before it sets the icon.

## 0.3.12

- CHORE: YADASH now needs Home Assistant 2026.9 or newer, and no longer reads devices (child devices too) in a way that 2027.9 removes.

## 0.3.11

- BUG: rooms and devices that Home Assistant lists as child devices (for example a Shelly channel) show again.
- FEATURE: each sensor in a room has a "Show as graph" switch, off by default. Tap the sensor or the graph in edit mode. Sensor graphs that appeared by themselves are now normal cards.

## 0.3.10

- FEATURE: "Lights with their own slider" now sits right under "Main light" in the room settings.
- FEATURE: the loading screen at startup leaves as soon as the main dashboard has its states, without waiting for all of Home Assistant.
- FEATURE: holding a room shows a see-through on/off pop-up.
- BUG: pinch to zoom on a map, camera image or chart no longer turns the volume dial or the room light.
- BUG: in edit mode the lights in a room's "lights" pop-up can be tapped for their settings.
- BUG: after Done, a resized tile no longer shows its old size for a few seconds.
- BUG: a person's map pop-up has a close button.
- BUG: switch tiles show the power of the connected device, not the power that the smart plug itself uses.

## 0.3.9

- FEATURE: a car pop-up with SEM shows a price chart of the SEM energy plan, with the planned charging times marked.
- FEATURE: a car pop-up shows the charging controls of EV Smart Charging or SEM. With both, an **EVSC | SEM** switch in the pop-up selects at once which controls show.
- Electric cars: you can choose the device tracker for each car's map. The name in that row is no longer required.
- Edit mode settings: "Add" on a list such as Car names shows its window again.
- Energy pop-up: the gas price has its own chart (daily prices of the last 30 days, in blue). The gas line in the power price chart is gone.
- Edit mode: an old Undo popup no longer stays on screen after two quick actions.
- Room tiles: show the room's current power use where there is space (second line, else the name line).
- Room pop-up: a dragged camera height is now drawn.
- Room graphs: tap a name under the graph to open that entity (to hide it, for example).
- Room pop-up: a tile dragged to the full width no longer drops back to half on a phone.
- Media player: a star next to the song title shows whether the song is a Music Assistant favorite, and a tap adds or removes it. Every user can remove a favorite now. Turn the star off with "Show favorite star" in the card editor. Needs a restart of Home Assistant.
- Media player: the song title takes at most half the card. A longer title scrolls back and forth, or is cut off if the device asks for less motion.
- Media player: a card set to only the Music Assistant player now follows the Sonos while the Sonos plays its own queue, so the badge says "Sonos" and not "Music Assistant".
- Favorites: one saved both on Sonos and in Music Assistant is one tile with the tag "S + MA".
- Favorites: holding a tile only opens the menu. A big copy of its cover no longer covers it.
- LG TV touchpad: you can turn on the pointer side channel under Configure, Dashboard behaviour. It is off by default and needs a restart of Home Assistant. It works over HTTP, or over HTTPS with Home Assistant's own certificate. A faint lightning icon on the touchpad shows that the side channel is connected.

## 0.3.8

- YADASH is now a normal Home Assistant dashboard, so the start screen works with nothing to set up. An existing install is moved over by itself and a copy of the old dashboard is kept. Remove the `extra_module_url` line for `yadash-switch.js` if you added it.
- Media player: idle drawings for more speakers (Sonos, HomePod, Echo, Nest, Symfonisk, receivers, streamers, Sony and a plain speaker), picked from the make and model.
- Holding a room shows a short on/off pop-up and switches all its lights the same way.
- Room pop-up: a device tile can be dragged on its own.
- Landscape: the first rooms heading is level with the announce field.

## 0.3.7

- While Home Assistant starts, a YADASH default dashboard shows a placeholder with the startup progress and switches to the dashboard when it is ready. A reload keeps the dashboard in the sidebar.
- Edit mode: better drag preview and drop spots, the voice assistant and announce field are two separate items that can swap places, and the close badges are centered.
- Announce field: presets can be edited in the TTS card editor and from the main screen settings.
- Media player: volume is top right on big player cards. On narrow cards shuffle and crossfade sit next to it. A short text shows what a button did, and buttons give haptic feedback.
- Without an energy tile, the alerts tile takes the full row and names its counters.
- Energy pop-up: the current gas price is a line in the price graph.
- Setup wizard: ends on a summary with links to the Home Assistant settings, asks about the default dashboard before it, and new installs use "Yadash" at /ya-dash with the cover screen off.
- YADASH has its own sidebar icon.

## 0.3.6

- Fixed: the room sensors ran two timers outside Home Assistant's main loop, which could make Home Assistant hang.

## 0.3.5

- A music player can now be shown on the main screen for a device in chosen rooms (player settings, "Show for a device in these rooms"; needs device location).
- A room without its own screen on the dashboard now matches too.

## 0.3.4

- The settings you change on the LG and Apple TV remote cards (button rows, tile order, hidden apps, volume slider, speeds) now survive a restart. An option you change in the YADASH player dialog still wins.

## 0.3.3

- LG webOS and Apple TV remote cards 1.4.0: hide and sort the app tiles at the top (open the cogwheel, hold a tile and drag it; a small x hides an app), and tap anywhere on an app row to show or hide it.
- Dragging inside the settings needs a 300 ms hold on a touchscreen, so scrolling the settings does not move items.
- The volume slider button and volume - / + always share one row in the button rows.
- Tapping an app tile while the cogwheel is open does not start the app.

## 0.3.2

- LG webOS and Apple TV remote cards 1.3.0: order the buttons in your own rows (drag them in the cogwheel or the card editor), and a volume device with a volume slider for the LG remote too.
- The Apple TV mute button follows the volume device, so there is one setting for volume and mute. The LG player dialog now has the volume device field.
- Edit bar: stays centered when the page is wider than the screen.

## 0.3.1

- Media player: play options on Music Assistant items (play now, next, add), "Don't stop the music", crossfade, and a mute button in the volume pop-up.
- Tap the source chip to move the music between Music Assistant and the Sonos. A warning lists songs that cannot move.
- "Keep the music going" also works while playing on the Sonos.

## 0.3.0

First public version.

- The integration generates the dashboard from your areas, devices, entities and floors.
- All cards of the dashboard are inside the integration: pop-up, media carousel, media player, weather, alerts, price bars, blinds, camera tools, TV remotes, chat assistant, glass theme, vacuum room picker, trail map, air conditioner card and more.
- Edit mode on the dashboard, a setup wizard, and a Repairs issue when a community card is missing.
- Tests, a demo Home Assistant and a browser test suite are included.

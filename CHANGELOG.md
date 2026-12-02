# Changelog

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

# Changelog

## Unreleased

## 0.5.3-beta05

- Keep the Apple TV keyboard focus border visible inside the text field on desktop and phone.

## 0.5.3-beta04

- Open the relevant Home Assistant settings directly from YADASH repair notices.
- Suggest the Music Assistant server address and verify selected Sonos speakers using Home Assistant's device details. On upgrade, try to fill in missing Sonos connections for speakers already registered, while respecting saved connections and removals. Keep dashboard startup separate from Sonos connection updates.
- Show the last location update in the People overview and the individual map. Show the active device when a person has several trackers.
- Keep Apple TV app names readable when artwork is missing and verify App Store matches by bundle ID.
- Read the updated Home Assistant 2027.1 Energy configuration for automatic sensors and daily energy costs.

## 0.5.3-beta02

- Restore the media player's favorite star for supported Spotify and Apple Music tracks playing directly on Sonos. Keep the star tied to the current track when Music Assistant plays through Sonos.
- Show how to set up or reconnect Music Assistant when YADASH cannot read favorites.

## 0.5.3-beta01

- Edit custom pop-ups visually in dashboard settings and switch to YAML for advanced edits.
- Keep a charger in standby when it only draws idle power, even if the car still reports that it is plugged in.
- Add administrator-managed Music Assistant and Sonos connections in YADASH. Verify Spotify queue order, track identity and position when moving playback between the two. See the [connection and rollback guide](docs/SONOS-CONNECTIONS.md).

## 0.5.2

- Fix drag and drop on the LG remote's source strip and in its settings, including when some sources are hidden.
- Save source order and visibility to the YADASH dashboard so they survive a reload or rebuild. The managed remote also works alongside the standalone LG integration.

## 0.5.1

- Move Spotify playback between Music Assistant and native Sonos while keeping the queue in order and resuming at the current track and position.
- Keep Music Assistant search, artist and album browsing, and playback on the selected service. Keep different artists with the same name separate.
- Use a linked charger switch to decide if the car is charging, then the measured power, then the car's own status. Show measured charger input in W or kW.

## 0.5.0

- Move saved Home pop-up definitions into **Settings → Custom pop-ups**. Their buttons, hashes, content and conditions keep working, and their hidden tiles no longer appear while editing Home.
- Keep the media player help inside its card so nearby controls stay usable. Hide the help while another pop-up covers the player.
- Close only the top pop-up on an outside tap and keep that tap from activating controls underneath. This includes music search and the Apple TV and LG volume controls.
- Add desktop Chromium and iPhone WebKit pop-up fixtures and make the install, upgrade and device checks explicit for each release.

- Keep the Home carousel visible when a location-based player points to a missing entity.
- Use the same position for dragging and sliding the media carousel to keep it from jumping during a swipe.
- Keep the selected slide when the carousel layout updates during a swipe.
- Keep the carousel visible when switching players and preserve a pending selection if Home Assistant briefly hides the card.

- Keep saved remote settings when the dashboard cannot be read. Respect owners and duplicate hashes for older Bubble pop-ups added to rooms.
- Stop stalled Apple TV gestures from blocking later commands. Retry failed Up next lookups on the same song and report when Music Assistant takes over an Apple Music station after Sonos rejects it.

- Open custom pop-ups added inside another pop-up directly by their hash, using the settings saved in YADASH. Keep custom cards with a full-width grid setting and give the compact alerts tile more room.
- Keep the latest room card order, count each light once across nested groups, and clear stale room tile state when the integration reloads.
- Give cars with the same name separate pop-ups. Keep charging plans and charts honest when readings are missing, calculate session timing from meter readings, and split costs at local midnight.
- Keep Sonos transfers on the current group, choose playable Apple Music tracks and keep the latest artwork cache changes. Report Music Assistant fallback only after it accepts playback. Show a fresh camera snapshot even if saving its cache fails.
- Keep Apple TV, LG, blind, chip and pop-up controls responsive after a cancelled gesture or a failed command. Preserve LG channel zero and report unconfirmed intercom playback.

- Limit intercom uploads to their declared audio format and bound stored clips. Expire artwork access keys, bound LG pointer movements and escape text from device states before showing it.
- Keep disabled and late-loading helpers, and stop dashboard builds cleanly during unload. Preserve room motion choices and the option to use the light background in dark mode.
- Fix dashboard builds with export-only power, hidden SEM flow cards, custom text and cards moved next to themselves. Keep room visibility, area matching and group folding consistent.
- Respect manually added EVs and charger choices. Label incomplete monthly charging totals, use Energy dashboard power direction and account for appliances reporting power in kW.
- Preserve edits queued during a save, recover failed drag previews and keep conditional card previews and resize handles in sync.
- Stop microphone, blind and remote gestures when their controls close or become unavailable. Retry missing TV channel lists and keep queued temperature changes responsive.
- Keep Sonos queue transfers and artwork searches in order. Discard outdated station artwork and retry failed Up next lookups.

- Pop-ups added from the YADASH editor stay reachable when a group on the main screen is collapsed. Each pop-up hash opens one target. Built-in pop-ups keep their hashes.
- The pop-up preview stays inside the card editor and leaves room for the code editor.

- Charge now restores the previous mode after an unplugged restart, retries failed restores and ignores a pause button coming back online.
- Daily energy costs use interval tariffs to fill gaps in recorded costs. Incomplete prices and midnight updates no longer produce misleading totals.
- Dashboard moves can resume after a failed cleanup. Fold settings survive migration.
- Sonos favorites, queue updates, search and radio playback handle delayed responses and multiple players. Apple TV icons retry and LG scans respect cancellation.
- Weather, prices, climate, blinds, vacuum controls and media cards clear stale state when settings or connections change. Unconfirmed announcements keep their draft.
- Dashboard navigation cleans up gestures, pop-ups, styles and forecast subscriptions. Bubble Card layout updates and color undo are scoped to the current view.

- Camera controls follow configuration changes and report failed door commands. Closing the intercom cancels pending microphone access, and failed announcements preserve new drafts.
- Dashboard regeneration reports storage failures. EV charging costs account for tariff changes within a meter reading and stay unavailable when readings are missing.
- LG scans distinguish channels that share a name and restore the previous app on failure. Apple TV retries temporary icon lookup failures.
- TV remote buttons stop repeating when a card closes or rebuilds. Volume sliders resume live updates after a quick release, and cancelled blind gestures discard their preview.
- Late camera stream retries leave replacement images alone. Turning off the resume cover also cancels its pending reconnect.

- Sonos checks the target group before changing its queue. Hiding an opening preserves other door settings, and custom groups with numbered names stay separate.
- Light sliders and vacuum cards recover their current state. Template chips reconnect when their settings change, and cancelled two-finger gestures drop pending changes.
- Price bars follow quarter-hour tariffs, preserve the scale for negative prices, and discard history from a previously selected sensor. Place lookup remembers a newer location while a request is running.

- Camera snapshots follow the current camera and account. Weather forecasts and vacuum room lists recover when their source changes or a request fails.
- Sonos keeps the previous queue until new playback is confirmed and restores mute after an interrupted transfer. Media cards discard old seek positions when the track or player changes.
- Remote settings follow their own pop-up across dashboard rebuilds. Chat history preserves messages sent from multiple devices.
- The setup wizard selects the registered dashboard as default and reports missing card resources. Demo resets keep test fixtures and report failed startup or regeneration.
- Energy totals follow local midnight. EV cards distinguish missing tariffs from free charging and label shared charger costs. Net power graphs use overlapping readings.

- Room settings preserve changes from other editors and report conflicts on the same field. Dashboard edits are committed before Save reports success.
- A room reset keeps custom appliance cards and their settings unless you choose to remove custom cards.
- Charge now stops the charger if its previous mode disappears. EV cards pick up sensors that come online late.
- Net power graphs show gaps when import or export readings are missing. Master switch graphs refresh even when the displayed power stays the same.

- Appliance settings reject stale saves, missing running sensors and duplicates. The card editor blocks invalid Tiles, and canceling a custom card picker no longer adds a Back step.
- Similar group names fold independently. Search reveals matches in collapsed groups and restores them on clear. Keyboard users can open rooms, reset appliance visibility and clear search. Settings opens with a name and focus.
- Graphs discard late results from previous sensors. Master switches ignore unavailable devices and clear old power graphs.
- Media cards share favorite changes and use the seek player's playback state and current duration. EV cards respect duration and range units and distinguish missing readings from zero or unplugged.
- The demo serves the Apple TV remote's stock icons.

- After an upgrade, YADASH loads its bundled cards when old standalone entries point to missing files. A Repair lists those entries for manual cleanup.
- The offline device scan uses the supported Home Assistant device registry API.

- Card setup gives clearer HACS and Marketplace errors. If an install times out, YADASH checks whether the store finished installing the card before reporting a failure.
- The demo now tests Apple TV and LG source tiles, the Slaapkamer Achter pop-up, and desktop window dragging. Test reports count skips separately.

- Room sensor graphs and folded Home climate cards follow **Belongs to**. Changing a person's linked account or an administrator's role updates the dashboard. Saving energy settings keeps hidden Home sections hidden.
- Appliance changes and card settings save together. Editors can undo their own changes and cancel an edit session without administrator rights.
- Charge now handles power readings in kW and waits for valid readings before ending a charge. It keeps the previous mode if restoring it fails. EV cost tracking follows changes to the charger and price sensor.
- Town lookup checks the phone's own location data first and spaces out requests when several people move at once.
- Music Assistant queue moves and removals work again. The favorite star refreshes when reopening the player.
- Administrators can choose a custom card for each appliance in a room pop-up. The compact row remains the default.
- In a room pop-up, a new group now gets its own outline in edit mode, even when two empty groups are next to each other.
- The favorite star now recognizes Apple Music share links and double-encoded song IDs on Sonos. It refreshes when a skip completes and retries failed Music Assistant lookups.
- **Belongs to** now covers Home sections, room entity cards, added cards, people and their maps, cars and pop-ups. Home alerts and summaries follow visibility settings. Home Assistant permissions stay the same.
- Setup installs Bubble Card 3.4.3 when selected. Existing installations stay in place. YADASH logs a warning if the Marketplace reports a different version at startup.

- New switch in the settings of a card in a room pop-up: "Name without the device name". Home Assistant puts the device name before the name of an entity (Hall sensor Occupancy). With the switch on, YADASH shows only the name of that entity (Occupancy). The switch is per entity and it is off by default. It shows only for an entity that has a device name before its name.
- The Marketplace now installs YADASH from the file `yadash.zip` of a release. This gives a download count per version on GitHub. You see no difference at install or update. The Marketplace no longer offers the `main` branch as a version.
- In a room, the scene and script buttons are now one row that wraps where the screen ends. A wide screen shows them on one line, and a phone shows as many lines as it needs. Before, more than 4 buttons always made two lines.
- In a room, a scene or script button no longer shows the room name. "Slaapkamer Relax" shows as "Relax". The setting "Strip area names" switches this on and off, as for the other names.
- In a pop-up, a pull down on the vacuum map card did not close the pop-up, also when you pulled on its buttons below the map (since 0.4.9 beta15). Now only the map itself keeps the drag. A pull on the rest of the card closes the pop-up again.
- With the glass theme in dark mode, the icons and labels of the vacuum map card (button row, menus, zoom buttons, room icons) were almost black on the dark buttons. Now they have the normal text color.
- In a pop-up, a drag on a map (the vacuum map card, the HA map card and other Leaflet maps) also pulled the pop-up down and closed it, or swapped it to the next pop-up. Now the drag only moves the map. A swipe outside the map still closes the pop-up.
- New setting "Belongs to" in the edit dialog of a room and of a group of your own. If you set one or more persons, only those persons, the administrators and the users in the new General setting "Users who can see all rooms and groups" see the room or group on the main screen. A person who is not an administrator sees the own rooms first in the group. If the list is empty, everyone sees it. This hides tiles only. It does not block access.
- The SEM tab in the top bar shows only for administrators.
- In the room settings, the lists of the lower fields (Extra entities, Belongs to and others) stayed empty when you touched them first. This is fixed.
- With the glass theme, the top bar gets a dark tint and a light blur after you scroll down. At the top of the page, the bar stays see-through. On a computer, the docked sidebar takes the same tint.
- A room tile shows an orange dot with a battery icon when a device in the room has a low battery. Before, the room tile counted low batteries but did not show them. A red alert on the same tile shows instead of the orange dot.
- The alerts pop-up on the Home screen lists integrations that failed to start or keep retrying, in a new Integrations group. The alert tile shows their number as a fourth item. A tap on a row opens the page of the integration.
- The dashboard does less work at each update of the house. These cards now update only after a change of one of their own entities: the light sliders, the vacuum buttons, the graph legends, the top power list, the EV controls and the conditional chips. The doors tile reads the member list of the door groups, not each member. If the town lookup is off, a GPS update starts no work.
- An integration that keeps retrying stays in the alerts during each retry. Before, the count went from 1 to 0 and back to 1 at each retry.
- The alert badge of a room tile does less work. It reads only the alarm sensors and the media players of the room. It does not read the battery sensors any more, because the badge never showed them.
- The domain tabs in the top bar (Lights, Switches, Sensors and the others) show only for administrators. A new administrator sees them after the next rebuild of the dashboard.
- The room tiles made Home Assistant busy. The alert badge of each room read every entity in the room. A busy power, energy or CPU sensor then updated the room tile hundreds of times a minute. Now each room reads only its alarm sensors, battery sensors and media players.
- The offline-devices check of the alerts read every state of the house, and it ran again on each change. Now the new sensor YADASH offline devices does this check every 5 minutes, and the alerts read that sensor.
- The car tile on the Home screen has a ring around the icon. The ring fills to the battery level, in the color of the icon. With two or more cars, it shows the car with the lowest battery.
- New setting in the People pop-up: Look up the town online. Off by default. When it is on and a tracker of an away person gives no town, YADASH sends the position to OpenStreetMap and shows the town, not the distance. YADASH asks again only after a move of more than 500 m, and at most once per 5 minutes per person.
- In edit mode with a room pop-up open, a tap on a dialog button (for example Add) could hide the card whose x was under that button. Now the tap goes to the button.
- In a room pop-up with 5 or more scenes, the top row of scenes covered the talk field. Now the scene row keeps the height of its two rows.
- An away person tracked by iCloud3 showed only the distance. Now, when the Companion app gives no town, YADASH looks at the attributes of all trackers of the person: a town attribute (locality, city, town), else the town in an address attribute (for example geocoded_location of iCloud3, or address of Life360).
- In a room pop-up, a folded group of your own still showed its cards. Now the fold hides them.
- In a room pop-up, Add card put the new card into the last group of your own. Now the new card goes outside the groups. Drag it into a group.
- In a room pop-up, the x on a group of your own did not remove the group: it came back. Now the group and its cards are hidden, and Hidden items shows the group name.
- In a room pop-up, the heading of a group of your own was a small cell next to the cards of the part above it. Now it is a full-width heading.
- In edit mode, a second Add card or an Add group before Done could remove a card that you had just added.
- In a room pop-up in edit mode, a click on the x of a card could open the card settings and not hide the card. The edit layer of a card behind the pop-up took the click.
- In a room pop-up in edit mode, the x and a drag did nothing on the Appliances part. Now the x hides it and a drag moves it.
- In Safari and on the iPhone, the place of an away person showed an empty line. Safari did not draw the place text. The place now lies over the hidden "Away" text, and Safari shows it.
- A group of your own in a room pop-up now collapses, like the groups on the Home screen. Tap its heading to fold or open it.
- An away person whose address has line breaks showed an empty line. The line breaks are now commas.
- The place shows in place of "Away", because a place already means away. Without a location, the card still shows "Away".
- While the phone's activity is stationary, the away text shows the full address. While the person moves, it shows the town. This uses the activity sensor of the HA app.
- The away text shows the city also from an iPhone. Before, it showed the distance because the iPhone sensor writes Locality with a capital L. The geocoded sensor is also found when its entity id was renamed.
- A person who is away and not in a zone shows where they are after "Away" in the people pop-up and the person pop-up. With the Companion app geocoded location sensor, it shows the city. With iCloud, iCloud3 or another GPS tracker, it shows the distance from home.
- The Sonos and LG TV services are now YADASH services: yadash.sonos_takeover, yadash.sonos_top_up and yadash.webos_move, webos_click, webos_scroll, webos_clear_channels, webos_scan_channels and webos_sort_channels. Home Assistant no longer logs "Failed to load services.yaml" for sonos_cards and webos_pointer, and the services show a description in Developer tools. If an automation or script calls sonos_cards.* or webos_pointer.*, change it to the new name.
- The safety alerts, the low battery alert and the offline devices check now also count entities that are hidden in Home Assistant. Disabled entities stay out.
- The low battery alert shows one item per device. If a device has several battery entities, it shows the lowest level.
- If the intercom fails, the card now shows the reason, for example which player does not exist. The Home Assistant log also shows a warning.

## 0.4.8

- Player card: one time per browser, the first playing player card on screen is dimmed with the hint "Press any empty spot for remote or music library" ("Shown only once"). OK closes it for good.
- Music search and artist pages: album, EP and single tiles show the edition and the year after the album name ("Blue Lines – 2012 Mix/Master (1991)").
- Music search and artist pages: album, EP and single names use one line. A name that does not fit slides slowly to its end and back.
- Music search and artist pages: another edition of an album with the same name (2012 Mix/Master, The Remixes) is no longer merged into one tile, so a tap plays exactly the album you chose (it played the Apple Music 2012 mix of Blue Lines).
- Music search with a service chosen (Local, Spotify, ...): an album that is on several services opens and plays the version of that service. It opened the Apple Music version, and the filter then hid every song ("No results").
- Music, Recent: the newest play is at the top again. Each time the list loaded, an old album from the Music Assistant log got the time "16 minutes ago" and moved above newer plays.
- Music: the play history, list choice and search settings live on the server. A browser keeps only a read copy and sends only its own changes. An open tab with an old copy no longer brings back a cleared history.
- Tiles that are on glow softly in their on color: switches, fans, unlocked locks, open shutters and fans that run (at 50% open or 50% speed the glow has the strength from Settings, at 100% twice that), cleaning vacuums and every binary sensor. With the glass theme the tile lights up from inside and keeps its glass edge. Other themes get a glow around the tile.
- Settings > Colors: the on color of each type, with the default marked, and one Glow strength slider for all of them (25 is the default, 100 is four times as strong).
- Fan sliders: glass with a soft band in the fan color up to the speed, also on a half-width tile. The glow grows with the speed. The icon circle uses the fan color (Cyan, or your choice in Settings > Colors). They were a solid blue block with a grey icon circle.
- Light sliders: the fill is 80% opaque, so the glass shows through a little.
- Room pop-ups: fans have their own part with the heading "Fans", after the lights. Before, a fan showed under Lights.
- Player hint on a phone: a pull down on the dimmed player card shows the top bar again. Before, the hint caught every touch.
- Person pop-up on a phone in portrait: no close button. It stuck out over the rounded top corner. Swipe down, a tap outside or Back closes the pop-up. Landscape and the window on a tablet or computer keep it.

## 0.4.7

- EV charge cost: a charger with a Powercalc estimate next to its own meters now uses its own energy and power meters. Before, the cost counted the small Powercalc estimate and showed 0.
- Edit mode: in a room pop-up without a main light group, you can move one light (or fan) among the others. Before, a drag moved the whole Lights group.
- Edit mode: in a room pop-up you can move one appliance among the other appliances. Before, a drag on an appliance moved the whole Appliances group.
- The dashboard builds faster, so Done in edit mode and other changes save faster. Devices, cars and power sensors are looked up once per build instead of again for each item, and the comparison with the saved dashboard uses Home Assistant's faster JSON.
- Edit mode: when you press Done, the whole view dims with a spinner and a large "Saving…" until the new page is there. Before, only a small message showed at the bottom.
- Two-finger brightness works while a remote or a player pop-up is open: it sets the lights of the room of that TV or player, else the lights of the room this device is in. Before, it did nothing there.
- Curtain card: the hint "Press and hold to move" shows just above the finger, not under it.
- Car pop-up with SEM: a "Charge now" button in place of "Plugged in". It sets the charge mode to now and switches the charger on. The mode before comes back when charging is done (less than 100 W for 5 minutes), Pause charging is pressed, the car is unplugged, or you tap the button again. It keeps working after a restart of Home Assistant.
- Glass theme: the top bar is transparent also when your profile uses another theme than the dashboard. Before, the bar kept the color of the profile theme.
- Edit mode: the settings of a card that you added have the switch "Automatic height". On, the card is as tall as its content on every screen. Off, it has the fixed height that you drag.
- Lite mode: a pop-up opens and closes at once, without the slide and the fade.
- Glass theme: the top bar is fully transparent (it had a dark or light layer). The docked sidebar follows.
- The pop-ups no longer build their cards ahead (added in 0.4.6 rc8): with all pop-ups built, each open became slower, not faster.
- Up next: a song without a cover takes the cover of another song of the same album in the list. Before, each device looked those covers up one by one, and on a phone they stayed empty.
- BUG: after a restart of Home Assistant, Home tiles (people, lock, car, the card behind the price graph) could be empty holes. Bubble Card hides a tile until its style file loads, and a busy server sends it late. A dim empty card now holds the place of each tile until it shows.
- The pop-ups build their cards ahead while the device is idle, so the first open of a pop-up is as fast as a second one. Pop-ups with a camera stay out.
- Lite mode: pop-ups are fully opaque (they were 85 % opaque).
- BUG: with a dashboard open, Home Assistant responded slowly for some seconds after a restart. YADASH compiled the room templates on the main loop of Home Assistant. It now does this in the background.
- After a restart, YADASH now makes the dashboard one time. Before, it made the dashboard two times when it had alert sensors.
- BUG: YADASH could start to make the dashboard while Home Assistant stopped. It now does nothing then.
- A change in the device or entity lists that has no effect on the dashboard no longer makes the dashboard again.
- Lite mode: the blur is now off in all cards too (music library tiles, player card, remotes, curtain card, camera buttons, assistant, two-finger volume). Before, about 30 blur spots in the cards stayed on.
- Backgrounds: the lists are in alphabetical order.
- Backgrounds: new choice "YADASH", the background of the YADASH start screen. It is in the light-mode list and in the dark-mode list, each with its own colors.
- BUG: on a computer, the gear button sometimes stayed dim with the mouse on it. The mouse on the gear now always lights it.
- Lists: an open list marks the current choice, not the first one. This works for all lists on the dashboard.
- Car pop-up, Min. and Max. charge: a current value that is not one of the steps is in the list too.
- Car pop-up: Min. charge and Max. charge are list tiles, as Charge mode. The choices go in steps of 5 %: Min. from 0 to 50 %, Max. from 50 to 100 %. With a target in kWh, a step is 5 % of the battery size (SEM's battery capacity), from 0 to half the size for Min. and from half to the full size for Max.
- Lists (a select, a choice tile, a menu): while a list is open, the first tap outside it only closes the list. The button or card under your finger is not pressed any more. This works on the whole dashboard.
- BUG: car pop-up choice tiles (Charge mode, Target in): a tap on the tile did not open the list. A layer of our own over the tile took the tap. A new browser test taps the tile and a choice.
- BUG: car pop-up choice tiles (Charge mode, Target in) showed three lines, a big pull-down button and a grey icon again. The small arrow after the state broke their whole style. The arrow is now written as a plain character, and a test checks the card styles for this mistake.
- Player cards: with the glass theme every player without a cover or app look (TV, Apple TV, a Sonos on its TV input or line-in) has the same see-through background. No more blue, orange or dark grey backgrounds.
- Up next on a Sonos speaker: the "Keep the music going" button shows only when it can do something, that is, when the speaker plays Apple Music by itself.
- Music card: an artist that you open shows "Top songs" first, above the albums (Apple Music artists, 10 songs). A tap opens the list: play all, or start at any song; the songs after it follow.
- BUG: opening a pop-up lit the gear button for 2 seconds, so one tap on it opened the settings at once. The gear now stays dim when a pop-up opens, and the first tap only shows "Tap again to open settings". The settings always need two taps or clicks, also when the gear is lit.
- BUG: on a phone, the content of a pop-up could move sideways (for example after a camera started), and stayed so until a reload. A pop-up now scrolls only up and down.
- BUG: phones and tablets with "Hide the top bar": when the top bar showed, a pull to refresh worked only when it started on the bar. A touch elsewhere hid the bar first. Now a pull anywhere at the top refreshes, and a tap on the page (no pull) still hides the bar.
- Pop-ups: less empty space at the top. On a computer the top space is 12 px on all pop-ups. On phones and tablets the grab bar area is 24 px.
- BUG: a card of a set size that is lower than its space (for example a camera on a phone) left an empty strip below it. The space now shrinks to the card.
- BUG: in a room pop-up, a card from another project with a set size (for example a Scrypted camera at full width, 4 rows) could overlap the cards below it. A picture card now becomes narrower until it fits its space, with margin at the sides. A card with more content than fits scrolls inside its space.
- BUG: a room pop-up showed an empty space at the top when the room's alert list had nothing to show. The quiet alert list now takes no space.
- BUG: a camera that you resized in a room pop-up could overlap the cards below it. The camera now stays inside its own space, and the whole picture fits, with margins where the space has another shape.
- Phones and tablets with "Hide the top bar": a pull down at the top of the page first only shows the top bar. When the bar shows, the next pull refreshes the page as usual.
- The Apple TV chip on the media player shows the Apple logo again.
- In a desktop browser (mouse, no touch screen), the top bar always shows. "Hide the top bar" now works only on phones and tablets.
- BUG: an amount on the cost tiles (for example "€ 12.34") got cut off instead of a smaller font. The tile now measures the text as it is drawn.
- BUG: in the music card, a tap on a Sonos favourite of an Apple Music mix (for example "Chillmix" or "Energie-mix") showed "No song list found". Music Assistant names these mixes without "mix" ("Chill", "Energie"). The card now finds them and opens their songs.
- Car pop-up: the choice tiles (Charge mode, Target in) have no big pull-down button any more. A tap anywhere on the tile opens the list, and a small arrow after the choice shows it. The name has room on one line.
- Sensors and Binary sensors tabs: a device with several sensors in a group gets its own small sub-heading, and its tiles drop the repeated device name. Counters (daily, monthly, lifetime) move to a "... totals" group per type, folded at first. The "All" button of a tab sits on the search field's line (stacked on a phone).
- Domain tabs: the groups have the same heading as the floors on the home page (icon, name, a line and the fold arrow), and a tap on it folds the group. The "All ..." switch of a group is now a normal button at the start of that group, the same size as the others: a tap shows the list, a tap on its icon switches them all.
- Domain tabs: a reload in dark mode no longer shows the light background.
- Domain tabs: the search field spans the whole width above the columns, not only the first column.
- Apple TV remote: swipe and hold starts fast forward or rewind sooner. The finger now rests 300 ms instead of 500 ms (change it in the remote's own settings: "Swipe and hold" with the rewind and fast forward icons), and a small wobble of the finger no longer restarts the wait.
- The home page no longer shows a scrollbar when all cards fit. The room under the gear button is only added when the last card reaches it.
- Room pop-ups in edit mode: a card you drop now lands next to the card under your finger or mouse, also between your own cards and the room's cards. A generated camera moves on its own, not with its whole group.
- LG and Apple TV remotes in a pop-up: the frame of the first app or input at the top left is no longer cut off by the card's rounded corner.
- Player card: a picture that is not square (a TV still from the Apple TV) is no longer stretched; it keeps its own shape and covers the card.
- TV, LG and Apple TV remotes: their buttons look as before the glass button change of 0.4.6 (the glass theme no longer restyles them).
- Apple TV remote: holding the finger still starts the circle scroll (jog ring) only on or very near the ring round the logo, not anywhere on the touchpad.
- Room pop-ups: a camera card you add gets its own Cameras group, also when you switched that group off. It no longer lands inside the Devices group.
- Room pop-ups in edit mode: a card you added can now move anywhere among the room's cards and into another group, for example next to a lock. YADASH keeps that place.
- Curtain card: a press and hold on a dot now shows a ring that spreads past the finger and a short flash of the curtain area (the dot grew under the finger, so a finger hid it).
- Lite mode: the fill is a cool slate in dark mode and near-white in light mode (beta8 mixed the theme's gray card color with white, which looked brown over a warm background).
- Domain tabs (not Cameras): the groups stack in columns without gaps next to a long list, and a search field at the top filters the tiles by name, entity id or group.
- Switches tab: no switches of devices that an integration makes up (Stateful Scenes makes one per scene). A device without a model and without a hardware address does not count.
- Card editor of a room card: "Tap" and "Press and hold" choose what the card does (Automatic, Toggle, Show more info or Nothing).
- Domain tabs: a tap on an "All ..." row shows more info (one device) or a list of its devices. Only its switch turns them on or off.
- Press and hold: a card pulses once when the hold registers, and a curtain dot grows once when it can move. Before, only the phone buzzed.
- Lite mode: the fill is 85% opaque with a touch of white, so the cards look like glass and a warm background no longer makes them look brown.
- Room cards with a saved size of half sit next to each other again (they took a whole row each, in edit mode and on the dashboard).
- YADASH shows the name you gave an entity ("Slot"), not the device name plus that name ("Voordeur Slot Slot"). A rename shows at once, without a restart.
- Lite mode: cards, pop-ups, sliders and the idle player are 80% opaque, because without the blur the glass fill showed too much of the background. The light-mode change of beta6 is undone (it was meant for Lite mode).
- Speaker group menu: the speaker itself shows its own name in bold with "(me)", not "This speaker (leave the group)".
- Room pop-ups: every card sits in one grid, so a resized tile and a resized lock, cover or camera card line up the same way. A tile saved at half width is now half, not two thirds. On a phone a resized card takes half or all of the row.
- Up next on a Sonos speaker: songs from your Apple Music library show their cover again (their ids start with "librarytrack:a.", not "song:"). The now-playing cover of such a song uses the same id.
- Speaker group menu: Esc closes only the menu, not the pop-up under it. When the pop-up closes another way (Back), the menu closes too.
- Edit mode in rooms: a card snapped back when you dragged it to a size it had before a reset or an Undo (the editor read the old size, so the drag looked like no change). The editor now reads the size the card is drawn with. A half-width Bubble card (a light) also shows at its real width in edit mode, so it can be made wider again.
- Edit mode in rooms: a card you add shows at its real size (one tile) while it is added, and your own cards resize in steps of one room column and keep that size after Done. A lone lock or light lines up with the grid tiles.
- Player card: when a Sonos plays a station (for example an Apple Music station), Up next showed songs from an old queue, and a skip first showed one of those songs and then played another. Up next still opens on a station: it shows only "This station has no list of next songs", never the old Sonos queue. A skip no longer shows a wrong next song.
- Edit mode: a hold on your only own card in a room lifts that card, not the whole group around it.
- Edit mode: in a room with 2 (or 4) pop-up columns, every card resizes in halves (or quarters), also a card alone in its row (a door lock). Before, it snapped to thirds.
- Narrow tiles with a control in their line (a door lock, a shutter, any Home Assistant tile) show no control, like the vacuum and thermostat tiles. Before, the control was cut off.
- Select cards: a tap on the arrow of an open list closes it (it closed and opened again at once).
- Volume pop-up: a speaker in a group gets "This speaker" and "Whole group" at the top (the last choice is remembered on the device). Whole group moves all speakers by the same amount, so their balance stays: 12 and 10 become 22 and 20. A speaker that reaches 0 or 100 waits there and comes back to its own level while the pop-up is open. The bar at 0 makes all speakers silent.
- Player card: "When the other speakers leave the group" is now saved on the server for each speaker, in the card editor and in the player dialog of edit mode. It is saved at once, not with Save. "Move at once" now runs on the server, so it also works when no screen is open. A value in an old card is copied to the server one time.
- Glass theme: an open dropdown list (Charge mode, vacuum mode, any select) is glass like the pop-ups and menus: see-through with blur, not a flat solid or a thin see-through surface.
- Car pop-up: the Charge mode and Target in use names scroll once when cut, not endlessly.
- Player card is faster: it skips the updates of other entities, it looks up the Sonos behind a Music Assistant player once, the progress bar only runs while the card is on screen, and the cover crop does less work.
- Player card at a small width: the extra buttons hide below 340 px, and below 240 px (half width on a phone) the card shows no buttons and no progress bar.
- Player card with a keyboard or a screen reader: the progress bar is a slider (arrow keys move 10 s), the source badge and the artist line (Up next) are buttons, Shift+F10 is the hold action. Up next: arrow up and down move a song, and the focus starts in the list.
- Up next: the buttons at the top wrap on a phone. If a remove, a move or a play fails, a message shows, and a removed or moved song goes back to its place.
- Player card: a tap on the source badge shows "…" at once while the question is prepared (at most 5 s). A stop or the TV input during a fast skip shows at once. On a touch screen, the tap that opens a pop-up no longer presses a button in it. A cancelled slide on the progress bar no longer moves the song.
- Player card editor: a new switch turns the progress bar hint off. The xb_top option works without a reload.
- Group menu: the speaker itself can leave its group. Esc closes the group menu and the volume pop-up. The rows are switches for a keyboard and a screen reader, and the menu only redraws when the group changes. Volume pop-up: arrow keys set the volume.
- Lite mode for older tablets, per device (Settings > Style): no blur behind cards, pop-ups and menus, no shadows or animations, and a tap gives a short flash instead of the spreading light. Only the device where you switch it on changes.
- Settings cog on iPhone and iPad: the first tap lights it for 2 s with the hint again (it lit for a moment only, because iOS dropped the tap).
- Desktop: a pull with the mouse wheel or trackpad at the top shows the top bar again (it needed too long a pull, mouse wheel clicks never added up, and in Safari the elastic pull at the top blocked it). The end of a fast scroll up still does not show it.
- Landscape and desktop: the first rooms heading is level with the announce field again (it was 8 px low).
- The entrance is a normal room. Its special layout (camera on top, big square lock, door opener and light tiles) and the stored settings for it are removed; the lock and light show as in any room, and you arrange them in edit mode.
- Player card: a tap on "Move" or "Not now" in the "Play on Sonos again?" question no longer adds or removes the speaker under the button in the group menu.
- Volume pop-up: after a drag unmuted a muted speaker, the mute button shows that, and the next tap mutes it again (it did nothing).
- Group menu: adding a speaker from a speaker that is a group member goes through the group leader, so the music keeps playing.
- Player card: a HomePod or another speaker of Music Assistant no longer counts as a Sonos because its name is part of a Sonos name. "Play on Sonos" is offered only when every speaker in the group is a Sonos.
- Player card: if a move between Music Assistant and the Sonos fails, the card shows "Move failed", and the Sonos plays again when it played before. "No Apple Music version" shows only when that is the reason.
- Player card: after shuffle or a change in Up next, Next no longer shows a song from the old order first.
- Player card: "Move at once" (When the other speakers leave the group) now also works on a screen that is visible but not in focus, for example a wall tablet.
- Player card: "Play on Sonos again?" no longer shows when the other speakers only went to sleep or became unavailable.
- Player card: a move to Music Assistant waits until the new song is loaded before it goes to the same spot.
- A dim settings cog no longer opens edit mode at the first tap. The first tap lights it for 2 s and shows "Tap again to open settings". A tap while it is bright, or a click with the mouse near it, opens edit mode.

## 0.4.5

- The settings cog is dim again after Done in edit mode. On phones it stayed lit, because the tap on the cog counted as a mouse near it.
- Phone: a pop-up opens at once at its final height (it grew a moment later to make room under the settings cog), and that room is smaller (48 px, was 76 px).
- Person pop-up: a tap on the name bar at the top opens the more-info of the person.
- The settings cog no longer stays too high after the first pop-up that opens after a reload (it moved out of the way while the pop-up slid in).
- Graphs load faster: by default they use the 5-minute statistics of Home Assistant instead of every state change. A sensor without statistics still uses its history.
- iPhone with a notch or dynamic island: 8 px space between it and the first row when the top bar is hidden (it was 0).
- Shutter buttons: up or down turns blue at once on a tap, stays blue while the shutter runs and 2 s after; stop clears it at once. No mark at rest.
- Volume pop-up: the mute button works on phones (a tap did nothing there). Two-finger light slider: the same glass look as the volume pop-up. On the main screen, with device location on, the two-finger light gesture uses the room of this device when no light card is on screen.
- Desktop: the top bar shows only after a clear scroll up when the page is already at the top, not at the end of a fast scroll up.
- Player card: "Play on Sonos again?" no longer shows after a reload or restart. It asks only when the card has watched the group for 15 s and the change is still there 3 s later.
- Glass theme, dark: tiles are 50 % see-through (was 40 %). Home top tiles show their color on the icon only, not on the tile.
- Edit mode, car pop-up: each group (Car, Charging) has a blue frame with its name and its own cog for the group settings (Connected at home is there). A tap on a card opens only that card.
- SEM cards: the links at the top right (Plan, Insights, Devices) go to the SEM tab, to that card. Before, they went to a page that YADASH does not have.
- Car pop-up charging plan: prices from SEM's tariff when SEM leaves them out of a big plan (it said "No prices yet"); an added entity that already has a card in its group gets no second card.
- Climate tiles: the tint now also shows when the glass theme is set only on the dashboard (not on the user profile), and the heat / cool badge follows the device again (the action sensor stopped updating: it wrote its state from a worker thread).
- Power pop-up: costs on top on the phone, cost amounts fit again when they change, the SEM flow card is the only SEM card, your own cards fill the shorter column. Switches tab: only switches of devices. Top bar hides 2 s after a tab tap and 4 s after the last tap in it; the pulled-down bar no longer covers the first row. No tap glow while scrolling. Off icons easier to see.
- Glass look for the big volume and light sliders in pop-ups and for the mute button. Tap glow starts from the middle of a button. Badges sit on the corner of small filled tiles.
- Car pop-up charge controls on one line: Charge mode and Target in use Bubble Card's select, Min. charge and Max. charge a small - value + pill that moves in steps of 5. "Plugged in" and "Connected to home" are one-line tiles.
- A click on a button or tile shows a soft light that spreads from the tap point and fades.
- Car pop-up groups in edit mode: tap the charging controls or the car tiles to add entities to that group (each gets its default card). The charging group also has a "Connected at home" switch, shown next to "Plugged in" (the plug sensor, which is on at any charger). With more than one car, edit mode works on the car that is shown: its cards can be moved, resized and tapped as in a pop-up of one car.
- Add card has "Entity (default card)": pick an entity and it gets the card a room gives it (for example a switch with its power use), also in pop-ups.
- A tap outside an edit dialog no longer closes it. Close with ×, Cancel or Esc.
- Filled top tiles use a softer pastel tint. The settings cog shows a glass light under the mouse.
- Climate tiles without their own heat or cool state (for example air conditioners in Heat/Cool) get the tile color from the YADASH action sensor, the same as the badge.
- SEM link in the Power pop-up: no box on hover, only brighter text.
- Power pop-up: a "Use SEM" setting. Off shows the Home Assistant energy flow even when SEM is installed. The SEM link sits in the top corner of the SEM diagram.
- Cost tiles make the amount smaller (down to 60 %) when it does not fit.
- Air conditioners and thermostats that load after YADASH at start (cloud devices) get their heat or cool sensor too. Before, their tiles stayed grey until the next restart.
- Power pop-up on a wide screen: the top power users sit in the left column, under the graphs.
- When SEM (Solar Energy Management) is installed, the Power pop-up shows the SEM flow diagram in place of the Home Assistant energy flow, with a SEM button. The button opens a new SEM tab next to Home, with the SEM Now, Plan, Insights and Devices cards in as many columns as the screen fits.
- The SEM car pop-up shows Charge by and Pause charging at the top, and a Connected toggle next to Car connected when SEM reads the car plug from a helper.
- The Home top tiles (people, doors and windows, locks, alarm, car) are filled with a glass tint of their icon color, in place of the round background.
- The car pop-up with SEM shows if the car is connected, in place of the charging status. The charge mode below already shows that.
- Tiles with a control in their line (vacuum, climate, air conditioners, locks) now get the width you set, on Home and in pop-ups. Home Assistant kept them full width. A narrow tile shows no control.

## 0.4.4

- BUG: every Bubble Card button (motion, lights, fans, switches, sensors, the vacuum and the climate cards) shows the name and the state on one line each, so the text is no longer cramped. A name that does not fit scrolls to its end and back once when the tile comes into view.
- BUG: the lock tile has its lock and unlock buttons on the same row as the name, so it is one row high, like the shutter and vacuum tiles.
- FEATURE: a Bubble button name that is too long first gets a smaller font, down to 85 %. Only a name that still does not fit scrolls.
- BUG: the "now" mark on the price graph is a thin, lighter line with no knob.
- BUG: button rows such as the lock buttons no longer show a sliver of color between the round buttons.
- FEATURE: eleven new backgrounds next to the gradients: soft color clouds with a fine grain (Graphite, Indigo, Violet, Ocean, Ember, Sage, Dusk, HA blue and Mesh clouds), and Mist dots and Mist waves.
- FEATURE: a glow from the middle of the screen in eight colors (Graphite, Indigo, Violet, Ocean, Ember, Sage, Dusk and HA blue glow). Each color now has three kinds: gradient, clouds and glow, next to each other in the list.
- BUG: room tiles get the same light hover tint as the other tiles.
- BUG: a room name no longer runs under the appliance and door icons on the room tile. The icons use the space the name leaves free, and at least half of the line. Icons that do not fit drop off from the right, the window icon first.
- FEATURE: an air conditioner or thermostat in auto mode that does not say if it heats or cools now gets a heat or cool badge. YADASH weighs the signs together: the room temperature against the target (1 degree margin), what it did before, and, when there is a weather entity, the outdoor temperature (5 degrees colder outside rules out cooling, 5 degrees warmer rules out heating). When the signs are not clear, the badge stays amber (auto). One sensor per such device: sensor.yadash_<name>_action.
- BUG: the badges on the small Home tiles (open lock, charging bolt, counts) are bigger and sit half over the corner of the icon, so they are easier to see.
- FEATURE: a background per mode. In edit mode, Settings > Style shows one Background field: the one for the mode your screen is in, with the backgrounds that suit that mode. The dashboard changes with the mode. (The integration settings show both fields.) Eight new sleek backgrounds for light mode (Aluminium, Light beam, Cool slate, Single glow, Fine grid, Diagonal split, Pearl sheen, Graphite light). New default: Light beam in light mode, Ocean glow in dark mode.
- BUG: the background stays still when the page scrolls, also in Safari and the Home Assistant app.

## 0.4.3

- BUG: the floor headers on the main screen (for example Ground floor) have no glass button look any more. Only the chips of the media player have it.
- BUG: the chips of the media player are easier to read on any album art. They are thick dark glass with a strong blur and white icons, in light and dark mode. This includes the volume chip, the round button at the top and the source label. A chip that is on (for example the active speaker) is blue glass with a white icon. The chips get lighter under the mouse.
- FEATURE: the album art on the media player is a little darker (80%), so the text and the chips stand out.
- FEATURE: a track button under the mouse looks like thick glass, with a bright top edge, a dark bottom edge and a small shadow, in light and dark mode. Before, it got a faint gray tint.
- BUG: an MHI air conditioner on the main screen has the same tile as the other air conditioners: − and +, the power icon, the mode badge and the tint in the color of what it does. Its pop-up keeps the MHI card.
- BUG: the vacuum tile on the main screen has the same buttons as in the room pop-ups: play or pause, dock, and the cleaning mode button (or locate).
- BUG: after you tap a card to open its more-info window and close it, the card no longer keeps a colored border. With the keyboard the focus border stays.
- BUG: the tint of tiles that are on no longer makes the page do extra work on every state change, so the page (for example the search in the music player) is faster.

## 0.4.2

- FEATURE: new button look in the glass theme. The buttons of a tile are in one flat glass track with round corners and bare icons. This applies to the temperature − and +, the mode bars, the presets, the lock, the shutter, the alarm, number inputs and select menus. The climate window has − and + in one track. The current state is a gray block. An action that runs (for example cooling, closing, cleaning or unlocked) is a block in its own color. A tile at half width or smaller shows no buttons.
- FEATURE: the shutter tile in the room pop-ups has no position bar. It shows the position in the text (for example "Open · 70%") and up, stop and down on the right. Tap the tile for more options.
- FEATURE: the vacuum tile in the room pop-ups has play or pause, dock, and a cleaning mode button. The mode button opens a list: Vacuum, Vacuum and mop, Mop only. It shows only when the vacuum has a mode setting that YADASH can read. Otherwise the third button finds the vacuum (locate).
- FEATURE: the air conditioner card (MHI) uses the same flat tracks. − target + is one track, and the six modes are one track with the label under each icon. The current mode is a block: gray for Off, or the mode color with a white icon. Fan speed and airflow use the flat tracks with a gray block.
- FEATURE: a tile that is on gets a soft tint in its state color over the whole card, with a colored rim and icon. A climate tile has the color of what it does now: orange when it heats, blue when it cools, amber when it is on but idle, cyan for fan only. Off tiles and tiles with a slider fill (lights) do not change. Light and dark mode.
- FEATURE: the buttons have a flatter glass look: a clear inside, a bright rim and a soft sheen at the edges, in light and dark mode. The chips (for example the source and volume buttons of the media player) have this look too.
- FEATURE: in light mode, the rim of a colored tile reflects its color softly, like the room tiles. On a light slider only the filled part has the colored rim, and the rest stays white. Dark mode keeps the white rim.
- FEATURE: the dropdowns of a tile (for example the climate mode) have the same glass look as the other buttons. The − and + in the climate window keep the Home Assistant look.
- BUG: on iPhone and iPad (Safari), the buttons in a room pop-up no longer get too small or overlap.
- BUG: the dock button of the vacuum is lit only while the vacuum goes back to its dock. When it is docked, the button is plain.
- BUG: the energy flow card draws its lines in the right place again when the water row is hidden.
- BUG: the gas price graph shows today's gas use again, in yellow next to the price ("price (2.3 m³)").
- BUG: money shows the currency sign (for example €) everywhere, in place of the code (EUR).
- BUG: the cost tiles show each line on one line. "Total today" is now "Total". A narrow tile uses a smaller font and whole numbers, and a wide tile shows one decimal. In edit mode the tiles are named Gas, Electricity and Total.

## 0.4.1

- BUG: in edit mode, in light mode, the dashed frame round a group (a floor on the main screen, a group in a room pop-up) is darker and thicker, so you can see it clearly. Dark mode is unchanged.
- BUG: an air conditioner tile now shows its mode badge (for example a snowflake for Cool) at every width, also on a half-width tile. Before, devices that do not report what they are doing right now had no badge.
- FEATURE: choose the tiles at the top of the main screen in Settings > Main screen sections > Top tiles. Tap the tiles in the order you want them, and tap a selected tile to hide it. The picker, the ✕ in edit mode and Hidden items use the same setting, so they always agree.
- CHORE: the top bar of small status buttons (chips) is gone, with its "Top bar" picker in Settings and the per-user "who is home" chips. The Home Assistant header at the top now shows only the menu button and the dashboard tabs. Saved choices from older versions are ignored. The tiles at the top of the main screen stay.
- FEATURE: an air conditioner tile on the main screen (for example Hvac) looks like the HeatPump tile. It has − and + for the temperature, and the mode as text under the name ("Cool · 22 °C") and as a small badge. Its icon is a power button: tap it to switch the device off, or on again in its last mode. The long row of mode buttons is gone: tap the tile for every mode. A half-width tile shows no controls, but the power icon still works.
- BUG: a main screen section or tile that you hid with its ✕ (for example Alerts, Energy or Weather) is now listed in Settings > Hidden items, with a Show button. Before, the only way back was the section's own switch in Settings > Main screen sections. Show turns only that section on again, and its other settings stay.
- BUG: in the glass theme, play, pause, previous and next on the player card are plain icons again, with no glass circle around them. The other card buttons keep the glass look.
- FEATURE: in edit mode, the media players on the main screen have a round ✕. Tap it to hide them on the main screen only. The players stay in the room pop-ups. To bring them back, open Settings > Hidden items and tap Show next to "Media players".
- FEATURE: the doors tile on Home shows three levels by itself. Red: a door or window on the ground floor is open. Orange: one on a higher floor is open, or a window is tilted. Green: everything is closed. Open inside doors never count. The ground floor is the floor with level 0 in Home Assistant (else the lowest floor). A sensor without a floor counts as ground floor.
- FEATURE: the doors pop-up groups the open doors and windows under Critical, Warning and Ignored. It lists only open ones. To also see the closed ones, turn on "Show closed doors and windows" in the doors tile settings.
- FEATURE: in edit mode, tap the doors tile to open its own settings, "Doors and windows". You can pick an Outside group (every other door or window is ignored: it shows in the pop-up but never raises an alert) and a Critical group (its members are red when open, on any floor). You can add or remove the members of a group right there, or make a new group. A group made in YAML shows read-only. Exceptions give one sensor its own level: Critical, Warning or Ignore.
- FEATURE: each door or window in the doors pop-up has a small hide icon. Tap it once (it turns orange and shows "Tap again to hide" for 2 seconds), then again to hide that sensor. The doors and windows show two per row when each one gets at least 200 px, else one per row (a new grid_options.min_width of the pop-up card). In edit mode the doors pop-up is one card, and a tap opens its settings. Hidden sensors are left out of the tile and the pop-up and show under Hidden in the doors tile settings. Doors of devices, for example a 3D printer with a camera, start hidden.
- FEATURE: the hide button in "Live top power users" and the Ignore button in the Alerts pop-up are now the same small round eye as Hide in the doors pop-up. Tap it once: it turns orange and shows "Tap again to hide" (or "Tap again to ignore") for 2 seconds. Tap it again in that time to hide or ignore the item.
- BUG: in edit mode, every hide ✕ is the same round chip (dark, white rim), on every tile size. Before, the small top tiles and most cards showed a plain white ✕. Every item outside a group has the chip on its top right corner. Items inside a group keep it inside their corner.
- BUG: in edit mode, the Energy tile and the other main screen cards that use Bubble Card have their resize handle again, and they can be moved like before.
- BUG: in edit mode, a card that you added to a main screen pop-up (for example Security, Doors and windows or Alerts) now has its ✕, and a tap on it removes the card (with Undo). Before, only the pop-up itself had one.
- BUG: in edit mode, an open pop-up (Alerts, doors, a room and the others) now shows above every column and takes its own taps. Before, the cards of the right column showed on top of it and caught the taps.
- FEATURE: the door and window settings and the alert settings are now two sections: "Doors and windows" (the doors tile) and "Alerts" (the alerts tile).
- CHORE: the settings "Sensor of the doors tile" and "Outside doors" are gone. An outside door you chose becomes a "Critical" exception. The alerts tile no longer uses a door sensor either.
- FEATURE: in the glass theme, every button on a card has the same glass look: a bit see-through, with a soft sheen, a thin bright top edge, a 1px rim and a blur of what is behind it. Dark mode uses #3d4350 with a #6b7280 rim and white text, light mode #e3e6ec with a #c9ced8 rim and dark text. This covers Bubble buttons, Home Assistant card controls (tile features, thermostat + and −, dropdowns, alarm keys), the chips, the TV remotes, the play buttons of the music player, Ignore in the alert list, the vacuum and air conditioner cards and the edit dialogs. Sliders, switches and colored buttons that are on keep their look.
- BUG: in the glass theme, the buttons of Home Assistant cards were almost invisible: the theme treated the whole dashboard as a glass bar and made every button flat.
- BUG: in edit mode, the card settings in a pop-up show the Edit card button only for cards from other makers. YADASH's own cards, for example the weather panel and the price bars, no longer show it.
- BUG: an air conditioner tile on Home that you made full width in edit mode shows its mode buttons again. Before, the buttons were left out because the tile inside kept its old half width.
- BUG: in the glass theme, the buttons of Home Assistant tile cards are easier to see too, in dark and light mode: for example the − 20.0 °C + box of a heat pump, the lock and cover buttons, mode bars and dropdowns. They get the same fill, rim and text as the Bubble buttons. Sliders do not change.
- BUG: in edit mode, the Saving message now closes as soon as the save is done. Before, a change that left the dashboard the same, for example a card set to the size that it already had, kept the message for about 13 seconds. Done after no real change, for example a card hidden and shown again, now also closes at once.
- BUG: the robot vacuum card shows the battery with its unit again, for example "Docked • 80%" in place of "Docked • 80".
- FEATURE: the small tiles at the top of Home show a small icon badge in place of a plain dot, only when there is something to say. People: how many people are home (none when nobody is home). Lock: an open lock while a lock is open. Alarm: a shield when armed, a red siren when triggered. Car: a bolt while charging, a plug when plugged in. Weather: a warning sign while a weather warning is active (Meteoalarm, KNMI, DWD, NWS and similar).
- BUG: in the glass theme, the buttons on a Bubble card are easier to see, in dark and light mode: for example the play and dock buttons of a vacuum, and the − 21 °C + box of a climate card. They have a lighter glass fill and a clear rim. The buttons of a light slider do not change.
- FEATURE: the "Top consumers" list in the Power pop-up is now called "Live top power users".
- FEATURE: the gas price graph shows tomorrow's gas price as one extra bar, with an outline and the label "tomorrow", when it is known. This works when EnergyZero is set up: tomorrow's market price plus today's taxes and costs.
- FEATURE: in the Power pop-up, the power graph is now at the top, between the electricity price graph and the gas price graph.
- BUG: the cost tiles in the Power pop-up fit again. The electricity tile shows only the kWh, without the word "Today". The gas tile leaves out the word "Gas" when the tile is narrow. Every amount has 2 decimals, with the decimal mark of the Home Assistant language. The total tile says "Total today" again, not the raw sensor value.
- FEATURE: the electricity price graph shows only the prices, without the kWh use.
- FEATURE: the energy flow in the Power pop-up no longer shows water. To show it again, turn on "Energy flow: show water" in the settings of the energy card in edit mode. Gas is not changed.

## 0.4.0

- BUG: a climate card, light or fan slider or vacuum that is narrow on the screen shows only its icon, name and state again, as before Bubble Card: no plus and minus, no buttons and no slider. A narrow slider works as an on / off button. The width is measured on the page, so it follows the phone, tablet or desktop layout, rotation and a resize in edit mode. Before, a half-width climate card squeezed its name to one letter.
- BUG: on Home, the name of a sensor (for example "contacts") no longer shows over the alert icons. A card that showed no name before Bubble Card shows no name now either. The sliders in a color pop-up show no name and no state line, as before. An entity chip keeps its own icon.
- BUG: the color dots in a color pop-up show the exact color that a tap sends, also in the light theme.
- FEATURE: in the light glass theme, the bright UI colors are pastel: colored room tiles, icons, chips, alerts, and the price and energy bars. The colors of a light stay exact: the light sliders, light icons and color dots show the color that is set on the light. The dark theme does not change.
- FEATURE: in a color pop-up, the white tones (Warm, Neutral, Cool) are on the first row and the color dots on the next row. More than 7 dots take two even rows.
- FEATURE: hold a color dot in a color pop-up to save the light's current color into that dot. Tap the + dot to add the current color as a new dot, up to 12. A message confirms it, with Undo. The dots are the same for every light. Only an administrator can change them. If the light is off or white, nothing changes. You remove a dot in the YADASH settings, with the color presets.
- FEATURE: every light that has colors gets its own YADASH color pop-up, with brightness, white and color sliders and the color chips. The palette button on its slider opens it, in the room pop-up and in the lights of a group. Before, only the main light of a room had one, and the other palette buttons opened the Home Assistant dialog. The pop-up shows the light's name at the top. The color pop-up of the room's main light also shows that light's name now.
- FEATURE: the robot vacuum card shows its buttons in one row of round buttons, like the power button of a light. It shows only the buttons that fit: start or pause, and dock while the vacuum is away. A fan button opens the fan speeds.
- FEATURE: the Cameras tab at the top of the dashboard now shows a picture of each camera, grouped by room, in place of buttons. The picture refreshes every 10 seconds. Tap a picture to open the live view. A phone shows one camera per row, and a wide screen shows up to three.
- BUG: the name, state and icon of a light slider no longer fade for a moment after you slide it. When you slide a light that is off, the slider is now drawn in a warm light color in place of a pale gray one, so the text stays easy to read.
- FEATURE: in YADASH edit mode, the settings of a music player now also show the album art cache: its size limit, how big it is now and Clear cache.
- BUG: on a light slider that is on, the bulb icon is easy to see again. The circle behind the icon and behind the power and color buttons is now a darker shade of the light color, with a small shadow.
- BUG: in the settings of the music card, the album art cache size is now saved only when you leave the field or press Enter. Before, a pause while typing could save a too small size and delete the covers. A line now says that the size is saved for all music cards.
- FEATURE: a tap on a light slider now sets the brightness at the place that you tap. This works for single lights and light groups, on Home and in the pop-ups. A tap on the icon on the left opens the lights of a group, or the more-info of a single light. The power and color buttons work as before.
- FEATURE: when you hold a room to switch its lights, the big On or Off sign now fades in and out quickly, in place of appearing and disappearing at once.
- FEATURE: the settings of the music card show how big the album art cache is, for example 12.4 MB, 530 covers. An administrator can clear the cache there.
- BUG: the album art cache now also serves the big cover of the music card and the Music Assistant covers. It refuses odd cover addresses, and the size field in Settings accepts any whole number.
- FEATURE: Home Assistant now keeps album covers on its own disk, so every phone and browser loads them fast. You set the size in the settings of the music card (default 100 MB, 0 turns it off). The size counts for the whole server. When the cache is full, the covers used longest ago go first.
- BUG: on an iPhone, the Up next list of the music card shows the album covers again. The list now loads small covers instead of large ones.
- BUG: a room tile no longer shows a washing machine for a device that is not one, for example a plug that you renamed from "washing machine" to "EV charger". The tile can now show any mdi icon.
- FEATURE: every appliance has a type: washing machine, dryer, dishwasher, oven, microwave, EV charger, heat pump, boiler or other. YADASH finds the type by itself. To change it, open the room settings, then Appliances, then the cog of the appliance. The type sets the icon, the color and the power at which the appliance counts as running. "Other" shows the icon of the device itself.
- BUG: when you change the type of an appliance, the tile now gets the icon, the color and the running power of the new type. Before, the old values stayed. An icon that you set yourself stays. The message after Save in a settings dialog now says "Saved", not "Reset".
- FEATURE: in the player card, a tall cover now moves so that its title does not sit behind the chips at the bottom or behind the volume chip. A cover that shows almost whole stays as before.
- FEATURE: YADASH now uses Bubble Card (3.4.3 or later) for buttons, switches, lights, people, climate, the robot vacuum and scenes. If you do not have Bubble Card, a Repairs message offers a one-click install. The cards look and act as before: tap and hold do the same things, and the sizes you set stay.
- FEATURE: lights use a Bubble slider with a power button and a color button. Drag the slider to set the brightness. Tap the power button to switch the light on or off.
- FEATURE: the Energy pop-up shows the energy flow card of Home Assistant itself (today, in kWh, from the Energy dashboard). Power Flow Card Plus is no longer needed.
- FEATURE: the glass theme gives Bubble cards the glass background, round corners, the thin light edge and the shadow of the other cards, in light and dark mode. A row of small buttons (sub-buttons) gets no edge, as before.
- FEATURE: the room tiles on Home get the thin light edge of the glass theme, like the other cards.
- FEATURE: the top bar, the group headings and the small buttons on the music cards (volume, speaker group, input and player switch) use a new chips card that comes with YADASH (`custom:yadash-chips-card`). They look and work as before.
- FEATURE: with the glass theme, a pop-up window is glass too. You see the dashboard through it, blurred, and it has the thin light edge of the cards. Outside the window, the dashboard is less blurred than before.
- BUG: a hold on the Alerts button on Home no longer opens an empty dialog. If a button has no hold action, a hold now does nothing. Before, a hold did the same as a tap.
- BUG: an icon with a hex color (for example the washing machine while it runs) shows that color again. Before, the icon stayed gray.
- BUG: with a mouse, the first click on the power button of a light now works right after you drag its slider. Before, a fast click did nothing.
- CHORE: YADASH no longer needs Mushroom, Power Flow Card Plus or ApexCharts Card. If no card of your own uses them, you can remove them.
- CHORE: the setup and Repairs no longer offer Hue icons. Bubble Card is the only card that YADASH installs. If you have Hue icons, YADASH still uses the `hue:` icons. Without it, YADASH uses mdi icons.

## 0.3.19

- FEATURE: a new sensor, "YADASH EV charge cost today", shows what charging the car costs. For each quarter hour (or hour), it takes the energy of the car times the electricity price. Solar power is free: the car gets the same share of solar power as the whole house. The car card shows the cost of the current or last session, today and this month. The sensor needs a price sensor and an energy meter on the charger.
- BUG: on a phone, the Top consumers list no longer jumps back to the top while you scroll it. A new reading now changes the watts in the rows. It does not draw the list again. While you touch or scroll the list, the order waits until 1 second after you stop.
- FEATURE: the Solar and Grid graph in the Power pop-up shows one stacked bar per hour. When the house sends power back to the grid, the Grid part goes below zero. If the grid has separate import and export sensors, Grid is import minus export.
- BUG: in the music card, a tap on a Sonos playlist tile opens its songs again. Only the round play button starts it. A Sonos playlist without a song list shows a message.
- BUG: a room's total watts on its tile and its Total power graph count every power sensor of the room, also one that you hid in the room settings. Before, a hidden sensor (for example a washing machine at 410 W) was left out.
- FEATURE: the Top consumers list in the Power pop-up leaves out sensors that are no device by itself: Energy dashboard sources, groups and sums of other sensors, whole-home meters and inverters (for example P1, DSMR and SEM), and sensors with a name such as total, grid or house. The settings of the Top consumers card in edit mode show them under "Hidden devices", one chip each. Tap the x on a chip, then Save, to show that sensor in the list again.
- FEATURE: each row of the Top consumers list has an Ignore button (an eye with a line through it). It removes that sensor from this list at once. It stays everywhere else on the dashboard. The settings of the Top consumers card show it again.
- FEATURE: the power and gas price graphs show a scale for the use line on the right side, with round steps (for example 0, 0.5 and 1.0) and the unit (kWh or m³) at the top.
- BUG: on an iPhone or iPad, the player card no longer gets a white border after you close its question dialog, for example with Cancel.
- FEATURE: in a room pop-up, a power sensor whose watts a switch button already shows is hidden by default. To show it again, use Settings > Hidden items or show it in edit mode. The Total power graph still counts it.
- BUG: in edit mode, the drop place of a room tile follows the middle of the moving copy. Before, if you held the tile near its edge, the drop place showed in the next cell, not under the copy.
- BUG: in edit mode, if you move a room tile over the next room group and back into its own group, that next group goes back to its own place. Before, its heading could stay one row too high, on top of a room tile.
- BUG: in edit mode, a part of a room pop-up that you move keeps its own frame and heading at once. Before, until Done, the moved part and the part next to it showed in one frame.
- BUG: if you open the settings of a device again in edit mode, they show the value that waits for Done. A second Save now replaces the first one.
- BUG: in a room pop-up, the Devices part keeps its own heading after Climate, Sensors, Doors and windows, Switches or a group of your own. Before, a move of Climate onto Devices removed the Devices heading, and the Devices cards showed under Climate.
- BUG: in edit mode, Save in the settings of one device (for example "Power graph behind the button") now waits for Done. Done counts it, and Cancel undoes it.
- FEATURE: on a Sonos speaker, more music from Music Assistant now plays on the Sonos itself. An artist plays as its Apple Music songs. Spotify, Tidal and Deezer items play through their share links. An internet radio station plays its stream. If the Sonos refuses, Music Assistant plays it as before.
- BUG: in edit mode on Home, a card that you drop over the top tiles now waits for Done. Cancel puts it back. Before, YADASH saved the move at once.
- BUG: on a phone in edit mode, a room tile that you hold below the last room group now shows "Cannot drop here. Drop it in a room group."
- BUG: a direct link to a room with nothing to show now shows the same notice as a tap on its tile. Before, on a phone, the link opened an empty pop-up.
- FEATURE: the power price graph and the gas price graph in the Power pop-up now also show your use. A soft area over the bars shows the kWh per hour or the m³ per day, on its own scale. The tooltip shows the price and the use. YADASH reads the use from the meters of the Energy dashboard. Without a meter, the graph stays as before.
- FEATURE: the Power pop-up has a "Top consumers" list of the devices that use the most power now, high to low, with name, room and watts. It holds up to 50 devices and shows 5 at a time. The list scrolls inside the card. A tap opens the sensor. You can move it, or hide it with the x. Settings, Hidden items now also lists the hidden cards of the Home pop-ups.
- FEATURE: in a room pop-up, the temperature and humidity sensors and their graphs are now in a part of their own, "Climate", right above Sensors. You can move it, hide it with the x, and give it a new name, like the other parts.
- FEATURE: the Total power graph in a room pop-up is now off by default. To show it in a room, open Settings, Hidden items, and press Show. The list has it only for rooms with two or more power sensors. In edit mode, the x on the Total graph hides it again. Before, this x hid the card of the first power sensor.
- BUG: in edit mode on Home, you can resize a card right after you add it. Before, the resize handle came only after Done and a new edit session.
- BUG: on a phone, a YADASH dialog, for example Add card, stays above the on-screen keyboard. Before, if a search showed only a few cards, the keyboard covered the dialog.
- FEATURE: in a room pop-up, a switch with a power sensor shows a faint graph of its power use behind its button. The graph covers the same hours as the sensor graphs in the main settings. In edit mode, the settings of the switch have "Power graph behind the button" to turn it off.
- BUG: in edit mode, Done counts 1 change for one card that you drag out of a group of your own. Before, it counted 2.
- BUG: in edit mode, you can drop a room tile on the heading of Other or on free space in Other. The room then moves to Other. Before, YADASH refused the drop with "Room tiles only move between floors".
- BUG: in Settings, a field that you emptied still shows "Reset to automatic" after you save and open the dialog again.
- BUG: a camera card that you add on Home or in a room pop-up is now full width. Before, it was half width. If you change its size, YADASH keeps your size.
- BUG: in edit mode on Home, a card that you drop beside the room groups now waits for Done. A drop over the top tiles also waits for Done. Cancel puts the card back. Before, YADASH saved the move at once, and the card sometimes jumped to the top of the page.
- BUG: a long press on a player card on Home, in the carousel or in a room pop-up no longer opens the Home Assistant details window. A slow swipe with the mouse now only swipes.
- BUG: the shuffle and repeat buttons show only while music plays or is paused, and only on a player that supports them. Before, an Apple TV that played Netflix showed a shuffle button.
- FEATURE: rooms that YADASH hides by itself, because they have nothing to show, are now in Settings, Hidden items. Show brings back the room tile. The x on that tile in edit mode hides the room again.
- BUG: a room whose only device is a media player that you hid (in YADASH or in Home Assistant) is now in Hidden items too. YADASH already hid that room, because it has nothing to show.
- BUG: Settings, Hidden items now follows Home Assistant at once. Before, after you undid a hide in Home Assistant, the list could still show the old state. The list also reads the data again each time you open it.
- FEATURE: in edit mode on Home, you can drag a room tile into the Other group, and from Other back to a floor group. A room of a floor that you move to Other stays there until you move it back.
- BUG: a settings field that you empty is now stored as none, so that part turns off. Before, an emptied field went back to the found value without a sign. This applies to People, Weather, Alarm panel, Main thermostat, the Energy sensors, Doors and windows and Safety alerts in Alerts, and per room the main light group and the door, window, light and player lists of the tile. Where a field has "Reset to automatic", that button brings the found value back.
- BUG: a move inside a pop-up in edit mode (a section or a card) now waits for Done, as on Home. It shows at once, counts in "Done (n)", and Cancel with "Discard changes" puts it back. It is no longer saved at once with "Moved. Undo".
- FEATURE: in edit mode, the floating drag window shows as soon as a long press lifts an item, before your finger moves. If you let go without moving, the item goes back and nothing opens. A short tap still opens the item.
- FEATURE: a new setting, "Main screen items also in rooms" (Settings, General, off by default). On: an airco that is on the main screen also shows in the pop-up of its room.
- BUG: a room tile whose pop-up has nothing to show no longer opens an empty pop-up. A short notice says "Nothing to show in" and the room name. In edit mode the pop-up still opens, so you can change the room's settings. When you leave edit mode with Done or Cancel, that pop-up closes and the notice shows.
- BUG: in a room pop-up, the alert list leaves no empty space when there are no alerts.
- FEATURE: in a room pop-up, a power sensor shows a small graph of the last 12 hours instead of only the watts. The switch already shows the watts. Set the hours in Settings, General, "Power sensor graph (hours)". 0 shows the old tile. A Total graph comes first. It adds up all power sensors of the room, also the ones that you hid in Home Assistant. In edit mode, the Total graph has its own size and the name Total. A sensor that you hide in the room settings stays out.
- BUG: in edit mode, when you go from Home to another dashboard tab, edit mode ends. Changes that you did not save yet are saved as with Done, and you can undo them. Before, the edit bar and the help stayed on the other tab.
- BUG: in edit mode on a computer, a card that you drop at a place where the order does not change stays where it was. Before, it showed at the top of the room column, but the change was not counted or saved.
- BUG: in edit mode on a phone, the page no longer scrolls sideways. Before, the page was a few pixels wider than the screen.
- BUG: in edit mode on a phone, the stand-in for a card that you add on Home has the same width as the saved card.
- BUG: if a Sonos plays and its Music Assistant player says idle, the player card shows the Sonos. Before, the card said that nothing played. This works on the main screen and in the room pop-up. If Music Assistant lost track of its own stream on the Sonos, this also works. In the TV room, the TV or the Apple TV wins only while it plays something. If the TV is on and the music plays nothing, the carousel shows the TV or the Apple TV. The one that is higher in the carousel order wins. If this changes, the carousel now switches at once. It does not switch while you touch or swipe it, and a card that you picked by hand stays until the next change.
- BUG: in a room pop-up, the slider of a room with one light shows the light's name again. A name without the room name starts with a capital letter, for example "Lamp".
- BUG: on the other dashboard tabs (for example Lights) the edit gear no longer shows. Edit mode works only on the main Home tab.
- BUG: in edit mode, stand-in cards show plain names, for example "Cars" and "Power flow". Before, they showed technical names such as "Yadash ev cars".
- BUG: in edit mode, a card that you add after a group that you made on the main screen gets its own place. Before, its stand-in went into the group heading, the heading frame grew and the stand-in covered the cards under it.
- BUG: in edit mode, the Done button counts every card that you add. Before, two added cards showed "Done (1)".
- BUG: on a phone in edit mode, a card that you hold in the space under the last room group now also shows red and "Cannot drop here".
- BUG: a group that you made on the main screen now ends on its own row. The next card no longer sits beside the group's cards under its heading, and in edit mode the group's frame no longer covers that card.
- BUG: in edit mode, when you drag the heading of a group that you made on the main screen, its cards now move with it in the preview. Before, only the heading moved until Done.
- BUG: in edit mode, the label that follows your finger now shows the name of a group heading. Before, it said "Custom card".
- BUG: on a phone in edit mode, a card that you drag over the room groups now shows red and "Cannot drop here". Before, the hint said "Drop to place here", but the place was above the screen.
- BUG: in edit mode, a room tile that you drag outside the floors, for example onto a group that you made, now shows red with the line "Room tiles only move between floors". Before, nothing showed.
- BUG: in edit mode, a card that you drop among the room groups now moves on the page at once and waits for Done, like every other move. Before, it saved at once and the Done counter went back to zero.
- BUG: in Settings, Main screen sections, the gear of the "Doors and windows tile" row now opens only the settings of that tile. Before, it opened all of Alerts, and its switch turned off all alerts.
- BUG: the player card on the main screen no longer shows "Entity not found" for a media player that was removed from Home Assistant. YADASH skips that player. If no player is left, the card does not show.
- BUG: the remote of an Apple TV or LG TV no longer shows "Configuration error" when Home Assistant does not have the Apple TV or LG webOS integration. The LG remote then shows the normal TV remote, and the Apple TV remote shows one line that says what is missing.
- BUG: the message for a house without areas now says "Areas are required". Floors are optional.
- BUG: in a room pop-up, a lock now shows its full name and state, with lock and unlock buttons. Before, the lock tile was half wide and showed only one letter of each.
- BUG: in edit mode, a second card that you add now gets its own place on the page. Before, YADASH put it inside the first added card, so its frame hung over the next group until Done.
- BUG: one press on Esc now closes a pop-up. This is also true while you type in a text field of the pop-up, for example in the Assistant pop-up. Before, the first Esc only left the text field. A dialog over the pop-up still closes first. Esc also no longer makes Safari leave full screen.
- BUG: the time labels under the price graph no longer run into each other on a narrow screen. The graph now shows only as many labels as fit. The lowest price on the left now sits at the bottom of the bars, so it no longer touches the first time label.
- BUG: in edit mode, the cards in the player pop-ups and the TV and Apple TV remote pop-ups now get a frame, an x and a resize handle. You can hide, move and resize them, as in the other pop-ups. Before, these pop-ups showed their cards without a frame.
- BUG: edit mode now works only on the main Home tab of the dashboard. On the other tabs, for example Lights, the cards look as always. Before, these tabs showed stand-in cards with technical names, and the rows ran into each other.
- BUG: with the dark glass theme, tiles in a pop-up now have the same background as on the Home screen. Before, they were a little lighter. The light theme did not change.
- BUG: the Netflix logo and the app logo list now load. Before, every page asked for two files that did not exist, because only the standalone Sonos cards set them up.
- BUG: a move from the Sonos to Music Assistant now starts at the right spot in the song. YADASH waits until Music Assistant is at the spot. If Music Assistant is not there after 3 seconds, YADASH seeks one more time. The move also starts faster, and the sound comes back as soon as the song plays.
- BUG: a move from Music Assistant to the Sonos no longer pauses for a second after the jump to the right spot (YADASH seeks only once). The speaker is muted only until the jump, about half a second, instead of up to 10 seconds.
- BUG: while Music Assistant plays, you can tap the source chip again to move the music to the Sonos. If the name of a Music Assistant player did not start with "ma_", for example `media_player.sonos_woonkamer`, the chip did nothing. YADASH now finds the Sonos player by its name.
- BUG: a tap on the source chip moves the music from the Sonos to Music Assistant again. Since Home Assistant 2026.12, YADASH did not find the Music Assistant queue, and the card said "Not possible". YADASH now finds the queue by the ID of the player. In a Sonos group, it uses the queue of the group leader. Users who are not administrators can also move the music now. When a move fails, the browser console shows the reason.
- FEATURE: cover tiles now show their controls on the same line as the name (inline). This is true for the cover tiles in a room pop-up and for the Cover card in Add card. Before, the controls sat below the name.
- BUG: in edit mode, every card that you added now gets its frame, its x and its handle, whatever its type. Before, a card could stay without a frame when YADASH or Home Assistant changed its settings on the page. For example, a Cover tile on the main screen got a small style for its name, and edit mode then did not know the card. Now each card that you add gets its own id when you save it, and edit mode finds the card by that id. Cards that you added earlier get their id the next time you save. Until then, edit mode compares the card without the parts that others change, and then the card type and its entity. This also works for a card that is not installed, which Home Assistant shows as an error card. A tap on it opens the code editor, so you can fix or remove it. A HACS card that loads late becomes editable without a reload. A generated card of the same kind, for example the room's own fan card, no longer takes the frame of a fan card that you added. A pop-up card that you added also gets its frame. If a card with an id still gets no frame, the browser console shows a warning with its type.
- CHORE: the beta-flows test adds one card of each type in the Add card list on the main screen and in a room pop-up. It also adds a card that is not installed and a card that loads late. It makes sure that each card has a frame and an x in edit mode, and that the card that is not installed opens its code editor. Then it puts all settings back.
- BUG: if you scroll over an open overlay, the page behind it no longer moves. This is true for the volume overlay, the remotes, the player menus and the other full-screen overlays. It works with the mouse wheel, the trackpad and a finger. HA's top bar also stays hidden. A list in the overlay still scrolls.
- BUG: the source chip on a Sonos player card no longer shows an old radio station. Before, the Sonos played an Apple TV playlist, and the chip still showed the name of an earlier radio station. The room and station label now reads the same player as the card.
- BUG: when you collapse a group on the main screen (for example a floor), the cards below it now move up at once. Before, the room tiles disappeared but their empty space stayed.
- FEATURE: a group heading now shows the state of the group. A chevron at the end of the heading line points up for an open group and down for a collapsed group. A collapsed floor also shows the number of its rooms.
- FEATURE: a group that you made on the main screen in edit mode now collapses too. Tap its heading to hide or show its cards, the same as a floor. A heading with its own tap action keeps that action.
- CHORE: a debug timing log of the dashboard build. If you set the logger `custom_components.yadash` to `debug`, every build writes a line "YADASH timing build" with the time of each step, and a line "YADASH timing dashboard parts" with the time of each part of the dashboard. The log is off by default.
- FEATURE: you can now ignore an alert. Each item in the alerts has an Ignore button. Tap it, and it turns into Click again for 4 seconds. If you tap it again in that time, the item no longer shows in the alerts, in the alert counts or on a room tile. The settings of the alerts pop-up list the ignored items and devices, and you remove one there to see its alerts again. You can also add ignore patterns, for example `*swimmingpool*`. A pattern hides every item whose entity ID or name matches it, and upper and lower case are the same.
- FEATURE: in edit mode, you can now drag a card on the main screen into a group that you made. This works for cards that you added and for cards that belong to no room. Drop it on a card of the group to place it beside that card. Drop it on the heading or on a free spot to put it at the end. While you drag, a frame shows the group. A card in a group also moves inside its group, and a drop outside every group takes it out.
- FEATURE: every TV and Apple TV has its own remote now. Before, only the main TV and the main Apple TV had a remote, so a tap on a second TV (for example an LG TV in the bedroom) opened nothing. Now a tap on any TV or Apple TV opens the remote of that player, with the remote settings of that player.
- BUG: in edit mode, you can now tap, move and remove an LG or Apple TV remote card that you added. This works on the main screen, in a room and in a pop-up. Before, the card showed as the TV player without an x. The cause: the remote saves its own settings into the card.
- BUG: the power view in the Energy pop-up now shows your home battery when the Energy dashboard has only its kWh meters. YADASH then uses the power sensor of the same device. It also shows the charge level of the battery, and it reads a battery power sensor that is set the other way round. In the Energy settings you can also pick the battery power and charge sensors yourself.
- BUG: in the power view, the battery arrows now point the right way. Before, a battery that gave power to the house showed as charging, and the other way round.
- BUG: in the settings of a room, the space between the fields is now the same everywhere. Before, there was almost no space under "Devices shown", above "Door sensors" and above "Add an appliance".
- BUG: the Camera snapshot card is now a normal picture size. A new card is full width with a 16:9 picture, and it gets taller when you make it taller in edit mode. A tap or hold now opens the live view of the camera when Tap action or Hold action is Default. Before, the card was a thin strip that you could not make bigger, and a tap did nothing.
- BUG: in edit mode, you can now drag a card on the main screen that belongs to a room, for example a climate card, into a group that you made. Before, only cards that you added and cards with no room could go into a group, and a climate card was never accepted, so a new group often took no card at all. Room tiles still stay in their own group.
- BUG: in edit mode, a card that you add now shows at once, on the main screen and in a room pop-up. Before, it showed only after you pressed Done.
- BUG: in edit mode, a group that you made on the main screen now has one dashed frame around its heading and its cards, like the other groups. Before, only its heading had a frame, so the cards did not look like they were in the group.
- FEATURE: Add card now also offers the cards of your Home Assistant version that YADASH does not know yet, so new Home Assistant cards show without a YADASH update. YADASH reads them from Home Assistant when the list opens, and names them after their type. If that does not work, the list shows the known cards as before. You can also type any card type in the search field and tap "Use card type" to open its editor.
- FEATURE: the Dual blind card now has a settings form in the card editor: name, the top and bottom rail covers, compact mode, what a tap opens in compact mode, and the color. Before, you could set it up only in the code editor.
- BUG: Add card now offers a Cover card. Home Assistant has no cover card of its own, so this is a Tile with the open, close and position controls. Add card also offers the Home Assistant cards that were missing: Clock, Date, Shopping list, Toggle group, Distribution, Alert, Shortcut, Repairs, Updates, Discovered devices, Home summary, the Sankey flow cards for energy, power and water, Energy compare, Energy grid balance and Power sources graph. It also offers the YADASH cards that were not in the list: Energy price bars, Vacuum rooms, Weather panel, Weather icon, Weather chart, Announce field and Sonos favorites. A card that needs an entity starts with a fitting one from your home.
- BUG: in edit mode, the outlines and group frames now follow a card that changes size after it shows, for example a calendar that loads its events. Before, a tall card could stick out below the frame of its group.
- BUG: in edit mode, a card that you drag into, inside or out of a group that you made now slides to its new place at once. Before, it stayed in its old place for one to two seconds while the dashboard was built again. The move is now saved when you press Done, like the other moves. While you drag a card of a group, the card itself becomes an empty dashed box that moves to where it will land, and the cards around it move aside, inside a group and outside it. A small copy of the card follows the pointer. It lands where you drop it. Before, it went back to a fixed place.
- BUG: a card that you add in edit mode no longer shows twice, and its "Adding…" stand-in now shows where the card goes, also in a group that you made. Before, the stand-in showed under the group and could stay there next to the real card.
- BUG: the settings button (the gear) now hides only while a TV or Apple TV remote pop-up covers it, which is mostly on a phone. On a wide screen the remote does not cover the gear, so the gear stays. The gear shows again as soon as you close the pop-up. Before, it showed on top of the remote, and after you closed the pop-up it could stay hidden.
- BUG: the LG remote no longer fills the browser console with "WebSocket connection ... /pointer failed" errors. The fast pointer connection (the side channel) now opens only while an LG remote is on the screen, and it closes when you close the remote. A connection that is still starting is no longer cut off. When the connection drops while you use the remote, the remote tries again after 1.5 seconds.
- BUG: the LG remote no longer tries to connect to port 8124 when the side channel is switched off. Before, every LG remote card that was on the screen (also one that you added to Home) tried again every 1.5 seconds, and each try showed a "Could not connect to the server" error in the browser console. The remote now asks Home Assistant which port the side channel uses, and it does not connect when the side channel does not run. A port that you set in the card settings still wins.
- BUG: on the LG and Apple TV remotes, you can now switch the pages of app tiles with the mouse. Drag the tiles left or right, as you swipe them with a finger. A drag does not start an app. Before, only a finger swipe worked.
- BUG: in edit mode, saving a card is faster. A changed card now waits for Done, as a new card does. This is also true for a card that takes the place of a YADASH card in a pop-up. So Save closes at once. When you press Done, the changed card shows. Some saves must go out before Done. Such a save no longer waits for the whole page to reload first. After a save, the page also reloads up to 0.5 s sooner.

## 0.3.18

- BUG: a YADASH remote card (TV, Apple TV or LG) on the main screen no longer hides the edit button (the gear). Before, the gear was gone the whole time that such a card showed. Now only a remote in a pop-up hides the gear.

## 0.3.17

- BUG: the edit button (the gear) is always there now. Before, a card of your own with a button under the gear (for example a TV remote or a calendar) made the gear disappear, so you could not open edit mode. The gear now moves up, or to the left edge, to a free spot.

## 0.3.16

- FEATURE: the settings of a room show a new part, "Hidden in this room", under the devices. It lists what you hid in that room with an x, for example one sensor of a device. Each item has a Show button. A room with nothing hidden does not show this part.
- FEATURE: Settings in edit mode has a new part, "Hidden items". It lists everything that you hid with an x: groups, rooms, devices, cards such as a sensor in a room, parts of a room pop-up, and media players. Each item has a Show button.
- BUG: if you turn on "Show as graph" for a sensor that is hidden in its room (for example from the Sensors tab), YADASH now also shows that sensor again. Before, the graph left the sensor out, and the sensor seemed to be gone.
- BUG: in edit mode, hide the last shown room of a group with its x, and the group heading now goes away too. Before, an empty heading stayed until you pressed Done. The saved dashboard already left such a group out. If you show a room of the group again, the group comes back. YADASH keeps the group and its settings.
- BUG: the Groups button in edit mode now lists your hidden rooms, each with a Show button. Before, it only listed hidden groups. A room that you hid with the x on its tile was only in Settings > Room groups and rooms.
- CHORE: in the settings of a room, the tile settings are now in one part, "Tile settings". "Badge" has the motion sensors and the alert badge. "Status" has the temperature, the humidity, the doors, the windows, the lights and the players of the tile. The settings work and save as before.
- CHORE: the help text under "Devices shown" in the settings of a room now matches the list. It says that you add or remove devices there, and that a device you hid in Home Assistant is left out until you add it.
- FEATURE: a room pop-up now starts with the warnings of that room, also for devices that the room does not show. It is not there when the room has no warnings.
- CHORE: the alert sign on a room tile is always on. The "Alert badge" switch is removed.
- CHORE: "Alert when a player is unavailable" is replaced by the list "No alerts for". It starts with the media players of the room. Remove a player from the list, and it alerts again when it is unavailable.
- CHORE: "Main light" and "Volume control entity" now show the device that YADASH found, not an empty field.
- CHORE: the settings of a room have shorter names and fewer help texts.
- FEATURE: in edit mode, tap a heading in a room pop-up (for example "Lights") to give it a name of your own for that room. Leave the name empty to get the standard name back. "Headings" in the room settings is now one switch, "Show headings".
- CHORE: "Pop-up width" is gone from the room settings. The width now follows "Pop-up columns": 1 or 2 columns gives 1 column wide, 3 or automatic gives the general width, and 4 gives 2 columns wide. A width you set before stays. If the window is too narrow, the pop-up shows fewer columns.
- CHORE: the "Show the color button" switch is gone. Hold a light group to open its colors in every room. "Layout of this room" is now "Pop-up layout", and switches in the settings sit closer together.
- FEATURE: "Add card" now offers every Home Assistant card: conditional, stacks, grid, alarm panel, entity, entity filter, statistic, logbook, webpage, pictures, plant status and the energy cards.
- BUG: a conditional card, stack or grid that you add, in a room or on the main screen, can now be tapped, moved and removed in edit mode. In edit mode, a card of your own that shows nothing now gets a small box.
- BUG: the card list inside a conditional card or stack was empty, and some editor labels (for example Sunrise and Sunset) were missing. Both show now.
- CHORE: "Custom cards" is gone from the room settings. Add cards with "Add card" in the pop-up, and tap a card to change it. Media players show as chips, above the parts that open and close.

## 0.3.15

- BUG: the three rows in the color pop-up of a room no longer all show the room icon. They now show a brightness, a thermometer and a palette icon.
- BUG: all light sliders in room pop-ups are now YADASH light sliders. This includes rooms without a light group and the pop-up with the lights of a group, which shows the name of each light. Before, these places showed the older Mushroom light cards. The colour pop-up keeps its own controls.
- BUG: the light sliders in a room pop-up no longer show solid grey circles for a light that is off. The icon, the palette button and the power button now look like the icons on the room tiles. They use the icon color of your theme on a faint circle. The palette button is hidden while the light is off. Every light with color now has a palette button, also when the light was not available when YADASH made the dashboard. For a light that is not the main light of the room, it opens the Home Assistant details window with the color controls.
- BUG: a tap on the icon of a light group on its light slider shows the lights in the group again. Some rooms have no lights pop-up, for example when you chose the main light yourself. In such a room, the tap opens the Home Assistant details window. That window lists the lights in the group. The pop-up now shows every light of the group, also the lights that have their own slider in the room. A featured light that is a group also shows its lights now. Before, the tap switched it on or off.
- BUG: YADASH had no drawing for the Apple TV. So when nothing played, the Apple TV player card showed the Apple logo. The card now shows a drawing of the Apple TV box, like the speakers show theirs. A music player that is an Apple TV gets the same drawing. If you pick a picture in the player dialog ("Picture when nothing plays"), your picture still wins. If you pick "None", the card still shows no picture. While the Apple TV plays something, the card shows the app or the Apple logo as before. The round button that opens the Apple TV in a player carousel now shows a TV box icon, like the TV button next to it, and no longer the Apple logo.
- BUG: the volume slider of the generic TV remote now changes the volume while you drag, not only when you let go.
- BUG: in edit mode, a card you move gets its new place without flicker. Before, the pop-up was drawn two times and opened again with its animation each time. The frame of a group now also grows or shrinks while you drag a graph to another row.
- BUG: after you use the two-finger dial or light slider, nothing under your fingers reacts until 0.1 seconds after you lift the last finger. Before, the finger that left the screen last could tap or long-press the card below it.
- BUG: the two-finger volume dial and the volume chip on the player card now change the speaker that makes the sound. For a Sonos with a Music Assistant player (for example "MA - Woonkamer"), that is the Sonos, whatever plays. Before, they changed the Music Assistant player, which does nothing while the Sonos plays TV audio.
- FEATURE: every media player has a new setting, Volume control. It picks the player whose volume the volume chip and the two-finger dial change. Automatic is the default. With Automatic, a Music Assistant player uses its Sonos. A TV uses the receiver or soundbar in its room while that one is on and its source is the TV (TV, ARC or eARC). If YADASH finds no clear match, the player uses its own volume. Self always uses the player itself. You can also pick any media player. For a TV or an Apple TV, a picked player is the same setting that the remote already used.
- FEATURE: some players have no volume level, for example a receiver with only volume up and down. For such a player, the volume chip on the player card shows three buttons: minus, mute and plus. YADASH shows only the buttons that the player supports. The two-finger dial is off for such a player, and two fingers do what they normally do. TV and Apple TV cards now also have the volume chip. It follows their Volume control.
- FEATURE: YADASH has its own graph card for the sensor graphs in room pop-ups and the power graph in the Energy pop-up. It draws line and bar charts, shows the time and the values when you touch or point at the chart, and shows the current values under it. A tap on a name opens that sensor. The graphs load the history once for all graphs that show the same sensor. In a room pop-up the graphs sit in the grid with the sensor tiles, so you can make a graph smaller and put it next to another graph or a tile.
- CHORE: ApexCharts Card is no longer needed. Its maker stopped working on it. YADASH does not remove it from your system, and your own cards that use it keep working while it is installed.
- FEATURE: the chips in the top bar on Home now always fill the full width. YADASH puts them in as few rows as fit and makes the rows almost the same size, the bigger rows first. For example, 5 chips become a row of 3 and a row of 2, and 7 chips become a row of 4 and a row of 3. A count chip at 0 is hidden and does not count. Each user also sees at most one "Who is home" chip.
- FEATURE: a car's climate control (its air conditioning) is now in the car pop-up, with on and off and the target temperature, and no longer in the Home climate list. YADASH finds it on the car's own device or from a car integration such as Tesla, Audi or Volkswagen. A normal air conditioner stays on Home. In the settings of a car, "Climate control" adds a climate entity to the car pop-up by hand. That entity also stays in the Home climate list. "None" stops the automatic pick.
- FEATURE: with two or more electric cars, Home shows one car tile instead of one tile per car. Its pop-up has a row of car names at the top to switch between the cars. The tile turns green if any car charges. Else it shows the car with the lowest battery.
- FEATURE: a room without an icon in Home Assistant now gets an icon from its name, for example a bed for "Bedroom", "Slaapkamer" or "Schlafzimmer" and a sofa for "Living room". This works for room names in all 31 languages of YADASH. An icon that you set in Home Assistant or in YADASH always wins. A name without a known room word keeps the door icon.
- FEATURE: in a house without floors in Home Assistant, the room group on Home now says "Rooms" instead of "Other". It has a floor plan icon. With floors or own room groups, the group of left-over rooms still says "Other". Moving rooms, room order and saved settings work as before.
- FEATURE: the last setup screen says that some cards can need a full page reload. It has a link that opens the dashboard in a new tab, which loads all cards. It also tells you how to reload on a computer and in the Home Assistant app. When you run the wizard again, the Summary screen shows the reload steps.
- FEATURE: with the glass theme, the Home Assistant sidebar on a computer screen is now see-through glass. It has the same tint as the top bar, and the dashboard background continues under it. On other dashboards and settings pages the sidebar looks as before. The sidebar on a phone does not change.
- BUG: a long name on a half-width card, for example two air conditioners side by side on Home, is no longer cut off as quickly. The name gets a little smaller (to 80% at most) so that it fits on its one line. Only a name that is still too long ends with "...". A name that fits looks the same as before.
- BUG: on Home, an air conditioner tile at half width no longer shows its mode buttons. YADASH did not see that the tile was half width when it was inside a group. The buttons still show when you make the tile full width.
- BUG: with the glass theme, the arrow at the end of the tab bar no longer has a dark block behind it.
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
- BUG: the energy tile on the Home screen was half empty without a price sensor. It now shows bars of your power use in the last 24 hours and the kWh used today, where the prices and the cost are when you have a price sensor.
- BUG: today's energy cost and kWh no longer show huge or negative numbers when the energy statistics jump (for example after a statistics import). A step of more than 100 kWh in 5 minutes is ignored.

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

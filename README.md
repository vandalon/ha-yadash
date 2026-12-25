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
  <a href="https://www.youtube.com/watch?v=uCHaDaiNXGw"><img src="docs/screenshots/video-play.jpg" alt="Watch the YADASH video on YouTube" width="480"></a>
</p>

Click the picture to watch the YADASH video on YouTube.

## Install from the Marketplace

[![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=vandalon&repository=ha-yadash&category=integration)

Add YADASH as a custom repository. The built-in Marketplace needs Home Assistant 2026.11 or newer. Connect GitHub when the Marketplace asks.

1. Go to Settings > Marketplace.
2. In the upper-right corner, select **Add from link**.
3. Under **GitHub link**, enter `https://github.com/vandalon/ha-yadash` and select **Add**. If asked for the type, choose **Integration**, then select **Add** again.
4. Open **YADASH** in the Marketplace, select **Install**, check the version, and confirm with **Install**.
5. Restart Home Assistant.
6. If the setup screen is not open, go to **Settings > Devices & services > Add integration** and choose **YADASH**.

The Marketplace offers stable updates by default. For betas, follow the [Marketplace pre-release instructions](https://www.home-assistant.io/integrations/marketplace/#keeping-installations-up-to-date). Restart Home Assistant after updating YADASH.

After updating to 0.5.0, YADASH automatically moves saved Home pop-up definitions into **YADASH edit mode → Settings → Custom pop-ups**. Their existing buttons keep working. If you added a definition only in Home Assistant's dashboard editor, [copy it into Custom pop-ups before rebuilding](docs/REFERENCE.md#add-a-custom-pop-up).

Manual install: download `yadash.zip` from a [release](https://github.com/vandalon/ha-yadash/releases), unpack it into `custom_components/yadash` in your Home Assistant configuration so `manifest.json` is directly inside that folder, then follow steps 5 and 6.

## Before you start

- Home Assistant 2026.9.0 or newer. To install from the Marketplace you need 2026.11 or newer.
- Assign devices or individual entities to areas in Settings > Areas, labels & zones. Floors are optional.
- [Bubble Card 3.4.3](https://github.com/Clooos/Bubble-Card/releases/tag/v3.4.3) is the only required community card. Setup offers to install this version and leaves existing installations alone.
- The cards that YADASH ships (pop-up, media carousel, media player, weather, alerts and others) are inside this integration. You do not install them separately.

## Set up

When you add the integration, choose **Quick setup** (everything is found automatically) or the short **wizard** (name, weather entity, media players). Last, YADASH asks if it must be your default dashboard.

After that, you change everything on the dashboard itself, in edit mode. A small cog in the bottom right corner opens it. With the default settings, only administrators see the cog. In edit mode, a tap on a tile or card opens its settings, and press and hold lets you drag it to a new place. Added cards can also use their YAML editor.

YADASH manages its dashboard. It builds the dashboard again when you change a setting, an area or a device, so changes that you make with the Home Assistant dashboard editor do not stay. Use edit mode.

## What you get

- **Rooms.** A tile and a pop-up for each area, with lights, fans, shutters, climate, sensors, cameras, scenes and media players. Use [Belongs to](docs/REFERENCE.md#belongs-to) to choose who sees rooms, cards, people and cars. This changes dashboard visibility only.
- **Home column.** People, weather, cameras, locks, alarm, robot vacuum, electric cars, doors and windows, climate, energy and a voice assistant. You choose and order the parts.
- **Alerts.** Home shows safety sensors, low batteries, offline devices and failed integrations. Room tiles flag local alerts.
- **Media.** A carousel with a card per player, volume control, Sonos groups, and remotes for Apple TV and LG TV.
- **Energy.** Price, power and gas graphs, an energy flow card, cost tiles and the top power users.
- **Electric cars.** One tile and a pop-up with a car picker for multiple cars. Charging controls come from EV Smart Charging or Solar Energy Management.
- **Appliances.** Washing machines, dryers, dishwashers and others, found by name in 31 languages, with their state on the room tile.
- **Look.** A glass theme in light and dark mode, color settings, and a Lite mode for older tablets.
- **Domain tabs** (optional, for administrators). One tab per kind of device: lights, switches, sensors, cameras and others.
- **Languages.** YADASH has language files for 31 languages.

The details of each part are in the [reference](docs/REFERENCE.md).

## Privacy

YADASH runs inside your Home Assistant. Some cards fetch pictures or data from outside hosts (for example artwork and radio logos). The optional chat assistant uses the service you configure. The setting **Look up the town online** in the People pop-up is off by default. When you switch it on, YADASH sends the position of a person who is away to OpenStreetMap to get the name of the town.

## Known limits

- This is a young project. Expect rough edges and report them in the issue tracker.
- Dashboard resources in YAML mode and a missing `config/www` folder need extra steps. See [While Home Assistant starts](docs/REFERENCE.md#while-home-assistant-starts).

## Development

See [Contributing](CONTRIBUTING.md) for the test dependencies and commands, and the [browser test guide](docs/e2e/README.md) for the demo. To translate YADASH, see [Add a language](docs/REFERENCE.md#add-a-language).

License: MIT, see [LICENSE](LICENSE). Bundled third-party material is listed in [NOTICE.md](NOTICE.md).

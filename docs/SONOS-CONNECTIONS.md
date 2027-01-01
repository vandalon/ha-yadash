# Connect Music Assistant and Sonos to YADASH

Quick setup and the setup wizard show the Music Assistant players Home Assistant knows about. In **Sonos speakers for queue transfers**, choose which speakers YADASH may connect. YADASH verifies the speakers at the addresses Home Assistant already knows. You can leave the list empty and add speakers later.

Open **Settings → Devices & services → YADASH** as a Home Assistant administrator. Add a **Music Assistant connection** to use Music Assistant features. Add a **Sonos speaker connection** for each native speaker that will lead a queue transfer.

## Music Assistant

1. Set up Music Assistant in Home Assistant and enable at least one player. If there are several Music Assistant integrations, select the one whose account and players you want to use in YADASH.
2. In Music Assistant, create a dedicated access token for the account YADASH should use. Give that account access to the intended players and providers. The account also needs the permissions for the actions you use, such as queue control or editing favorites.
3. Check the suggested Music Assistant server URL or enter it if the field is empty. YADASH can suggest the URL from a registered Music Assistant player's **Visit** link. Enter your username, dedicated access token and stream port. The default stream port is 8097. Enter a music provider instance ID if you want to check access to that specific provider before saving.
4. Save. YADASH checks the server ID against Home Assistant’s Music Assistant integration, signs in as the expected user, and verifies access to a registered player and music provider. Use the same form to replace the account or token. A failed check keeps the last saved setup.

Home Assistant stores the token in its private configuration. The cards receive search, queue and playback results through Home Assistant. Keep the token out of addresses, screenshots and shared backups. Use HTTPS if the connection crosses an untrusted network.

## Native Sonos

1. Set up the Sonos integration in Home Assistant.
2. Select the native Sonos media player that will lead the group. YADASH can use the address from the device’s **Visit** link in Home Assistant. If Home Assistant has no address for this speaker, enter its private IPv4 address from **Settings → Manage → About Your System** in the Sonos app. Use a reserved address so the binding stays valid. Home Assistant must reach the speaker on TCP port 1400.
3. Save. YADASH checks the speaker’s reported Sonos UID against the selected Home Assistant player and reads its queue. Use **Reconfigure** if the address changes. You can rename the media player without updating its binding.

YADASH verifies the native coordinator and its current group before a queue transfer. The Sonos LAN protocol relies on the trusted speaker network. A queue whose active track or remaining items cannot be verified stays where it is. The transfer uses provider track IDs and queue position, so tracks with the same title remain distinct.

When moving playback back, YADASH checks Music Assistant’s new queue, current track, playback state and seek position before reporting success. If a failure happens after Music Assistant may have accepted the replacement, check both players before retrying. Music Assistant does not offer a transaction that restores the prior queue IDs and playback state.

## Upgrading an existing setup

The dashboard, saved card settings, favorites and automatic handoff preferences are kept. When an older YADASH setup first loads, YADASH can fill in missing connections for Sonos speakers already registered in Home Assistant. It waits for their addresses to become available. Your saved connections and speaker choices take precedence, including speakers you remove. For a speaker added after the update, run the wizard again or add it in YADASH settings. Use **Repairs** if a speaker could not be verified.

Set up the Music Assistant connection separately with a dedicated token. If you tried the unpublished `yadash_sonos.yaml` prototype, enter those details in the UI and remove that file from Home Assistant's configuration. Revoke any access token you no longer use.

If an older standalone Sonos Cards integration is active, disable it and restart Home Assistant to switch its cards to the bundled backend. Existing Apple TV and LG standalone setups can coexist with the updated YADASH installation.

Check **Settings → System → Repairs** for missing connections or verification errors. YADASH uses the authorized account and speaker for these requests. A missing, revoked or mismatched connection stops the corresponding action.

## Roll back to 0.5.2

Before upgrading, make a Home Assistant backup that includes configuration and the YADASH dashboard. To roll back, reinstall YADASH 0.5.2 and restart Home Assistant. If you disabled a standalone Sonos Cards integration for the beta, re-enable it before restarting so it can register again. The stable version ignores the beta's dedicated connection settings. Remove those connections in the beta first if you no longer want Home Assistant to store them, and revoke any token you no longer need. Restore the backup if you also want to undo settings or layout changes made during the beta.

## Why the cards need their own connections

Home Assistant 2026.9.0 provides the current and next Music Assistant queue entries. The 2026.12.0 public queue action can page the queue, but its response omits provider mappings and collection sources. The public search action also lacks a provider filter. YADASH uses the authorized Music Assistant server API for these fields and operations. [2026.9.0 Music Assistant actions](https://github.com/home-assistant/core/blob/2026.9.0/homeassistant/components/music_assistant/services.py) · [2026.12.0 Music Assistant actions](https://github.com/home-assistant/core/blob/2026.12.0/homeassistant/components/music_assistant/services.py) · [2026.12.0 response schema](https://github.com/home-assistant/core/blob/2026.12.0/homeassistant/components/music_assistant/schemas.py)

Home Assistant’s Sonos actions read the queue, play a queue position and remove an individual row. Exact insertion and guarded removal need the Sonos queue position and update ID, which those actions do not expose. YADASH sends the required commands to the authorized LAN address. It uses the wire codecs from the installed Sonos integration’s SoCo dependency. [2026.9.0 Sonos actions](https://github.com/home-assistant/core/blob/2026.9.0/homeassistant/components/sonos/services.yaml) · [2026.12.0 Sonos actions](https://github.com/home-assistant/core/blob/2026.12.0/homeassistant/components/sonos/services.yaml)

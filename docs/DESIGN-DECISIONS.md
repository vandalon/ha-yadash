# YADASH design decisions

Read this before changing UI or look. Add a new owner choice here in the same commit. Never undo a listed decision without asking the owner.
Format: WHAT. WHY / who. Date. Where. (All "owner" = the dashboard owner; dates 2026.)

## Edit mode
- Hide x (owner decision, 27 Nov): an item (room tile, card, section card) gets the plain bare x (no ring, no background, hover/focus shows a red disc) inside the top-right corner of its outline. Every group / floor frame (Home floors and groups, pop-up sections like Lights / Devices) and the talk bar get the round chip (white ring, fully visible) centred ON the outline's top-right corner; at the screen edge it shifts left, still on the outline, never clipped. The assist chip and the chips beside the talk bar keep their own round chips. No two x chips may ever overlap: an item's own x is nudged down below a group chip (position() / xChips()). A section that holds only the media carousel or a player is one unit: the card's outline, no frame around it. Regression: `x-*`, `stray-*`, `oneunit-*` in regress-editmode.mjs.
- Every outlined element hides its real content (clip-path on the real boxes) and shows an opaque stand-in with the icon + name; a chips row shows ALL its chips. Safari painted sliders above a translucent cover. 26 Nov. 9db18d8d, 7a4cc317, 89df13fb, 03b69e37.
- A pop-up part's section label is a pill on the card's top edge; each part gets 28 px margin-top so label, frame and x have room. 26 Nov. 76593266, 0d0673e9.
- Outlines, x chips and labels of a room pop-up follow its scrolling (scroll listener on the sheet; the loop sleeps when idle). 5f4501e1.
- Settings dialogs: solid opaque backdrop, top-layer popover, the page behind hidden (`setUnder`). No blur on full-screen overlays (7th-gen iPad). 55a4cb10.
- Changes are a draft, saved with Done (one batch); a page refresh cancels it. Cancel only shows while there is a pending change (f07da2df, d1c22bd9, 3d05e186). Added cards scroll into view clear of the edit bar (b59d3f6c).
- Pop-up parts are hidden with the x chip (`part_hide`), not a menu (af54d2e8; ws.py `yadash/edit/part_hide`). The alarm chip/tile is its own Home section with its x and move handles (af54d2e8, 2fc4f8c9).
- Editing is admin-only, default ON; the owner switches it off for the kiosk iPad (`admin_edit`, 7780a9b3, options.py GENERAL).
- Media players dialog (Home and rooms): ONE list per carousel, a cog for each player's settings (no x, no chevron/arrow), an on/off switch per row: on = in the carousel (numbered, with a grip), off = greyed, hidden everywhere = the switch on the cog dialog ("shown"). No "Not in the carousel" section. accda5f8, 245 (HANDOFF).
- Esc must not make Safari leave full screen (dd237e3e).

## Media card (advanced-media-card)
- No cover art (idle, paused or playing): the TV blue gradient. Dark #2b5a8f / #1d3557 / #0b1320; light #bfd8f3 / #d9e6f4 / #f1f5fa. 886b1e66.
- The equalizer watermark is STATIC: no animation anywhere (iPad CPU; `.wm.eq i{animation:none}`). The bars sit above the right-hand chips (9e757bc8, bottom 55 px). Earlier bouncing version a44afa51 was dropped.
- Prev / play / next ALWAYS visible in every state; one card for every state (no Mushroom idle tile); idle looks the same as the Apple TV / TV idle (theme glass-player-idle-bg); blue gradient = TV input only. HANDOFF "Decisions", 21-22 Nov.
- Badge: one chip "Music Assistant · <room>"; the station / room label is hidden whenever the badge shows it (19a98b81).
- Input icon: chosen with an icon-button row ("Automatic" first); automatic from the physical inputs (phono = record player). options.py `INPUT_RE`, `INPUT_ICONS`.
- Media players: Music Assistant half of a speaker pair is the default; the chosen half wins and the other is hidden as its twin (ca14cffd). An Apple TV is never the "half" (ccbc46fd).

## Home
- Top chips: at most 6 (`CHIP_MAX`), chosen with an icon-button row in Settings > General, suggested from what the system has (`suggest_chips`); existing installs stay unchanged. 14291168.
- Dashboard text is English with full plain words; only room and floor names stay as they are in HA. HANDOFF "Decisions".
- Vacuum map view-only; Remotec scenes skipped (HANDOFF).

## Generic rules
- Nothing owner- or Sonos-specific by default; options instead of hard-coded entity ids or names. New things are exportable; old code is not retrofitted unless asked (CLAUDE.md).
- As few HA entities/helpers as possible: derive from attributes and existing entities.
- Every card has a visual editor (ha-form, selectors) for ALL options; unknown keys kept, defaults not written.
- Must run well on a 7th-gen iPad: no polling timers (use observers or events), no heavy blur, no per-second templates. Perf pass 26 Nov (273a9306 ... 43682a39).
- The owner restarts HA; never restart it automatically. Python changes: say a restart is needed.
- No unit tests unless needed (ask first); verify live only for a reported bug.
- While an item is dragged the outlines of the other items fade to opacity .8 (`body.hd-dragging .hd-outline`). History: .3 (c47c745f) -> .8 (09145fe3) -> 1 by an unrelated commit (e031bee4); restored to .8 in build 277. Guard: offline check `off-drag-fade`.
- Top chips picker: lists only the real chip kinds (`CHIP_KINDS`, max 6, custom dict chips counted and kept). The Assist button is NOT a chip kind: it is controlled only by the voice assistant switch in Home sections (`home.assistant.enabled`); saving the picker never touches it. Owner decision 27 Nov (reverses 60655801).
- Apple TV remote pop-up (28 Nov) = the original home-a remote: volume row on top with power at its end, touchpad with skip / info buttons and "tv" after the Apple logo, then home, back, play; app tiles without names (up to 4 rows); no card margin inside the pop-up (`ATV_LOOK` in generator.py; the player dialog defaults follow: volume row top, power in the volume row, home first). The generic TV remote card keeps its own look.
- While any remote card is on screen (Apple TV, TV, LG touchpad) the floating settings gear and the build number are hidden (`body.hd-remote`, set by the cards via IntersectionObserver, counted in `window.__hdRemotes`), and no room is kept under the gear in that pop-up. Edit mode is unchanged: it has no floating gear, its bar (Done, Settings) stays.

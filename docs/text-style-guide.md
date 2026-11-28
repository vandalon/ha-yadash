# YADASH text style guide

Date: 27 November 2026. Status: in force (owner decisions of 27 November 2026 are in the Decisions section at the end). The owner decides the open glossary questions in [text-review.md](text-review.md).

This guide is for every text a user can read: setup, Configure, edit mode, settings, cards, errors and toasts. Use it for new text. Existing text changes only after the owner approves the review.

## 1. The reader

The reader owns a smart home and is not a programmer. The reader holds a phone that is 390 px wide. The reader looks at a setting for two seconds and then decides.

Each text must answer one question: "If I change this, what happens on my dashboard?"

## 2. Voice and tone

- Write English only. Room names, floor names and device names stay as they are in Home Assistant.
- Use full, plain words. Write "automatic", not "auto". Write "temperature", not "temp".
- Speak to the user as "you". Do not write "the user".
- Use the present tense and the active voice: "Shows the TV next to this player."
- State facts. Do not write "simply", "just", "please", "note that" or "for experts" (one exception: an expert field starts its help with "For experts:").
- No jokes, no exclamation marks, no emoji.
- Use American spelling ("color", "favorites"), the same as Home Assistant. (Open question 9.)

## 3. What a label says

A label says what the setting does or what it shows. It does not name an internal concept.

| Not this | This | Why |
|---|---|---|
| Players on Home | Show on Home while playing | Says what happens and when. |
| Slider guard | Protect sliders while scrolling | The internal name means nothing to a user. |
| Haptic feedback | Vibrate on touch | Plain word. |
| Carousel in this room | Swipe between players | The effect, not the component. |
| This room also has the TV | Show the TV next to this player | A label is an action, not a statement. |
| Light count: lights | Lights counted on the tile | No "thing: thing" labels. |

Rules:

- Start with a verb or a noun. Do not start with "Whether", "Enable" or "Option to".
- Do not put the help text in the label. No brackets with explanations. Units are the only brackets: "Low battery below (%)".
- A prefix groups fields of one card: "Remote: pointer speed", "Player card: hide parts". Use one prefix word and a colon.
- A field that picks a sensor or a device is named after what it is used for: "Temperature on the tile", not "Temperature sensor entity".

## 4. Banned words and their replacements

| Do not write | Write |
|---|---|
| entity, entities | device, sensor, player, light (the real thing). In an error: "item". |
| helper, select helper, input select | dropdown helper (and say what it must hold) |
| slug, id, key, hash | the name the user sees. Never show an id. |
| fallback, falls back to | "Empty: …" or "else" |
| eligible, compatible | "can …" ("players that can speak") |
| takeover, takes its place | "appears while it plays", "moves to the front" |
| regenerate, generate | create (first time), update (later), rebuild (the service) |
| registry, snapshot, options (as storage) | Home Assistant, settings |
| override, overrides | "replaces", "wins" |
| global | "for the whole dashboard" |
| panel, dialog, window (for our pop-ups) | pop-up (dashboard), settings (edit mode) |
| toast | "message", or name the button ("tap Undo") |
| integration (for YADASH itself) | YADASH |
| haptic | vibration |
| seek | jump |
| twin, half (of a speaker pair) | "its Music Assistant player", "its speaker" |
| provider | "is linked to", "plays through" |
| twelfths, columns of 12 | "a quarter", "half", "full width" |
| CSS, YAML | allowed only in a field that starts with "For experts:" |
| tick, untick (for a switch) | turn on, turn off |
| disable, enable | turn off, turn on, hide, show |
| opening (for a door or window) | door or window |
| indicator | status, badge |
| &, / (between words) | and, or |
| e.g., i.e., etc. | for example, that is, and more |

## 5. Glossary: one word for one thing

| Word | Meaning | Do not use |
|---|---|---|
| Home | The first screen of the dashboard. | Home page, main page, Home view, Home column |
| Home section | One block on Home: People, Weather, Cameras, Energy… | part of the Home column |
| room | A room on the dashboard. | area (allowed only in "area in Home Assistant") |
| floor | A floor from Home Assistant. | level |
| room group | A set of rooms under one heading on Home. | group (alone), floor (when it is not a floor) |
| tile | A small square on Home that opens something. | card (for a tile), button |
| card | One block inside a pop-up or on Home. | widget, element |
| section | Cards under one heading in a pop-up. | part, group |
| pop-up | The sheet that opens from a tile. | dialog, panel, window |
| settings | A screen in edit mode where you change things. | dialog, panel, options |
| edit mode | The state after a tap on the cog. | editor, editing mode |
| cog | The edit button at the bottom right. | gear |
| media player | Anything that plays: speaker, TV, Apple TV. Use "player" after the first use on a screen. | music player (except as a kind) |
| speaker | A player that only makes sound. | |
| carousel | Players you swipe between. Use in titles and help. Not in switch labels. | slider, slides |
| main player | The player a carousel shows first. | default player |
| speaker group | Speakers that play the same music. | group (alone) |
| talk field | The field where you type and it is spoken. | talk bar, TTS field |
| quick phrases | Ready-made texts for the talk field. | presets |
| speech service | The text-to-speech service. | TTS engine |
| top bar | The row of chips at the top of Home. | header (that is the Home Assistant bar) |
| chip | One small status button in the top bar or on a card. | badge (a badge is the mark on a room tile) |
| badge | The small mark on a room tile (alert, motion). | chip |
| alert | Something that needs attention: smoke, leak, low battery, offline. | warning, notification |
| your cards | Cards you added in edit mode. | own cards, added cards |
| community cards | Third-party cards from the Marketplace. | custom cards, card integrations |
| hide | Not shown. Settings are kept. It can come back. | disable, leave out, leave off |
| remove | Taken away. Its settings are lost. | delete, clear |
| reset | Back to the automatic state. | back to defaults, forget |
| automatic | If you set nothing, YADASH chooses this value. | default (as a noun), auto |
| found | YADASH found it in Home Assistant. | detected, discovered |
| Home Assistant | Always in full in a sentence. "HA" only in a short mark such as "hidden in HA". | HASS |

## 6. Buttons: Cancel, Done, Save, Close

| Situation | Buttons (left to right) |
|---|---|
| Edit-mode bar | Cancel (shown only if there is a change), Done |
| A settings screen with fields | Cancel, Save |
| A screen with nothing to save | Close |
| A question before a loss | "Keep editing" and a verb button that names the loss: "Discard changes", "Reset everything" |
| A two-tap confirm on one button | First tap changes the text to "Tap again to <verb>" |
| After a change | A toast with "Undo" |

Rules:

- "Done" saves the draft and leaves edit mode. "Save" saves one settings screen into the draft. Do not mix them: "Leave edit mode?" offers "Done", not "Save".
- Never use "OK", "Yes", "No", "Apply" or "Submit". A button is a verb that says what happens.
- "Cancel" never loses saved work. If it can lose work, ask first.
- A button has at most 3 words and 20 characters.
- "Reset" always names its object: "Reset this room", "Reset everything". The help says what is kept: "Cards you added are kept."

## 7. Capital letters and punctuation

- Sentence case everywhere: "Top bar", "Show on Home while playing". Capital letters only for the first word, names (Home, Home Assistant, Music Assistant, Sonos, Apple TV) and the names of keys (Escape).
- If "Home" means the screen, it has a capital. If "home" means the house, it has no capital.
- A label, a button, a title and an option have no full stop.
- Help text and messages are full sentences with a full stop.
- Use "…" (one character) only for "in progress": "Saving…", "Loading…".
- No semicolons, no dashes between clauses, no "/" between words, no "&". Use a new sentence.
- If help text names a label, quote the label exactly and in double quotes: Turn on "Show this player". Do not describe a label from memory.
- A path through menus uses commas: Settings, System, Logs.
- A title that asks a question ends with "?": "Leave edit mode?"

## 8. Length limits (390 px phone)

| Kind | Limit | Rule |
|---|---|---|
| Title of a screen | 28 characters | A noun: "Media players". With a name: "Room: Kitchen". |
| Label | 34 characters | One line. Over the limit: move words to the help. |
| Option in a list | 30 characters | |
| Button | 20 characters, 3 words | |
| Help under a field | 110 characters, 1 sentence. 2 sentences only for "On: … Off: …" or "Empty: …". | |
| Intro of a screen | 160 characters, 2 sentences | |
| Toast | 40 characters | "Saved.", "Moved.", "Could not save. Try again." |
| Error in a screen | 120 characters, 2 sentences | |
| Sentence | 20 words | |

A text over its limit is a sign that the setting does two things, or that the help explains how the code works.

## 9. Switches

- On does the thing in the label. "Show the microphone button" on = the button shows. Never a negative label ("Do not show…", "Disable…").
- The label reads as a full thought with "on" in front: on = "Vibrate on touch".
- The help says the less obvious side: "Off: each player gets its own card."
- Use "On:" and "Off:" at the start of a sentence. Do not write "when enabled".
- If the start value is a surprise, state it: "Off at the start." If not, leave it out.
- A switch makes sense without a second switch. If it does not, the help names that switch in quotes.

## 10. Lists and options

- The options answer the label. Label "When the dashboard opens, show", options "The player that is playing", "The main player".
- All options of one list have the same form (all nouns, or all verb phrases).
- If "Automatic" exists, it is the first option. Say what automatic gives in the help, not in the option. One short hint in brackets is allowed: "Automatic (3, fewer on phones)".
- "None" means nothing is shown. "Empty" is not an option name.
- Never show an internal value, a card type name or an entity id as an option. A brand name is allowed when the option is that brand's card: "LG webOS touchpad".
- A list that picks devices says what an empty list means: "Empty: all door and window sensors."
- A list you can sort says so one time: "Drag to change the order."

## 11. Units and numbers

- The unit goes in the label in brackets, in full or as the common symbol: "(seconds)", "(%)", "(degrees)".
- Write numbers as digits: "At most 6."
- A range reads "3 to 12", not "3-12".
- If the user needs the start value, write "Start value: 30.".
- Values on cards follow Home Assistant: a space before the unit ("21.5 °C", "3.2 kWh"), "h" and "min" for time left.
- Money uses the currency of Home Assistant.

## 12. Help text

- One sentence that says what changes on the screen.
- Do not repeat the label. Do not explain how YADASH finds things.
- Do not start with "This setting…" or "Use this to…". Start with the effect: "Shows a Live TV button on the remote."
- The fixed patterns, in this order: the effect. Then "Empty: …" or "On: … Off: …". Then one limit ("At most 6.").
- If something is hidden or reset, say what is kept: "Its settings are kept."
- A field for experts starts with "For experts:".
- If a field needs no help, give it none. Do not write filler.
- No brand in the help of a generic field. Write "a soundbar", not "a Sonos soundbar". If a setting exists only for one brand, that brand name is allowed.

## 13. Errors and messages

An error says what happened and what to do. Two short sentences.

| Not this | This |
|---|---|
| Could not save. | Could not save. Try again. |
| Unknown item | This item no longer exists. Reload the page. |
| op 3 (room/set): only administrators can do this | Only administrators can do this. Nothing was saved. |
| Not available. | Not available. Reload the page. |
| Cannot cancel: the starting state was not stored. Use Done. | Cannot cancel these changes. Tap Done to keep them. |

Rules:

- Start with what happened: "Could not …", "Cannot …", "Nothing was saved."
- Say if work was lost or kept: "Your changes are kept."
- Then one action: "Try again.", "Reload the page.", "Tap Done."
- Never show an id, an operation name, a stack trace or an entity id. Details go to the log: "The details are in Settings, System, Logs."
- A success toast is one or two words and a full stop: "Saved.", "Moved.", "Hidden."
- A progress text ends with "…": "Saving…"
- An empty state says why it is empty and what to do: "No cards added yet. Tap Add card."

## 14. Hints for gestures

Use the same four verbs everywhere:

- Tap: opens.
- Hold and drag: moves.
- Hold and release: opens the settings.
- Tap the x: hides. Tap Undo to bring it back.

The Help screen, the hint and the first toast in edit mode use these exact words.

## 15. Checklist for a new text

1. Does the label say what happens?
2. Is each word in the glossary, and no word in the banned list?
3. Is it inside the length limit?
4. Does a switch do the thing when it is on?
5. Does an error say what happened and what to do?
6. Does the help name other labels in exact quotes?
7. Is there no brand name, no owner-specific name and no id?
8. Is the same text needed in a second place (`config` and `options`, `behaviour` and `settings`)? Change both.


## 16. Decisions (owner, 27 November 2026; they override the sections above where they differ)

Only user-visible texts follow these. Ids, option keys, storage keys, service names, file names and CSS classes keep their old names.

1. The first dashboard screen is the "main screen" ("Main screen carousel", "Main screen sections", "Show on the main screen"). Not Home, Home page, main page, Home view or Home column. "Home Assistant" and the house sense of home (home energy, at home) stay. Pop-ups stay "pop-ups".
2. A titled block of cards inside a pop-up is a "section". "Part" is gone. "Room group" stays.
3. Saved text snippets are "Presets" (not Quick phrases, not Talk presets).
4. Reset: "Reset" plus the object ("Reset this room", "Reset everything"). The state it returns to is "automatic" (YADASH chooses). No "Reset to defaults". The two-tap confirm is "Tap again to reset" (or "Tap again to remove").
5. The settings icon is the "gear" (not cog), also in aria-labels, titles and hints.
6. The chip row at the top of the main screen is the "Top bar".
7. "Carousel" stays in titles and help, not in switch or checkbox labels ("Swipe between players").
8. The text-to-speech field is the "Announce field".
9. American spelling (color, gray, favorite).
10. Verbs: "create" (first time), "update" (later), "rebuild" (the service). No generate, make, regenerate in user text.
11. Cards you add and third-party cards are both "Custom cards". Where the difference matters: "Custom cards you added" and "Custom cards from HACS".
12. The behaviour section keeps the name "Dashboard behaviour".
13. "Show on the main screen while playing" (players that appear on the main screen only while they play and nothing in the main screen carousel plays) with the companion switch "Choose them automatically".
14. Five safety-net switches (slider guard, lazy load, resume blur, warm-up, chip placement) are always on in edit mode. They are options in Settings, Devices and services, YADASH, Configure, Dashboard behaviour (default on). Haptics, Escape key, two-finger volume, dial player and dial turn are in both places.
15. Gestures, as the code works: tap opens an item's settings (a room tile or pop-up tile opens its pop-up); hold and drag moves; right-click opens settings. Hold and release does the same as a tap.
16. strings.json and translations/en.json stay identical. tests/test_yadash_texts.py checks this, the banned terms, the label (34) and title (28) limits, and that every option key has a label.

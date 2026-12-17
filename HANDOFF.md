# Tavern Tales: handoff

Where the project stands as of December 16, 2026. For setup steps and day-to-day use, see `README.md`.

## What's done
- **Campaigns and party:** set up for a DM plus 6 players by default, with up to 10 voices. Each person has a real name, a character name, a color and an avatar.
- **Character sheets:**
  - Ability scores, current/max/temporary HP, AC, speed, initiative, gold, XP, level, hit dice and conditions.
  - Inventory, spells, proficiencies, features and notes.
  - Every field can be edited by hand at any time, and changes save automatically.
- **Recording:** saves audio every 30 seconds, keeps the screen awake, and supports pause and resume. You can also import an audio file instead.
- **Transcripts:** AssemblyAI writes the transcript and tells the voices apart. Claude guesses who each voice is, and you confirm on the "Match the voices" screen. You can tap any line to change who said it.
- **Session write-up:** a summary, key moments, loose threads, and lore (NPCs, places, quests, items).
- **Automatic sheet updates:**
  - live, every few minutes while recording;
  - after the session, from the summary, without repeating anything already applied.
  - Each change is listed on the session page and on the character's sheet, with Undo and Redo.
- **Recap:** a "Previously on…" recap and an "Ask the Chronicler" chat, with 🔊 read-aloud and 🎤 to ask out loud.
- **Customizing:**
  - speaker colors, 10 themes with live previews, a still scene behind each one (castle hills, a coin hoard, mountains with an aurora, a moonlit graveyard and more) and moving backgrounds (switch in Settings), and text size
  - how names show, and the transcript style (chat bubbles or compact lines)
  - read-aloud voice, speed and pitch
  - the app's name
- **Phones as microphones (new):** the DM opens the table on the Record screen (code + QR). Players join on their own phones, pick their character and allow the mic. The host records one mix of all phones, and logs how loud each phone is 4 times a second. After transcription each line is credited to the phone that heard it loudest, so "Match the voices" is usually skipped (switch in Settings → Phones at the table). Phones show their own sheet (damage, heal, conditions, slots, death saves), a dice roller, the combat order and the game log. Phones connect peer-to-peer through the free PeerJS cloud server.
- **Dice (new):** 🎲 on every screen, rolls from sheets (abilities, saves, skills, attacks), advantage/disadvantage, shared game log that goes into the session summary.
- **Combat tracker (new):** initiative, turns and rounds, monsters with hidden HP, damage/heal/conditions onto sheets with Undo, XP split at the end.
- **Fuller sheets (new):** saving throws, skills with proficiency/expertise, attacks, spell slots, death saves, inspiration, short and long rests; temporary HP absorbs damage first.
- **Rules library (new):** searchable SRD 5.2.1 (2024 rules) under Rules: how to play, glossary, conditions, classes, species, backgrounds, feats, spells, monsters, equipment, magic items. Search also covers campaign lore. Filters for spells, monsters and items; tappable dice; works offline. Data is in `data/srd/*.json`, made once by `tools/build_srd.py` (see the top of that file). The CC-BY credit is in the library's "About this content" note.
- **Table rules (new):** each campaign chooses the 2024 or 2014 rules (SRD 5.1, `data/srd14/`, made by `tools/build_srd14.py`), optional rules, written house rules and shelves hidden from players (`#/c/<cid>/rules/table`, also linked from Settings → Rules). Stored as `campaign.rules`, so it travels in exports. Phones get the rules on joining and on every change; the Chronicler gets them with each question. Notes for the chosen optional rules show on the matching rule pages.
- **Install and backup:** installs as an app on Android, iPhone, Windows and Mac, and the app screens work without internet. Export and import campaign files, with or without audio. API keys are never included.

## What's been tested
Tested in a desktop browser and at phone size:
- every screen and theme
- export → delete → import
- applying, undoing and redoing changes, including undo after a hand edit
- hand edits and automatic changes arriving at the same time
- the live-update loop on a fake microphone
- error messages for wrong API keys
- the install files and offline support
- dice rolls from sheets and the panel, the game log, combat from start to XP split
- a second browser tab acting as a phone with a fake microphone: joining, claiming a character, damage/conditions/rolls from the phone reaching the DM's sheets, and a recording with the phone as the mic (per-phone loudness saved with the session)

## Not tested yet
- **A real game with real API keys:** recording, transcription, voice matching, summary, live updates and recap from start to finish. Do this once before the first real game, with a short 5–10 minute test.
- Recording on a real phone (Android and iPhone).
- The 🎤 fallback on browsers without built-in speech recognition.
- **Real phones joining over https** (needs the app online first), and how well per-phone matching works on real voices in a real room.
- The combat order showing on a phone, and kicking a phone from the table.

## Known limits
- **iPhone/iPad:** recording stops if the screen locks or you switch apps. Keep the app on screen, or record with Voice Memos and import the file.
- Telling voices apart gets worse when people talk over each other or have similar voices. Fixing lines and re-matching voices help.
- Live updates arrive a few minutes late, not instantly, and the app can't light up each speaker's color while they talk.
- Phones need the app opened from its https:// link to use the mic, and internet to connect (PeerJS cloud). If PeerJS is down, record with one device instead.
- While recording, keep the app open on the DM's device (any screen in the app) with the screen on.
- Data lives in that browser on that device. Clearing browser data deletes it, so export a backup now and then.
- Costs, on the friend's own accounts: usually under $1 per 3–4 hour session without live updates, plus roughly $1–2 with them on (an estimate).

## Next steps
1. ✅ Online with GitHub Pages at https://jkasmala.github.io/tavern-tales/ (repo `JKasmala/tavern-tales`, branch `main`, root). Pushing to `main` updates the site in about a minute.
2. Your friend creates his Claude and AssemblyAI keys and tests them in Settings.
3. Do a short test recording with real keys and check every step.
4. After a real game, adjust if needed: how often live updates check, the default model, and what counts as a sheet change (`CHANGE_RULES` in `js/ai/claude.js`).

## Where things are
- `js/changes.js`: applying and undoing changes, and the change history
- `js/audio/live.js`: live updates while recording
- `js/ai/claude.js`: all Claude prompts and request formats
- `js/ai/assemblyai.js`: transcription
- `js/table/`: phones at the table (`hub.js` on the DM's device, `client.js` on phones, `peer.js` connection helpers, `levels.js` who-was-loudest matching)
- `js/dice.js`, `js/rules.js`: dice and game rules (modifiers, skills, damage, rests)
- `js/views/`: one file per screen (`join.js` is the phone screen, `combat.js` the tracker, `dice-panel.js` the 🎲 panel)
- `js/srd.js`, `js/views/rules.js`, `data/srd/` (2024) and `data/srd14/` (2014): the rules library; `tools/build_srd.py`, `tools/build_srd14.py` (shared helpers in `tools/srd_common.py`) and `tools/pdfruns.swift` rebuild its data
- `js/table-rules.js`: the campaign's rule choices (edition, optional rules, house rules, hidden shelves), the list of optional rules and where each one links in the library
- `sw.js`: offline caching. Raise `VERSION` after every change so installed copies update.

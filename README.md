# Tavern Tales

A companion app for tabletop fantasy games. It records your table, tells the voices apart, writes up each session, keeps every character sheet, and gives you a "Previously on…" recap before the next game.

It works on phones (Android and iPhone) and on computers (Windows and Mac). Install it from your browser like an app. Everything you create stays on your own device.

---

## For the player who runs it: setup in about 10 minutes

### 1. Open the app and install it
Open the app's link (see *Putting it online* below), then:
- **Android (Chrome):** menu ⋮ → **Install app** (or *Add to Home screen*).
- **iPhone / iPad (Safari):** Share button → **Add to Home Screen**.
- **Windows / Mac (Chrome or Edge):** click the install icon at the right end of the address bar.

### 2. Get two keys (you pay only for what you use)
| Key | What it does | Where to get it |
|---|---|---|
| **Claude (Anthropic)** | Writes summaries and recaps, and answers questions | console.anthropic.com → sign up → *Billing*: add a few dollars → *API Keys* → **Create Key** |
| **AssemblyAI** | Turns the recording into text and tells the speakers apart | assemblyai.com → sign up → copy the key shown on your dashboard (new accounts come with free hours) |

In the app, go to **Settings → API keys**, paste each key and press **Test**.
A 3–4 hour session usually costs well under a dollar in total.

Your keys are saved only on that device and are never put into export files.

### 3. Make your campaign
Press **New campaign**, then fill in each person's real name and character name. Every player gets a full character sheet: ability scores, saving throws, skills, HP, AC, attacks, spell slots, death saves, conditions, inventory, spells, gold and notes. Every speaker gets their own color, which you can change in **Settings**.

---

## On game night

### Everyone's phone as a microphone (recommended)
Each player's phone listens to its own player, so the app knows who said what much better than one phone in the middle of the table.
1. On the DM's device, go to **Record** and press **Open the table**. A code and a QR code appear.
2. Each player scans the QR code (or opens the app, picks **Join a table** and types the code), taps their own character and allows the microphone. Their phone shows their sheet, a dice roller and whose turn it is in combat.
3. Keep the app open on each phone and plug them in if you can. The screen stays awake.
4. Press the big circle to record. The DM's device records everyone's phones together, plus its own microphone for the DM if you choose.

Phones can only use their microphones when the app is opened from its **https://** link (see *Putting it online*). The phones connect to each other over the internet through a free public service (PeerJS); only the sound and dice rolls pass between them, never your API keys.

### Recording with one device
1. **Record:** tick who is at the table and press the big circle. Put the phone or laptop **in the middle of the table**.
   - *iPhone:* keep the app open on screen. iPhones stop recording when the screen locks or you switch apps. The app keeps the screen awake for you.
   - If you recorded with a different app, use **Import an audio file** instead.
2. **End session:** the recording uploads and gets transcribed. This takes a few minutes for a long session.
3. **Match the voices:** if everyone used their phones, the app usually knows who is who already and skips this step. Otherwise it shows a few lines for each voice (press ▶ to hear them). Claude has already guessed who is who, so usually you just confirm.
4. **Summary:** Claude writes the session up and applies any sheet changes that weren't already made during play.
   - If a line in the transcript is credited to the wrong person, tap the name tag to fix it.

### Character sheets keep themselves up to date
- **While you play:** every few minutes the app checks what was said, and when someone takes damage, heals, finds gold, picks up or uses an item, levels up or becomes poisoned, it updates their sheet and shows a short message. The Record screen lists each change.
- **Undo:** every automatic change is listed on the session page and on that character's sheet (*Change history*), with an **Undo** button. Undo reverses only that change; anything you typed yourself stays.
- **Edit by hand, any time:** every number and field on a sheet can be changed directly: HP, max HP, temporary HP, AC, ability scores, gold, XP, level, items, spells, conditions and notes. If the table agrees something's off, just fix it. Your edits and the automatic ones never overwrite each other.
- Prefer to approve each change yourself? In **Settings → Character sheet updates**, turn off live updates and/or automatic applying.
- Live updates transcribe the audio a second time and make one small Claude check per clip. That adds a little to the cost, still usually around a dollar or two for a long session.

### Dice and combat
- **Dice:** the 🎲 button on every screen rolls any dice (`2d6+3`, `d20` with advantage or disadvantage, `4d6kh3`). Tap an ability, saving throw, skill or attack on a sheet to roll it with the right bonus. Every roll, from any phone, goes into a shared game log, and Claude uses the log when it writes the summary.
- **Combat:** add the party and monsters, roll initiative, then step through turns and rounds. Damage, healing and conditions go straight onto the character sheets (with Undo). Players see the turn order on their phones, and their phone buzzes on their turn. Monster HP stays hidden from players: they only see *Healthy*, *Bloodied* or *Down*. At the end, the app can split the XP across the party.
- **On a sheet:** take damage (temporary HP goes first), heal, death saves, short and long rests, inspiration, conditions and spell slots.

### Rules library
Tap **Rules** for a searchable rules reference built from the free 5th-edition System Reference Document (SRD 5.2.1, the 2024 rules). It has how to play, the rules glossary, conditions, classes with level tables, species, backgrounds, feats, 339 spells, 341 monsters, equipment and 277 magic items. Type anything in the search box: it searches names first, then the full text, and also finds your campaign's own lore. Spells, monsters and magic items have filters (level, class, school, CR, type, rarity). Dice in the text, like *8d6* or *Attack Roll: +9*, roll when you tap them. The library is saved on the device, so it works without signal. The credit for the SRD is under **About this content** at the bottom of the library.

**Choosing your table's rules.** Each campaign picks which rules it plays with. In the library, press **Choose rules** (or go to **Settings → Rules**):
- **Edition:** the 2024 rules or the 2014 rules (SRD 5.1). The library shows that edition. Anyone can peek at the other edition with the switch at the top, and a banner offers the way back.
- **Optional rules:** common table choices such as flanking, critical hits, gritty resting, encumbrance and how ability scores are made. Each choice you change shows as a note at the top of the matching rule page.
- **House rules:** write your own. They show at the top of the library.
- **Hide shelves from players:** for example, hide Monsters so players don't read stat blocks. Hidden shelves don't show on players' phones and searches there skip them. The DM still sees everything.

Players' phones get the table's rules when they join, and again straight away when the DM changes them; the phone screen has a **Rules library** link. The Chronicler also follows these rules when it answers rules questions.

## Before the next game
Open **Recap** and press **Previously on…** for a story-style refresher. Press 🔊 to have it read aloud.

You can also ask the Chronicler questions such as *"What was the blacksmith's name?"*. Type them, or press 🎤 and ask out loud.

## Moving between phone and PC
**Settings → Export campaign** saves a file. Open the app on the other device and use **Import a campaign file**. You can choose whether to include the audio; it makes the file much bigger.

## Customize
In **Settings** you can change:
- the theme: pick from 11, each previewed live. Parchment, Clean Page and Dungeon at Night, plus Dragon’s Hoard (gold foil and glinting treasure), Arcane Codex (glowing runes and stars), Elven Grove (falling leaves), Frostfang Keep (frosted glass and snow), Infernal Forge (rising embers), Corsair’s Chart (sea chart and compass rose) and Necromancer’s Crypt (green fog and spirit wisps) and Survival Horror (steel inventory panels, a heartbeat monitor and an old-TV flicker). Each theme also has its own scene in the background, such as castle hills, a dragon’s pile of coins, snowy peaks under an aurora or a moonlit graveyard. Turning off **Moving backgrounds** keeps the scene but stops the motion.
- moving backgrounds on or off (they also switch off with *Turn off animations*)
- text size
- each speaker's color
- how names show
- chat bubbles or compact lines for transcripts
- the read-aloud voice, speed and pitch, and auto-read
- the app's name

---

## Putting it online (one time, free, with GitHub Pages)
**It's online at https://jkasmala.github.io/tavern-tales/** (code: https://github.com/JKasmala/tavern-tales). The steps below are how that was done, if you ever need to do it again.

The app is a plain folder of files with no build step.
1. Create a free GitHub account and a new **public** repository, for example `tavern-tales`.
2. Upload every file in this folder to the repository (*Add file → Upload files*).
3. In the repository, go to **Settings → Pages**, set *Source: Deploy from a branch*, *Branch: `main` / root*, then **Save**.
4. After a minute the app is live at `https://<your-username>.github.io/tavern-tales/`. Share that link.

To ship an update, upload the changed files and raise `VERSION` in `sw.js` (for example `tt-v8`). Installed copies pick up the update the next time they open.

To try it on your own computer: run `python3 -m http.server 5173` in this folder and open http://localhost:5173.

## Good to know
- Telling voices apart works best when people take turns. Crosstalk and voices that sound alike can get mixed up, which is why you can merge voices and reassign single lines.
- It handles up to 10 voices (the DM plus 9 players).
- With phones as microphones, keep the phones near their players and away from each other's mouths. If the internet drops, the phones reconnect by themselves; a phone that was off during part of the game just means those lines are matched the usual way.
- Data lives in the browser on that device. If you clear your browser data, the campaigns go too, so export a backup now and then.
- This is an unofficial fan tool and isn't affiliated with any game publisher.

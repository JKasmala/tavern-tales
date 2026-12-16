# Tavern Tales: notes for Claude

A companion app for a friend's tabletop fantasy (D&D-style) group of 6 players and a DM. It records the table and uses AssemblyAI to transcribe it and tell the voices apart. Claude then writes session summaries, "Previously on…" recaps, answers to the group's questions, and character-sheet changes. The friend runs it on his own, with his own API keys, so keep it simple for someone who isn't technical.

## How it's built
- **No build step.** The app is plain HTML, CSS and vanilla JavaScript ES modules. Node is not installed on this Mac, so don't add npm, Vite or a bundler.
- **Data** is stored on the device in IndexedDB (`js/db.js`, `DB_VERSION` 3). The stores are campaigns, players, sessions, chunks (audio), lore, chats, changelog, rolls (dice log), encounters (combat) and kv (settings).
  - Adding a store means raising `DB_VERSION`.
  - Every campaign store also has to be added to `campaignBundle`, `deleteCampaign` and `importBundle`.
- **Routing** is by URL hash (`js/app.js`). Each view in `js/views/*.js` exports `key`, `render(ctx)` and, optionally, `bind(root, ctx)`, which returns a cleanup function. Each view gets a fresh `.page` element as its root, so listeners never pile up across visits.
- **APIs** are called straight from the browser with the user's own keys:
  - AssemblyAI over REST (`js/ai/assemblyai.js`).
  - Claude through `@anthropic-ai/sdk` loaded from esm.sh with `dangerouslyAllowBrowser` (`js/ai/claude.js`). It uses streaming plus `finalMessage()`, structured output through `output_config.format`, and server-side refusal fallback on Opus and Sonnet. The default model is `claude-opus-5-5`; the user can choose another in Settings.
- **Recording** (`js/audio/recorder.js`):
  - Audio chunks are saved every 30 seconds.
  - The recorder lives at module level (`js/views/record.js`), so it keeps running while the user moves between screens.
  - Never join audio from separate recorder runs into one file; the result is unplayable.
- **Live sheet updates** (`js/audio/live.js`) run a second MediaRecorder that records clips every N minutes. Each clip goes to AssemblyAI, then `claude.liveChanges` finds changes, then `applyChange`.
- **Phones at the table** (`js/table/`): PeerJS (esm.sh, public cloud signaling), host peer id `tavern-tales-table-<code>`. `hub.js` (DM's device, module-level) mixes phone mics in WebAudio and the recorder records the mix as one recording; `client.js` runs on phones (`#/join/CODE`, `js/views/join.js`). Per-phone loudness is saved as `session.levels`; `levels.js` credits transcript lines to the loudest phone. Phone sheet edits go through `applyChange` with source `phone`. Phones need https for the mic.
- **Dice** (`js/dice.js`, `rolls` store, `tt:roll` event) and **combat** (`js/views/combat.js`, `encounters` store, `tt:combat` event; damage to PCs via `applyChange` source `combat`).
- **Sheet changes** (`js/changes.js`):
  - Every automatic change goes through `applyChange` and is written to `changelog`.
  - Undo applies the opposite change (a delta); it never restores an old snapshot.
  - Changes fire a `tt:player-changed` event.
- **Themes**: `js/themes.js` lists them and builds the moving background (`.ambient`); colors are CSS variables. Defaults are in `:root, [data-theme]` at the top of `css/styles.css`; the extra themes are in `css/themes.css`. Use the variables (`--chrome-*`, `--on-accent`, `--pop-*`, `--font-head`, `--font-ui`) instead of fixed colors or fonts, so every theme works.
- **Service worker** (`sw.js`) loads app files from the network first.
  - **Raise `VERSION` whenever you change any file**, and add any new file to `APP_FILES`.

## Rules the user set
- Character sheets update **automatically**, both live during play and from the session summary. Every automatic change can be undone.
- **Everything on a sheet stays editable by hand at any time.** Hand edits must never be overwritten by automatic changes.
  - The sheet saves only the fields the user changed, merged into a fresh read from the database (`flush()` in `js/views/sheet.js`).
  - Keep it that way.
- New behavior should be automatic by default, with a switch in Settings and an Undo where it fits.
- API keys stay in the browser on that device and never go into export files.
- No official D&D or Wizards of the Coast names, logos or art.
- **Ask before pushing to GitHub.** The app is live on GitHub Pages at https://jkasmala.github.io/tavern-tales/ from `JKasmala/tavern-tales` (`main`, root), so every push goes straight to the players.

## Run and test
- Start the local server: `python3 -m http.server 5173` in this folder, or preview config `tavern-tales` in `.claude/launch.json`. Then open http://localhost:5173.
- No test data is shipped. To test, create a campaign in the app or add data through IndexedDB in the browser console.
- Without real keys, everything except transcription and Claude calls can be tested. Placeholder keys show the "rejected the API key" errors.

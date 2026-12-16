import { db, getSettings, saveSettings, campaignBundle, deleteCampaign, SPEAKER_PALETTE } from '../db.js';
import { esc, toast, confirmDialog, download, displayName, divider, corners, $ } from '../ui.js';
import { applySettings } from '../app.js';
import { THEMES, themeTile, fillTilePreviews, themeById } from '../themes.js';
import * as claude from '../ai/claude.js';
import * as aai from '../ai/assemblyai.js';
import { voices, onVoicesChanged, speak, canSpeak, canRecognize } from '../voice/speech.js';
import { EDITIONS, EDITION_LIST, rulesOf, activeOptions, saveRules } from '../table-rules.js';

export const key = 'settings';

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

const DISPLAY_KEYS = ['liveUpdates', 'liveMinutes', 'autoApply', 'autoMatchVoices', 'phonesEditSheets', 'appName', 'theme', 'textSize', 'transcriptStyle', 'nameDisplay', 'ttsVoice', 'ttsRate', 'ttsPitch', 'autoRead', 'reduceMotion', 'ambient', 'claudeModel'];

export async function render({ cid, state }) {
  const s = state.settings;
  const players = cid ? (await db.by('players', 'campaignId', cid)).sort((a, b) => a.order - b.order) : [];
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const opt = (v, label, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${label}</option>`;
  return `
  ${cid ? `<div class="crumb"><a href="#/c/${cid}/party">← ${esc(state.campaign.name)}</a></div>` : '<div class="crumb"><a href="#/">← Campaigns</a></div>'}
  <div class="topbar"><h1>Settings</h1></div>

  <details class="card framed" ${s.claudeKey && s.assemblyKey ? '' : 'open'}>${corners()}
    <summary><h2 style="display:inline">First-time setup guide</h2></summary>
    <ol class="stack" style="margin-top:12px">
      <li><strong>Get a Claude key</strong> (writes summaries, recaps and answers). Go to <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>, sign up, add a few dollars of credit under <em>Billing</em>, then choose <em>Create Key</em> and copy it.</li>
      <li><strong>Get an AssemblyAI key</strong> (turns the recording into text and tells voices apart). Go to <a href="https://www.assemblyai.com/dashboard/signup" target="_blank" rel="noopener">assemblyai.com</a>, sign up, and copy the API key shown on your dashboard. New accounts include free hours to try it out.</li>
      <li><strong>Paste both keys below</strong> and tap <em>Test</em> next to each.</li>
      <li><strong>Install the app</strong> on this device (see “Install” further down) so it opens like a normal app.</li>
    </ol>
    <p class="small muted">Rough cost: a 3–4 hour session is usually well under a dollar in total across both services. You only pay for what you use, on your own accounts.</p>
  </details>

  <div class="card"><h2>API keys</h2>
    <p class="small muted">Keys are stored only in this browser on this device and are sent only to Anthropic and AssemblyAI. They are <strong>not</strong> included in campaign export files.</p>
    <div class="field"><label for="claudeKey">Claude (Anthropic) API key</label>
      <div class="row" style="flex-wrap:nowrap"><input id="claudeKey" data-s="claudeKey" type="password" autocomplete="off" value="${esc(s.claudeKey)}" placeholder="sk-ant-…"><button class="btn ghost" id="test-claude">Test</button></div></div>
    <div class="field"><label for="assemblyKey">AssemblyAI API key</label>
      <div class="row" style="flex-wrap:nowrap"><input id="assemblyKey" data-s="assemblyKey" type="password" autocomplete="off" value="${esc(s.assemblyKey)}" placeholder="Paste key"><button class="btn ghost" id="test-aai">Test</button></div></div>
    <div class="field"><label for="claudeModel">Claude model</label><select id="claudeModel" data-s="claudeModel">${claude.MODELS.map(([v, l]) => opt(v, l, s.claudeModel)).join('')}</select></div>
  </div>

  ${cid ? `<div class="card"><h2>Speaker colors</h2>
    <p class="small muted">Each person’s color is used for their lines in transcripts and their name tags.</p>
    <div class="stack">${players.map((p) => `<div class="row"><input type="color" data-pcolor="${p.id}" value="${esc(p.color)}" aria-label="Color for ${esc(displayName(p))}">
      <span class="tag" id="tag-${p.id}" style="--c:${p.color};--fg:#fff">${esc(displayName(p, s.nameDisplay))}</span></div>`).join('')}</div>
    <button class="btn ghost small" id="reset-colors" style="margin-top:10px">Reset to easy-to-tell-apart defaults</button></div>` : ''}

  <div class="card"><h2>Look &amp; feel</h2>
    <label>Theme</label>
    <div class="theme-gallery" role="group" aria-label="Theme">${THEMES.map((t) => themeTile(t, t.id === themeById(s.theme).id)).join('')}</div>
    <label class="row" style="font-family:inherit;color:var(--ink);margin-bottom:12px"><input type="checkbox" data-s="ambient" ${s.ambient !== false ? 'checked' : ''}> Moving backgrounds (snow, embers, fireflies…)</label>
    <div class="fields">
      <div class="field"><label for="appName">App name</label><input id="appName" data-s="appName" value="${esc(s.appName)}"></div>
      <div class="field"><label for="transcriptStyle">Transcript view</label><select id="transcriptStyle" data-s="transcriptStyle">${opt('bubbles', 'Chat bubbles', s.transcriptStyle)}${opt('compact', 'Compact lines', s.transcriptStyle)}</select></div>
      <div class="field"><label for="nameDisplay">Show names as</label><select id="nameDisplay" data-s="nameDisplay">${opt('both', 'Character · Real name', s.nameDisplay)}${opt('character', 'Character names', s.nameDisplay)}${opt('real', 'Real names', s.nameDisplay)}</select></div>
    </div>
    <div class="field"><label for="textSize">Text size: <span id="ts-val">${s.textSize}%</span></label><input id="textSize" data-s="textSize" type="range" min="85" max="140" step="5" value="${s.textSize}"></div>
    <label class="row" style="font-family:inherit;color:var(--ink)"><input type="checkbox" data-s="reduceMotion" ${s.reduceMotion ? 'checked' : ''}> Turn off animations</label>
  </div>

  <div class="card"><h2>Character sheet updates</h2>
    <p class="small muted">The app can keep stats, gold, items and conditions up to date from what's said at the table. Every automatic change is listed on the session and the character's sheet with an <strong>Undo</strong> button, and you can edit any sheet by hand at any time.</p>
    <label class="row" style="font-family:inherit;color:var(--ink);flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" data-s="liveUpdates" ${s.liveUpdates ? 'checked' : ''} style="margin-top:4px"> <span><strong>Update sheets live while recording.</strong> Every few minutes the latest table talk is checked and changes are applied straight away. Adds a little cost: the audio is transcribed a second time, and Claude makes one small check per clip.</span></label>
    <div class="field" style="max-width:320px;margin:6px 0 12px 30px"><label for="liveMinutes">Check every</label><select id="liveMinutes" data-s="liveMinutes">${[2, 3, 5, 10].map((m) => `<option value="${m}" ${Number(s.liveMinutes) === m ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></div>
    <label class="row" style="font-family:inherit;color:var(--ink);flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" data-s="autoApply" ${s.autoApply ? 'checked' : ''} style="margin-top:4px"> <span><strong>Apply the changes found in the session summary automatically.</strong> Turn off to review each one and press Apply yourself.</span></label>
  </div>

  <div class="card"><h2>Phones at the table</h2>
    <p class="small muted">When the table is open (on the Record screen), each player’s phone is their microphone and shows their character sheet, dice and the combat order.</p>
    <label class="row" style="font-family:inherit;color:var(--ink);flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" data-s="autoMatchVoices" ${s.autoMatchVoices ? 'checked' : ''} style="margin-top:4px"> <span><strong>Match voices automatically using the phones.</strong> When every voice is clearly heard loudest on one person’s phone, skip “Match the voices” and go straight to the summary. You can still re-match and fix single lines afterwards.</span></label>
    <label class="row" style="font-family:inherit;color:var(--ink);flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" data-s="phonesEditSheets" ${s.phonesEditSheets ? 'checked' : ''} style="margin-top:4px"> <span><strong>Let players change their own sheet from their phone</strong>: HP, temp HP, conditions, spell slots, death saves and inspiration. Damage, healing and conditions show in the change history with an Undo.</span></label>
    <p class="small muted">Connecting the phones needs an internet connection and the app’s secure https:// link. A free public matchmaking server (PeerJS) introduces the devices; the audio then goes straight between them. Your API keys stay on this device.</p>
  </div>

  ${cid ? (() => { const r = rulesOf(state.campaign); const n = activeOptions(r).length; return `<div class="card"><h2>Rules</h2>
    <p class="small muted">Which rules this campaign plays with. The Rules library, the players’ phones and the Chronicler all follow this.</p>
    <div class="field" style="max-width:320px"><label for="rules-ed">Edition</label><select id="rules-ed">${EDITION_LIST.map((e) => `<option value="${e.id}" ${r.edition === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>
    <p class="small">${n ? `${n} optional rule${n === 1 ? '' : 's'} chosen` : 'No optional rules chosen'}${r.house.trim() ? ', plus house rules' : ''}${r.hidden.length ? `; ${r.hidden.length} shelf${r.hidden.length === 1 ? '' : 'ves'} hidden from players` : ''}.</p>
    <a class="btn ghost small" href="#/c/${cid}/rules/table">Optional rules, house rules and hidden shelves →</a>
  </div>`; })() : ''}

  <div class="card"><h2>Read aloud &amp; voice</h2>
    ${canSpeak ? `<div class="fields">
      <div class="field" style="grid-column:1/-1"><label for="ttsVoice">Voice</label><select id="ttsVoice" data-s="ttsVoice"></select></div>
      <div class="field"><label for="ttsRate">Speed: <span id="rate-val">${s.ttsRate}×</span></label><input id="ttsRate" data-s="ttsRate" type="range" min="0.6" max="1.6" step="0.1" value="${s.ttsRate}"></div>
      <div class="field"><label for="ttsPitch">Pitch: <span id="pitch-val">${s.ttsPitch}</span></label><input id="ttsPitch" data-s="ttsPitch" type="range" min="0.5" max="1.5" step="0.1" value="${s.ttsPitch}"></div>
    </div>
    <label class="row" style="font-family:inherit;color:var(--ink)"><input type="checkbox" data-s="autoRead" ${s.autoRead ? 'checked' : ''}> Read recaps and answers aloud automatically (otherwise only when you tap 🔊)</label>
    <button class="btn ghost small" id="test-voice" style="margin-top:8px">🔊 Test voice</button>` : '<p class="muted">This browser can’t read text aloud.</p>'}
    <p class="small muted" style="margin-top:10px">🎤 Asking questions out loud ${canRecognize ? 'uses this browser’s built-in speech recognition.' : 'uses your AssemblyAI key on this browser (it has no built-in speech recognition).'}</p>
  </div>

  <div class="card"><h2>Install on this device</h2>
    ${standalone ? '<p class="pill ok">Installed: you’re using the app version.</p>' : `
    <button class="btn gold ${installPrompt ? '' : 'hidden'}" id="install">⬇ Install ${esc(s.appName)}</button>
    <ul class="small">
      <li><strong>Android (Chrome):</strong> menu ⋮ → <em>Install app</em> (or <em>Add to Home screen</em>).</li>
      <li><strong>iPhone / iPad (Safari):</strong> Share button → <em>Add to Home Screen</em>.</li>
      <li><strong>Windows / Mac (Chrome or Edge):</strong> click the install icon at the right end of the address bar.</li>
    </ul>`}
    <p class="small muted">Your campaigns are saved on each device separately. To move one between phone and PC, export it below and import it on the other device.</p>
  </div>

  ${cid ? `<div class="card"><h2>This campaign</h2>
    <div class="field"><label for="c-name">Name</label><input id="c-name" value="${esc(state.campaign.name)}"></div>
    <div class="field"><label for="c-desc">Description</label><input id="c-desc" value="${esc(state.campaign.description || '')}"></div>
    ${divider()}
    <h3>Backup &amp; move between devices</h3>
    <label class="row" style="font-family:inherit;color:var(--ink)"><input type="checkbox" id="with-audio"> Include audio recordings (much bigger file)</label>
    <div class="row" style="margin-top:8px"><button class="btn" id="export">⬇ Export campaign file</button></div>
    <p class="small muted">Import the file from the Campaigns screen on the other device. Importing replaces that device’s copy of this campaign.</p>
    ${divider()}
    <button class="btn ghost small" id="delete-campaign">Delete this campaign…</button></div>` : ''}`;
}

export function bind(root, { cid, state, rerender }) {
  const save = async (patch) => { const next = await saveSettings(patch); applySettings(next); return next; };

  // Voices load asynchronously in some browsers.
  const fillVoices = () => {
    const sel = $('#ttsVoice', root);
    if (!sel) return;
    const vs = voices();
    sel.innerHTML = `<option value="">Device default</option>${vs.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === state.settings.ttsVoice ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}`;
  };
  fillVoices();
  onVoicesChanged(fillVoices);

  // Colors on the tags
  root.querySelectorAll('[data-pcolor]').forEach((i) => recolor(i.dataset.pcolor, i.value));
  function recolor(pid, color) {
    const t = $(`#tag-${pid}`, root);
    if (!t) return;
    import('../ui.js').then(({ textOn }) => { t.style.setProperty('--c', color); t.style.setProperty('--fg', textOn(color)); });
  }

  root.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.s) {
      const v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value.trim();
      await save({ [t.dataset.s]: v });
      if (t.dataset.s === 'nameDisplay') toast('Saved');
    } else if (t.id === 'rules-ed') {
      const r = await saveRules(cid, { edition: t.value });
      state.campaign.rules = r;
      toast(`This campaign now plays the ${EDITIONS[r.edition].name}`);
    } else if (t.dataset.pcolor) {
      const p = await db.get('players', t.dataset.pcolor);
      p.color = t.value; await db.put('players', p);
    } else if (t.id === 'c-name' || t.id === 'c-desc') {
      const c = await db.get('campaigns', cid);
      if (t.id === 'c-name' && t.value.trim()) c.name = t.value.trim();
      if (t.id === 'c-desc') c.description = t.value.trim();
      await db.put('campaigns', c); toast('Campaign updated');
    }
  });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'textSize') { $('#ts-val', root).textContent = `${t.value}%`; document.documentElement.style.setProperty('--scale', t.value / 100); }
    if (t.id === 'ttsRate') $('#rate-val', root).textContent = `${t.value}×`;
    if (t.id === 'ttsPitch') $('#pitch-val', root).textContent = t.value;
    if (t.dataset.pcolor) recolor(t.dataset.pcolor, t.value);
  });

  fillTilePreviews(root);

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pickTheme) {
      root.querySelectorAll('.theme-tile').forEach((t) => { const on = t === b; t.classList.toggle('sel', on); t.setAttribute('aria-pressed', on); });
      await save({ theme: b.dataset.pickTheme });
      toast(`${themeById(b.dataset.pickTheme).icon} ${themeById(b.dataset.pickTheme).name}`);
      return;
    }
    const s = await getSettings();
    if (b.id === 'test-claude') {
      b.disabled = true; b.textContent = 'Testing…';
      try { await claude.testKey(s); toast('Claude key works!'); } catch (err) { toast(err.message, 'err'); }
      b.disabled = false; b.textContent = 'Test';
    } else if (b.id === 'test-aai') {
      if (!s.assemblyKey) return toast('Paste the AssemblyAI key first.', 'err');
      b.disabled = true; b.textContent = 'Testing…';
      try { await aai.testKey(s.assemblyKey); toast('AssemblyAI key works!'); } catch (err) { toast(err.message, 'err'); }
      b.disabled = false; b.textContent = 'Test';
    } else if (b.id === 'test-voice') {
      speak('Well met, adventurers. When last we left our heroes, they stood before the gates of Emberfall.', s);
    } else if (b.id === 'install' && installPrompt) {
      installPrompt.prompt(); installPrompt = null; b.classList.add('hidden');
    } else if (b.id === 'reset-colors') {
      const players = (await db.by('players', 'campaignId', cid)).sort((a, x) => a.order - x.order);
      for (const [i, p] of players.entries()) { p.color = SPEAKER_PALETTE[i % SPEAKER_PALETTE.length]; await db.put('players', p); }
      rerender();
    } else if (b.id === 'export') {
      b.disabled = true;
      try {
        const bundle = await campaignBundle(cid, { includeAudio: $('#with-audio', root).checked });
        bundle.displaySettings = Object.fromEntries(DISPLAY_KEYS.map((k) => [k, s[k]]));
        const name = state.campaign.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'campaign';
        download(`${name}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(bundle));
        toast('Campaign file saved to your downloads');
      } catch (err) { toast(err.message, 'err'); }
      b.disabled = false;
    } else if (b.id === 'delete-campaign') {
      if (await confirmDialog(`Permanently delete “${state.campaign.name}” from this device, including every session, recording and character sheet? This cannot be undone. (Export it first if you want a backup.)`, 'Delete forever')) {
        await deleteCampaign(cid); toast('Campaign deleted'); location.hash = '#/';
      }
    }
  });
}

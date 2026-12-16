import { db, uid, newPlayer, importBundle, saveSettings } from '../db.js';
import { applySettings } from '../app.js';
import { esc, d20, divider, corners, fmtDate, toast } from '../ui.js';

export const key = 'campaigns';

export async function render({ state }) {
  const list = (await db.all('campaigns')).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  const counts = await Promise.all(list.map(async (c) => ({
    players: (await db.by('players', 'campaignId', c.id)).filter((p) => p.role !== 'dm').length,
    sessions: (await db.by('sessions', 'campaignId', c.id)).length,
  })));
  const needsKeys = !state.settings.claudeKey || !state.settings.assemblyKey;
  return `
  <div class="topbar"><h1>Your Campaigns</h1><a class="btn ghost small" href="#/settings">Settings</a></div>
  ${needsKeys ? `<div class="tip">First time here? Open <a href="#/settings">Settings</a> and paste in your two API keys so the app can turn recordings into transcripts and write recaps. The setup guide there walks you through it.</div>` : ''}
  <div class="grid cols-2">
    ${list.map((c, i) => `
      <a class="card framed" href="#/c/${c.id}/party" style="text-decoration:none;color:inherit">
        ${corners()}
        <h2>${esc(c.name)}</h2>
        <p class="muted fell">${esc(c.description || 'An untold tale…')}</p>
        <div class="row small muted"><span>👥 ${counts[i].players} players</span><span>📜 ${counts[i].sessions} sessions</span><span>Begun ${fmtDate(c.createdAt)}</span></div>
      </a>`).join('')}
    <a class="card framed join-promo" href="#/join" style="text-decoration:none;color:inherit">${corners()}
      <h3>📱 Join a table</h3>
      <p class="muted">Playing on your own phone? Join the game with the code on the host’s screen. Your phone becomes your microphone and your character sheet.</p>
      <span class="btn small">Join with a code</span></a>
    <div class="card">
      <h3>Begin a New Campaign</h3>
      <form id="new-campaign" class="stack">
        <div class="field"><label for="c-name">Campaign name</label><input id="c-name" required placeholder="The Lost Mine of Emberfall"></div>
        <div class="field"><label for="c-desc">Short description</label><input id="c-desc" placeholder="A ragtag party seeks the lost forge…"></div>
        <div class="field"><label for="c-n">Number of players (not counting the DM)</label><input id="c-n" type="number" min="1" max="9" value="6"></div>
        <button class="btn" type="submit">${d20(20)} Create campaign</button>
      </form>
      ${divider()}
      <label for="import-file">Or import a campaign file</label>
      <input id="import-file" type="file" accept=".json,application/json">
      <p class="small muted">Use this to move a campaign from your phone to your PC (or back). Export it from Settings on the other device first.</p>
    </div>
  </div>
  ${list.length ? '' : `<div class="empty">${d20(70)}<p class="fell">No tales yet. Create your first campaign to begin.</p></div>`}`;
}

export function bind(root) {
  root.querySelector('#new-campaign').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = root.querySelector('#c-name').value.trim();
    if (!name) return;
    const n = Math.max(1, Math.min(9, Number(root.querySelector('#c-n').value) || 6));
    const c = { id: uid(), name, description: root.querySelector('#c-desc').value.trim(), createdAt: Date.now(), updatedAt: Date.now() };
    await db.put('campaigns', c);
    const dm = newPlayer(c.id, 0, 'dm');
    await db.put('players', dm);
    for (let i = 1; i <= n; i++) await db.put('players', newPlayer(c.id, i));
    toast('Campaign created. Now fill in your party!');
    location.hash = `#/c/${c.id}/party`;
  });
  root.querySelector('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const bundle = JSON.parse(await file.text());
      const c = await importBundle(bundle);
      if (bundle.displaySettings) applySettings(await saveSettings(bundle.displaySettings));
      toast(`Imported “${c.name}”`);
      location.hash = `#/c/${c.id}/party`;
    } catch (err) {
      toast(err.message, 'err');
    }
  });
}

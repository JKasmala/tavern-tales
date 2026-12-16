import { db, newPlayer } from '../db.js';
import { esc, heart, divider, toast } from '../ui.js';

export const key = 'party';

const avatarHtml = (p) => (p.avatar?.startsWith('data:') ? `<img src="${p.avatar}" alt="">` : esc(p.avatar || '🛡️'));

export async function render({ cid, state }) {
  const players = (await db.by('players', 'campaignId', cid)).sort((a, b) => a.order - b.order);
  const dm = players.filter((p) => p.role === 'dm');
  const heroes = players.filter((p) => p.role !== 'dm');
  const card = (p) => `
    <a class="card member" href="#/c/${cid}/party/${p.id}" style="--c:${p.color}">
      <div class="avatar" style="--c:${p.color}">${avatarHtml(p)}</div>
      <div class="who">
        <div class="char">${esc(p.role === 'dm' ? 'Dungeon Master' : p.characterName || 'Unnamed hero')}</div>
        <div class="real">${esc(p.realName || 'Tap to add the player’s name')}</div>
        ${p.role === 'dm' ? '' : `<div class="mini-stats">
          <span>${esc([p.race, p.klass].filter(Boolean).join(' ') || 'Adventurer')} · Lv ${p.level}</span>
          <span>${heart()} ${p.hp}/${p.hpMax}</span><span>🛡 ${p.ac}</span>${p.conditions ? `<span>⚠️ ${esc(p.conditions)}</span>` : ''}</div>`}
      </div>
    </a>`;
  return `
  <div class="crumb">${esc(state.campaign.name)}</div>
  <div class="topbar"><h1>The Party</h1>
    <a class="ribbon" href="#/c/${cid}/recap" style="text-decoration:none">📜 Previously on…</a></div>
  <div class="grid cols-2">${dm.map(card).join('')}</div>
  ${divider()}
  <div class="grid cols-2">${heroes.map(card).join('')}</div>
  <div class="row"><button class="btn ghost" id="add-player">+ Add a player</button>
  <span class="small muted">Each person’s color is how you’ll tell them apart in transcripts. Change it on their sheet.</span></div>`;
}

export function bind(root, { cid, rerender }) {
  root.querySelector('#add-player').addEventListener('click', async () => {
    const players = await db.by('players', 'campaignId', cid);
    if (players.length >= 10) return toast('The app can tell apart at most 10 voices at one table.', 'err');
    const p = newPlayer(cid, Math.max(...players.map((x) => x.order), 0) + 1);
    await db.put('players', p);
    location.hash = `#/c/${cid}/party/${p.id}`;
  });
}

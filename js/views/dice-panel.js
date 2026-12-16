// The dice tray: a floating 🎲 button on every campaign screen that opens quick dice,
// a free-form roller and the shared game log. Rolls from the players' phones show up here too.
import { db } from '../db.js';
import { esc, d20, $, displayName } from '../ui.js';
import { rollAndLog, recentRolls, rollLine } from '../dice.js';

let campaignId = null;
let mounted = false;

export function mountDicePanel(cid) {
  campaignId = cid;
  let fab = $('#dice-fab');
  if (!cid) { fab?.classList.add('hidden'); $('#dice-panel')?.classList.remove('open'); return; }
  if (!mounted) build();
  $('#dice-fab').classList.remove('hidden');
  if ($('#dice-panel').classList.contains('open')) refresh();
}

function build() {
  mounted = true;
  const fab = document.createElement('button');
  fab.id = 'dice-fab';
  fab.className = 'dice-fab';
  fab.setAttribute('aria-label', 'Dice and game log');
  fab.innerHTML = d20(34);
  const panel = document.createElement('aside');
  panel.id = 'dice-panel';
  panel.className = 'dice-panel card';
  panel.setAttribute('aria-label', 'Dice tray');
  panel.innerHTML = `
    <div class="row between"><h2 style="margin:0">Dice</h2><button class="btn ghost small icon" data-close aria-label="Close dice">✕</button></div>
    <div class="field" style="margin:8px 0"><label for="dice-who">Who’s rolling?</label><select id="dice-who"></select></div>
    <div class="dice-quick">${[4, 6, 8, 10, 12, 20, 100].map((n) => `<button class="btn ghost small" data-die="${n}">d${n}</button>`).join('')}</div>
    <form class="row" id="dice-form" style="flex-wrap:nowrap;margin-top:8px">
      <input id="dice-expr" placeholder="e.g. 2d6+3" aria-label="Dice to roll" autocomplete="off">
      <button class="btn" type="submit">Roll</button></form>
    <div class="tabs" style="margin:8px 0 0" role="radiogroup" aria-label="Advantage">
      <button type="button" data-mode="normal" class="active">Normal</button><button type="button" data-mode="adv">Advantage</button><button type="button" data-mode="dis">Disadvantage</button></div>
    <h3 style="margin-top:14px">Game log</h3>
    <ol class="game-log" id="game-log"></ol>`;
  document.body.append(fab, panel);
  let mode = 'normal';

  fab.addEventListener('click', () => { panel.classList.toggle('open'); if (panel.classList.contains('open')) refresh(); });
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-close')) panel.classList.remove('open');
    else if (b.dataset.mode) { mode = b.dataset.mode; panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x === b)); }
    else if (b.dataset.die) doRoll(`1d${b.dataset.die}`, `d${b.dataset.die}`);
  });
  $('#dice-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#dice-expr').value.trim(); if (v) doRoll(v, ''); });

  async function doRoll(expr, label) {
    const whoId = $('#dice-who').value;
    const who = whoId ? await db.get('players', whoId) : null;
    try { await rollAndLog(campaignId, { who: who?.role === 'dm' ? null : who, whoName: who?.role === 'dm' ? 'Dungeon Master' : '', label, expr, mode }); }
    catch (err) { showRollCard({ whoName: 'Dice', total: '?', detail: err.message }); }
  }

  window.addEventListener('tt:roll', (e) => {
    if (e.detail.campaignId !== campaignId) return;
    showRollCard(e.detail);
    if (panel.classList.contains('open')) refresh();
  });
}

async function refresh() {
  if (!campaignId) return;
  const [players, rolls] = await Promise.all([db.by('players', 'campaignId', campaignId), recentRolls(campaignId, 40)]);
  const sel = $('#dice-who');
  const cur = sel.value;
  players.sort((a, b) => a.order - b.order);
  sel.innerHTML = players.map((p) => `<option value="${p.id}">${esc(p.role === 'dm' ? 'Dungeon Master' : displayName(p, 'character'))}</option>`).join('');
  if (cur) sel.value = cur;
  $('#game-log').innerHTML = rolls.length ? rolls.map(logItem).join('') : '<li class="muted small">No rolls yet. Roll from here, from a character sheet, or from a phone at the table.</li>';
}

export function logItem(r) {
  const when = new Date(r.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `<li style="--c:${esc(r.color || 'var(--gold)')}" class="${r.crit || ''}">
    <span class="total">${esc(r.total)}</span>
    <span class="what"><strong>${esc(r.whoName)}</strong>${r.label ? ` · ${esc(r.label)}` : ''}${r.mode === 'adv' ? ' <span class="pill">adv</span>' : r.mode === 'dis' ? ' <span class="pill">dis</span>' : ''}${r.source === 'phone' ? ' 📱' : ''}
      <span class="small muted">${esc(r.expr)} → ${esc(r.detail)} · ${when}</span></span></li>`;
}

// A short-lived card with the result, so the whole table sees it on the main screen.
let cardTimer;
export function showRollCard(r) {
  let c = $('#roll-card');
  if (!c) { c = document.createElement('div'); c.id = 'roll-card'; c.setAttribute('role', 'status'); document.body.append(c); }
  c.className = `roll-card ${r.crit || ''}`;
  c.style.setProperty('--c', r.color || 'var(--gold)');
  c.innerHTML = `${d20(44, 'roll-die')}<div><div class="small">${esc(r.whoName)}${r.label ? ` · ${esc(r.label)}` : ''}</div>
    <div class="roll-total">${esc(r.total)}${r.crit === 'nat20' ? ' <span class="small">Natural 20!</span>' : r.crit === 'nat1' ? ' <span class="small">Natural 1</span>' : ''}</div>
    <div class="small muted-light">${esc(r.detail || '')}</div></div>`;
  void c.offsetWidth;
  c.classList.add('show');
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => c.classList.remove('show'), 4500);
}

export { rollLine };

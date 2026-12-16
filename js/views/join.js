// The screen a player sees on their own phone after joining the table: the phone is a
// microphone for the recording, and it shows their character, dice and the combat order.
import { esc, toast, d20, heart, shield, $, $$, textOn } from '../ui.js';
import { ABILITIES, mod, withExtras } from '../db.js';
import { SKILLS, CONDITIONS, initBonus, saveBonus, skillBonus, hasCondition, profBonus } from '../rules.js';
import { roll, d20expr, signed } from '../dice.js';
import { TableClient } from '../table/client.js';
import { cleanCode } from '../table/peer.js';
import { logItem, showRollCard } from './dice-panel.js';
import { setTableRules, editionName } from '../table-rules.js';

export const key = 'join';

let client = null;
const ui = { campaign: '', roster: [], sheet: null, rolls: [], combat: null, status: {}, state: 'idle', message: '', rules: null };
let redraw = () => {};

function startClient(code) {
  if (client && client.code === code && !client.closed) return;
  client?.leave();
  Object.assign(ui, { campaign: '', roster: [], sheet: null, rolls: [], combat: null, status: {}, state: 'connecting', message: '' });
  client = new TableClient(code, {
    onState: (state, message) => { ui.state = state; ui.message = message || ''; redraw('state'); },
    onLevel: (l) => { const el = document.getElementById('my-level'); if (el) el.style.setProperty('--lvl', l.toFixed(2)); },
    onMessage: (msg) => {
      switch (msg.t) {
        case 'welcome':
          Object.assign(ui, { campaign: msg.campaign, roster: msg.roster, status: { recording: msg.recording, paused: msg.paused }, rules: msg.rules || null });
          if (msg.rules) setTableRules(msg.rules, msg.campaign);
          redraw('all'); break;
        case 'rules': ui.rules = msg.rules; setTableRules(msg.rules, ui.campaign); redraw('rules'); break;
        case 'roster': ui.roster = msg.roster; redraw('roster'); break;
        case 'claimed': ui.sheet = withExtras(msg.sheet); ui.rolls = msg.rolls || []; localStorage.setItem('tt-join', JSON.stringify({ code, playerId: msg.playerId })); redraw('all'); break;
        case 'claim-failed': client.playerId = null; toast(msg.message, 'err'); redraw('all'); break;
        case 'sheet': ui.sheet = withExtras(msg.sheet); redraw('sheet'); break;
        case 'roll': if (!ui.rolls.some((r) => r.id === msg.roll.id)) { ui.rolls.unshift(msg.roll); ui.rolls.length = Math.min(ui.rolls.length, 40); if (msg.roll.who !== ui.sheet?.id) showRollCard(msg.roll); } else { const i = ui.rolls.findIndex((r) => r.id === msg.roll.id); ui.rolls[i] = msg.roll; } redraw('log'); break;
        case 'combat': {
          const before = ui.combat?.currentId;
          ui.combat = msg.combat; redraw('combat');
          const cur = ui.combat?.order.find((c) => c.id === ui.combat.currentId);
          if (cur && before !== ui.combat.currentId && cur.playerId && cur.playerId === ui.sheet?.id) { toast('⚔️ It’s your turn!'); navigator.vibrate?.([120, 60, 120]); }
          break;
        }
        case 'status': ui.status = { recording: msg.recording, paused: msg.paused }; redraw('state'); break;
        case 'error': toast(msg.message, 'err'); break;
        default:
      }
    },
  });
  client.connect().catch((err) => { ui.state = 'failed'; ui.message = err.message; redraw('state'); });
}

export async function render({ code }) {
  document.body.classList.add('joining');
  const c = cleanCode(code || '');
  if (!c) {
    const last = JSON.parse(localStorage.getItem('tt-join') || 'null');
    return `
    <div class="topbar"><h1>Join the table</h1></div>
    <div class="card framed join-card">
      <p>Use your phone as your own microphone for the game, and keep your character sheet in your hand.</p>
      <form id="code-form" class="stack">
        <div class="field"><label for="code">Table code (on the host’s screen)</label>
          <input id="code" class="code-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" value="${esc(last?.code || '')}" required></div>
        <button class="btn" type="submit">Join</button>
      </form>
      ${window.isSecureContext ? '' : '<p class="warn-box small">This page wasn’t opened from a secure https:// link, so your phone’s microphone won’t work here. Open the app’s https:// link instead.</p>'}
      <p class="small muted">Tip: scan the QR code on the host’s screen with your camera to skip typing.</p>
      <a class="small" href="#/">← Back to my campaigns</a>
    </div>`;
  }
  return `<div id="join-root" data-code="${c}"></div>`;
}

function stateBar() {
  const s = ui.state;
  const rec = ui.status.recording ? (ui.status.paused ? '⏸ Recording paused' : '🔴 Recording') : 'Not recording yet';
  if (s === 'connected') return `<div class="join-status ok"><span>Connected to <strong>${esc(ui.campaign || 'the table')}</strong></span><span>${rec}</span></div>`;
  if (s === 'failed' || s === 'ended') return `<div class="join-status bad">${esc(ui.message || 'Could not connect.')} <a href="#/join">Try another code</a></div>`;
  return `<div class="join-status">${d20(18, 'loading-die')} ${esc(ui.message || 'Connecting to the table…')}</div>`;
}

function pickWho() {
  if (!ui.roster.length) return `<div class="card">${ui.state === 'connected' ? '<p class="muted">Waiting for the table…</p>' : ''}</div>`;
  return `<div class="card"><h2>Who are you?</h2>
    <p class="small muted">Pick yourself, then allow the microphone. Your phone hears you best, which tells the app who said what.</p>
    <div class="who-grid">${ui.roster.map((p) => `<button class="who-btn" data-claim="${p.id}" ${p.taken ? 'disabled' : ''} style="--c:${p.color};--fg:${textOn(p.color)}">
      <span class="av">${esc(p.avatar || (p.role === 'dm' ? '🧙' : '🛡️'))}</span>
      <span><strong>${esc(p.role === 'dm' ? 'Dungeon Master' : p.characterName || 'Unnamed hero')}</strong><br><span class="small">${esc(p.realName || '')}${p.taken ? ' · already joined' : ''}</span></span></button>`).join('')}</div></div>`;
}

function micCard() {
  const on = !!client?.stream;
  return `<div class="card mic-card ${client?.muted ? 'muted' : ''}">
    <div class="row between" style="flex-wrap:nowrap">
      <div class="mic-level" id="my-level" aria-hidden="true"><span>🎙️</span></div>
      <div style="flex:1">${on ? `<strong>${client.muted ? 'Microphone muted' : 'Your phone is a microphone'}</strong><div class="small muted">${client.muted ? 'Nothing you say is picked up.' : 'Keep this screen open and the phone in front of you.'}</div>`
        : '<strong>Microphone is off</strong><div class="small muted">Tap “Turn on” so the table can hear you.</div>'}</div>
      ${on ? `<button class="btn ${client.muted ? 'gold' : 'ghost'} small" id="mute">${client.muted ? 'Unmute' : 'Mute'}</button>` : '<button class="btn small" id="mic-on">Turn on</button>'}
    </div>
    ${/iPad|iPhone|iPod/.test(navigator.userAgent) ? '<p class="small muted" style="margin:6px 0 0">iPhone: the microphone stops if the screen locks or you switch apps. Come back to this screen and it reconnects.</p>' : ''}
  </div>`;
}

function sheetCard() {
  const p = ui.sheet;
  if (!p) return '';
  if (p.role === 'dm') return `<div class="card"><h2>Dungeon Master</h2><p class="muted">Your phone is your microphone. Roll behind the screen below; the results go to the game log.</p></div>`;
  const pct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.hpMax)) * 100));
  const d = p.deathSaves || { ok: 0, fail: 0 };
  const slots = Object.entries(p.slots || {}).filter(([, s]) => s.max);
  return `<div class="card framed" style="--c:${p.color}">
    <div class="row" style="flex-wrap:nowrap">
      <div class="avatar" style="--c:${p.color}">${p.avatar?.startsWith('data:') ? `<img src="${p.avatar}" alt="">` : esc(p.avatar || '🛡️')}</div>
      <div style="flex:1;min-width:0"><h2 style="margin:0">${esc(p.characterName || 'Unnamed hero')}</h2>
        <div class="small muted">${esc([p.race, p.klass].filter(Boolean).join(' ') || 'Adventurer')} · Level ${esc(p.level)} · Proficiency ${signed(profBonus(p.level))}</div></div>
      ${shield(p.ac)}
    </div>
    <div class="hp-box" style="margin-top:10px">
      <div class="row between"><span class="cinzel small">${heart()} Hit Points</span>${p.tempHp ? `<span class="small">+${esc(p.tempHp)} temp</span>` : ''}</div>
      <div class="hp-big"><strong>${esc(p.hp)}</strong> <span class="muted">/ ${esc(p.hpMax)}</span></div>
      <div class="hp-bar"><i style="width:${pct}%"></i></div>
      <div class="row" style="flex-wrap:nowrap">
        <input id="amt" type="number" inputmode="numeric" min="0" placeholder="Amount" aria-label="Amount" style="max-width:100px">
        <button class="btn small" data-op="damage">Damage</button><button class="btn gold small" data-op="heal">Heal</button><button class="btn ghost small" data-op="temp">Temp</button>
      </div>
      ${Number(p.hp) <= 0 ? `<div class="row" style="margin-top:8px"><span class="small cinzel">Death saves</span>
        ✓ ${[1, 2, 3].map((i) => `<button class="pip ok ${i <= d.ok ? 'used' : ''}" data-death="ok" data-n="${i}" aria-label="Success ${i}"></button>`).join('')}
        ✗ ${[1, 2, 3].map((i) => `<button class="pip fail ${i <= d.fail ? 'used' : ''}" data-death="fail" data-n="${i}" aria-label="Failure ${i}"></button>`).join('')}
        <button class="btn ghost small" data-roll="1d20" data-label="Death save">🎲 Roll</button></div>` : ''}
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn ghost small" data-roll="${d20expr(initBonus(p))}" data-label="Initiative">🎲 Initiative ${signed(initBonus(p))}</button>
      <label class="row inline-check"><input type="checkbox" id="insp" ${p.inspiration ? 'checked' : ''}> ✨ Inspiration</label>
    </div>
    <details style="margin-top:8px"><summary class="small">Conditions${p.conditions ? `: ${esc(p.conditions)}` : ''}</summary>
      <div class="cond-chips">${CONDITIONS.map((c) => `<button class="chip ${hasCondition(p, c) ? 'on' : ''}" data-cond="${c}">${c}</button>`).join('')}</div></details>
    ${slots.length ? `<h4>Spell slots</h4><div class="slots">${slots.map(([l, s]) => `<div class="slot"><div class="small cinzel">Level ${l}</div><div class="pips">${Array.from({ length: s.max }, (_, i) => `<button class="pip ${i < s.used ? 'used' : ''}" data-slot="${l}" data-n="${i + 1}" aria-label="Level ${l} slot ${i + 1}"></button>`).join('')}</div></div>`).join('')}</div>` : ''}
  </div>`;
}

function diceCard() {
  const p = ui.sheet;
  const isPc = p && p.role !== 'dm';
  const checks = isPc ? [
    ...ABILITIES.map((a) => [`${a} check`, d20expr(mod(p.abilities[a]))]),
    ...ABILITIES.map((a) => [`${a} save`, d20expr(saveBonus(p, a))]),
    ...SKILLS.map(([k, name]) => [name, d20expr(skillBonus(p, k))]),
  ] : [];
  return `<div class="card"><h2>Dice</h2>
    <div class="tabs" role="radiogroup" aria-label="Roll with"><button data-mode="normal" class="active">Normal</button><button data-mode="adv">Advantage</button><button data-mode="dis">Disadvantage</button></div>
    ${isPc ? `<div class="row" style="flex-wrap:nowrap"><select id="check" aria-label="Choose a check, save or skill">${checks.map(([l, e]) => `<option value="${esc(e)}" data-label="${esc(l)}">${esc(l)} (${esc(signed(Number(e.replace('1d20', '')) || 0))})</option>`).join('')}</select>
      <button class="btn" id="roll-check">Roll</button></div>` : ''}
    ${isPc && (p.attacks || []).some((a) => a.name) ? `<div class="stack" style="margin-top:8px">${p.attacks.filter((a) => a.name).map((a) => `<div class="row between"><span>${esc(a.name)}</span><span class="row">
      <button class="btn ghost small" data-roll="${esc(d20expr(parseInt(a.bonus, 10) || 0))}" data-label="${esc(a.name)} to hit">🎲 Hit ${esc(a.bonus || '')}</button>
      ${a.damage ? `<button class="btn ghost small" data-roll="${esc(a.damage)}" data-label="${esc(a.name)} damage">💥 ${esc(a.damage)}</button>` : ''}</span></div>`).join('')}</div>` : ''}
    <div class="dice-quick" style="margin-top:10px">${[4, 6, 8, 10, 12, 20, 100].map((n) => `<button class="btn ghost small" data-roll="1d${n}" data-label="d${n}">d${n}</button>`).join('')}</div>
    <form class="row" id="expr-form" style="flex-wrap:nowrap;margin-top:8px"><input id="expr" placeholder="e.g. 2d6+3" aria-label="Dice to roll" autocomplete="off"><button class="btn" type="submit">Roll</button></form>
  </div>`;
}

function combatCard() {
  const c = ui.combat;
  if (!c) return '';
  return `<div class="card"><div class="row between"><h2 style="margin:0">⚔️ ${esc(c.name || 'Combat')}</h2><span class="round-badge">Round ${esc(c.round)}</span></div>
    <ol class="init-list">${c.order.map((x) => `<li class="${x.id === c.currentId ? 'current' : ''} ${x.playerId && x.playerId === ui.sheet?.id ? 'me' : ''}" style="--c:${esc(x.color || '#6d4c41')}">
      <span class="init">${x.init ?? '–'}</span><span class="nm">${x.id === c.currentId ? '▶ ' : ''}${esc(x.name)}</span>
      <span class="small muted">${esc(x.status)}${x.conditions ? ` · ${esc(x.conditions)}` : ''}</span></li>`).join('')}</ol></div>`;
}

function logCard() {
  return `<div class="card"><h2>Game log</h2><ol class="game-log">${ui.rolls.length ? ui.rolls.map(logItem).join('') : '<li class="muted small">No rolls yet.</li>'}</ol></div>`;
}

export function bind(root, { code }) {
  const c = cleanCode(code || '');
  if (!c) {
    $('#code-form', root).addEventListener('submit', (e) => { e.preventDefault(); const v = cleanCode($('#code', root).value); if (v.length === 6) location.hash = `#/join/${v}`; else toast('The code has 6 letters and numbers.', 'err'); });
    return () => document.body.classList.remove('joining');
  }
  const jr = $('#join-root', root);
  let mode = 'normal';
  jr.innerHTML = `<div id="j-state"></div><div id="j-body"></div>`;

  redraw = (what = 'all') => {
    if (!jr.isConnected) return;
    $('#j-state', jr).innerHTML = stateBar();
    const body = $('#j-body', jr);
    if (!ui.sheet) { body.innerHTML = ui.state === 'connected' ? pickWho() : ''; return; }
    if (!body.querySelector('#j-sheet') || what === 'all') {
      body.innerHTML = `<div id="j-mic">${micCard()}</div><div id="j-combat">${combatCard()}</div><div id="j-sheet">${sheetCard()}</div><div id="j-dice">${diceCard()}</div><div id="j-rules">${rulesCard()}</div><div id="j-log">${logCard()}</div>
        <div class="row end"><button class="btn ghost small" id="leave">Leave the table</button></div>`;
      $$('[data-mode]', body).forEach((x) => x.classList.toggle('active', x.dataset.mode === mode));
      return;
    }
    const focused = document.activeElement;
    if (what === 'sheet' && !$('#j-sheet', body).contains(focused)) { $('#j-sheet', body).innerHTML = sheetCard(); }
    if (what === 'sheet' && !$('#j-dice', body).contains(focused)) { $('#j-dice', body).innerHTML = diceCard(); $$('[data-mode]', body).forEach((x) => x.classList.toggle('active', x.dataset.mode === mode)); }
    if (what === 'combat' || what === 'sheet') $('#j-combat', body).innerHTML = combatCard();
    if (what === 'log') $('#j-log', body).innerHTML = logCard();
    if (what === 'mic') $('#j-mic', body).innerHTML = micCard();
    if (what === 'rules') $('#j-rules', body).innerHTML = rulesCard();
  };
  startClient(c);
  redraw('all');

  const doRoll = (expr, label) => {
    let r;
    try { r = roll(expr, mode); } catch (err) { return toast(err.message, 'err'); }
    const p = ui.sheet;
    const entry = { ...r, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, label, at: Date.now(),
      who: p?.role === 'dm' ? null : p?.id, whoName: p?.role === 'dm' ? 'Dungeon Master' : (p?.characterName || p?.realName || 'Me'), color: p?.color || '', source: 'phone' };
    showRollCard(entry);
    ui.rolls.unshift(entry); redraw('log');
    if (!client.send({ t: 'roll', roll: entry })) toast('Not connected: this roll stayed on your phone.', 'err');
  };
  const op = (msg) => { if (!client.send({ t: 'op', ...msg })) toast('Not connected to the table right now.', 'err'); };

  jr.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.claim) {
      client.claim(b.dataset.claim);
      try { await client.startMic(); } catch (err) { toast(err.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow it in your browser settings, then tap Turn on.' : err.message, 'err'); }
      redraw('mic');
    } else if (b.id === 'mic-on') {
      try { await client.startMic(); redraw('mic'); } catch (err) { toast(err.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow it in your browser settings and try again.' : err.message, 'err'); }
    } else if (b.id === 'mute') { client.setMuted(!client.muted); redraw('mic'); }
    else if (b.id === 'leave') { client.leave(); client = null; localStorage.removeItem('tt-join'); location.hash = '#/join'; }
    else if (b.dataset.mode) { mode = b.dataset.mode; $$('[data-mode]', jr).forEach((x) => x.classList.toggle('active', x === b)); }
    else if (b.dataset.roll) doRoll(b.dataset.roll, b.dataset.label || '');
    else if (b.id === 'roll-check') { const sel = $('#check', jr); doRoll(sel.value, sel.selectedOptions[0].dataset.label); }
    else if (b.dataset.op) {
      const amt = Number($('#amt', jr).value);
      if (!amt && b.dataset.op !== 'temp') return toast('Type an amount first.', 'err');
      op({ op: b.dataset.op, amount: amt || 0 }); $('#amt', jr).value = ''; $('#amt', jr).blur();
    } else if (b.dataset.cond) op({ op: 'condition', name: b.dataset.cond });
    else if (b.dataset.death) { const cur = ui.sheet.deathSaves?.[b.dataset.death] || 0; const n = Number(b.dataset.n); op({ op: 'death', kind: b.dataset.death, amount: cur >= n ? n - 1 : n }); }
    else if (b.dataset.slot) { const cur = ui.sheet.slots?.[b.dataset.slot]?.used || 0; const n = Number(b.dataset.n); op({ op: 'slot', level: b.dataset.slot, amount: cur >= n ? n - 1 : n }); }
  });
  jr.addEventListener('change', (e) => { if (e.target.id === 'insp') op({ op: 'inspiration', on: e.target.checked }); });
  jr.addEventListener('submit', (e) => { if (e.target.id === 'expr-form') { e.preventDefault(); const v = $('#expr', jr).value.trim(); if (v) doRoll(v, ''); } });

  return () => { document.body.classList.remove('joining'); redraw = () => {}; };
}

// The rules library opens on this phone with the table's edition, table rules and hidden shelves.
function rulesCard() {
  return `<a class="card join-rules" href="#/rules"><span class="ico" aria-hidden="true">📖</span><span><strong>Rules library</strong>
    <span class="small muted">${ui.rules ? `${esc(editionName(ui.rules.edition))}${(ui.rules.house || '').trim() ? ', with house rules' : ''}. ` : ''}Spells, conditions, monsters and more.</span></span><span aria-hidden="true">›</span></a>`;
}

// Leaving the join screen for another part of the app keeps the connection; the
// "Leave the table" button ends it.
export const activeClient = () => client;

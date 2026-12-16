import { db, ABILITIES, mod, fmtMod, SPEAKER_PALETTE, withExtras } from '../db.js';
import { esc, corners, shield, heart, toast, confirmDialog, $, $$ } from '../ui.js';
import { history, historyList, wireHistory } from '../changes.js';
import { SKILLS, CONDITIONS, initBonus, profBonus, saveBonus, skillBonus, passive, damage, heal, longRest, hitDie, toggleCondition, hasCondition } from '../rules.js';
import { rollAndLog, roll, d20expr, signed } from '../dice.js';

export const key = 'sheet';

const AVATARS = ['🛡️', '⚔️', '🏹', '🪄', '🧙', '🗡️', '🐉', '🦉', '🐺', '🍺', '🔮', '🌿', '💀', '👑', '🎻', '🪓'];
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

const avatarHtml = (p) => (p.avatar?.startsWith('data:') ? `<img src="${p.avatar}" alt="">` : esc(p.avatar || '🛡️'));

function inp(p, f, label, type = 'text', extra = '') {
  return `<div class="field"><label for="f-${f}">${label}</label><input id="f-${f}" data-f="${f}" type="${type}" value="${esc(p[f] ?? '')}" ${extra}></div>`;
}

const rollBtn = (expr, label, text, cls = '') => `<button class="btn ghost small roll ${cls}" data-roll="${esc(expr)}" data-label="${esc(label)}" title="Roll ${esc(label)} (${esc(expr)})">${text}</button>`;

function listRows(kind, items) {
  if (kind === 'inventory')
    return items.map((it, i) => `<tr data-i="${i}">
      <td><input data-l="inventory" data-k="name" value="${esc(it.name)}" placeholder="Item" aria-label="Item name"></td>
      <td><span class="qty"><button class="btn ghost small icon" data-qty="-1" aria-label="Less">−</button><input data-l="inventory" data-k="qty" type="number" value="${esc(it.qty)}" aria-label="Quantity"><button class="btn ghost small icon" data-qty="1" aria-label="More">+</button></span></td>
      <td><input data-l="inventory" data-k="notes" value="${esc(it.notes)}" placeholder="Notes" aria-label="Notes"></td>
      <td><button class="btn ghost small icon" data-rm="inventory" aria-label="Remove item">✕</button></td></tr>`).join('');
  if (kind === 'attacks')
    return items.map((it, i) => `<tr data-i="${i}">
      <td><input data-l="attacks" data-k="name" value="${esc(it.name)}" placeholder="Longsword, Fire bolt…" aria-label="Attack name"></td>
      <td><input data-l="attacks" data-k="bonus" value="${esc(it.bonus)}" placeholder="+5" aria-label="To-hit bonus" style="max-width:70px"></td>
      <td><input data-l="attacks" data-k="damage" value="${esc(it.damage)}" placeholder="1d8+3" aria-label="Damage dice" style="max-width:110px"></td>
      <td class="nowrap">${rollBtn(d20expr(parseInt(it.bonus, 10) || 0), `${it.name || 'Attack'} to hit`, '🎲 Hit')}${it.damage ? rollBtn(it.damage, `${it.name || 'Attack'} damage`, '💥 Dmg') : ''}</td>
      <td><button class="btn ghost small icon" data-rm="attacks" aria-label="Remove attack">✕</button></td></tr>`).join('');
  return items.map((it, i) => `<tr data-i="${i}">
      <td><input data-l="spells" data-k="name" value="${esc(it.name)}" placeholder="Spell" aria-label="Spell name"></td>
      <td><input data-l="spells" data-k="level" value="${esc(it.level)}" placeholder="Cantrip / 1st…" aria-label="Spell level" style="max-width:110px"></td>
      <td><input data-l="spells" data-k="notes" value="${esc(it.notes)}" placeholder="Notes" aria-label="Notes"></td>
      <td><button class="btn ghost small icon" data-rm="spells" aria-label="Remove spell">✕</button></td></tr>`).join('');
}

function savesHtml(p) {
  return ABILITIES.map((a) => `<div class="check-row">
    <label class="dot-check"><input type="checkbox" data-save="${a}" ${p.saves?.[a] ? 'checked' : ''} aria-label="Proficient in ${a} saves"></label>
    <span class="cr-name">${a} save</span>${rollBtn(d20expr(saveBonus(p, a)), `${a} save`, signed(saveBonus(p, a)))}</div>`).join('');
}

function skillsHtml(p) {
  return SKILLS.map(([k, name, ab]) => {
    const rank = Number(p.skills?.[k] || 0);
    return `<div class="check-row">
      <button class="rank r${rank}" data-skill="${k}" aria-label="${name}: ${['not proficient', 'proficient', 'expertise'][rank]}. Tap to change." title="${['Not proficient', 'Proficient', 'Expertise'][rank]}"></button>
      <span class="cr-name">${name} <span class="muted small">${ab}</span></span>${rollBtn(d20expr(skillBonus(p, k)), name, signed(skillBonus(p, k)))}</div>`;
  }).join('');
}

function slotsHtml(p) {
  return `<div class="slots">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => {
    const s = p.slots?.[l] || { max: 0, used: 0 };
    return `<div class="slot ${s.max ? '' : 'empty'}"><div class="small cinzel">${ORD[l]}</div>
      <input type="number" min="0" max="9" data-slotmax="${l}" value="${s.max || 0}" aria-label="${ORD[l]} level slots">
      <div class="pips">${Array.from({ length: s.max || 0 }, (_, i) => `<button class="pip ${i < s.used ? 'used' : ''}" data-pip="${l}" data-n="${i + 1}" aria-label="${ORD[l]} slot ${i + 1}${i < s.used ? ' (used)' : ''}"></button>`).join('')}</div></div>`;
  }).join('')}</div>`;
}

function deathHtml(p) {
  const d = p.deathSaves || { ok: 0, fail: 0 };
  const pips = (kind, n) => [1, 2, 3].map((i) => `<button class="pip ${kind} ${i <= n ? 'used' : ''}" data-death="${kind}" data-n="${i}" aria-label="Death save ${kind === 'ok' ? 'success' : 'failure'} ${i}"></button>`).join('');
  return `<span class="small cinzel">Death saves</span> <span class="small muted">✓</span>${pips('ok', d.ok)} <span class="small muted">✗</span>${pips('fail', d.fail)}
    ${rollBtn('1d20', 'Death save', '🎲 Roll')}`;
}

function statsLine(p) {
  return `<span class="pill">Proficiency ${signed(profBonus(p.level))}</span>
    <span class="pill">Passive Perception ${passive(p, 'perception')}</span>
    <span class="pill">Passive Insight ${passive(p, 'insight')}</span>`;
}

export async function render({ cid, pid, state }) {
  const p = await db.get('players', pid);
  if (!p) throw new Error('That character could not be found.');
  withExtras(p);
  const isDm = p.role === 'dm';
  const pct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.hpMax)) * 100));
  const players = await db.by('players', 'campaignId', cid);
  const log = await history(cid, { playerId: pid });
  return `
  <div class="crumb"><a href="#/c/${cid}/party">← The Party</a> · ${esc(state.campaign.name)}</div>
  <div class="card framed" style="--c:${p.color}">
    ${corners()}
    <div class="sheet-head">
      <div class="avatar" id="avatar" style="--c:${p.color}">${avatarHtml(p)}</div>
      <div class="sheet-title">
        ${isDm ? '<h2>Dungeon Master</h2>' : `<label for="f-characterName">Character name</label><input class="big" id="f-characterName" data-f="characterName" value="${esc(p.characterName)}" placeholder="Character name">`}
        <div class="fields" style="margin-top:8px">
          ${inp(p, 'realName', 'Player’s real name')}
          ${isDm ? '' : inp(p, 'race', 'Race / Species') + inp(p, 'klass', 'Class') + inp(p, 'level', 'Level', 'number', 'min="1" max="30"')
            + inp(p, 'xp', 'Experience (XP)', 'number', 'min="0"') + inp(p, 'background', 'Background') + inp(p, 'alignment', 'Alignment')}
        </div>
      </div>
    </div>

    <details><summary class="small">Speaker color &amp; avatar</summary>
    <div class="row" style="margin:8px 0">
      <div class="swatches" role="radiogroup" aria-label="Speaker color">${SPEAKER_PALETTE.map((c) => `<button class="swatch ${c === p.color ? 'sel' : ''}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
      <input type="color" id="custom-color" value="${esc(p.color)}" aria-label="Custom color">
    </div>
    <div class="row">${AVATARS.map((a) => `<button class="btn ghost small icon" data-avatar="${a}" aria-label="Avatar ${a}">${a}</button>`).join('')}
      <label class="btn ghost small" style="margin:0">Upload picture<input type="file" id="avatar-file" accept="image/*" class="sr-only"></label></div>
    </details>
  </div>

  ${isDm ? '' : `
  <div class="card">
    <div class="vitals">
      ${shield(p.ac)}
      <div class="hp-box">
        <div class="row between"><span class="cinzel small">${heart()} Hit Points</span><span class="small muted">Temp HP <input data-f="tempHp" type="number" value="${p.tempHp ?? 0}" style="width:70px;min-height:32px;padding:3px 6px;display:inline-block" aria-label="Temporary HP"></span></div>
        <div class="row"><input class="hp-num" id="hp-num" data-f="hp" type="number" value="${p.hp}" aria-label="Current HP"><span class="muted">/ <input data-f="hpMax" type="number" value="${p.hpMax}" aria-label="Max HP" style="width:72px;min-height:32px;padding:3px 6px;display:inline-block"></span></div>
        <div class="hp-bar"><i id="hp-bar" style="width:${pct}%"></i></div>
        <div class="row" style="flex-wrap:nowrap">
          <input id="hp-amt" type="number" min="0" inputmode="numeric" placeholder="Amount" aria-label="Damage or healing amount" style="max-width:96px">
          <button class="btn small" data-hpop="damage">Damage</button><button class="btn gold small" data-hpop="heal">Heal</button>
        </div>
        <p class="small muted" style="margin:4px 0 0">Damage comes off temp HP first. Healing stops at max HP.</p>
        <div class="row" style="margin-top:6px" id="death">${deathHtml(p)}</div>
      </div>
      <div class="fields" style="flex:1;min-width:220px">
        ${inp(p, 'ac', 'Armor Class', 'number')}${inp(p, 'speed', 'Speed (ft)', 'number')}${inp(p, 'initiative', 'Initiative bonus', 'number')}${inp(p, 'gold', 'Gold (gp)', 'number')}${inp(p, 'hitDice', 'Hit dice', 'text', 'placeholder="e.g. 4d10"')}
        <div class="field"><label for="f-hitDiceUsed">Hit dice used</label><input id="f-hitDiceUsed" data-f="hitDiceUsed" type="number" min="0" value="${esc(p.hitDiceUsed || 0)}"></div>
      </div>
    </div>
    <div class="row" style="margin-top:10px">
      ${rollBtn(d20expr(initBonus(p)), 'Initiative', `🎲 Roll initiative ${signed(initBonus(p))}`, 'solid')}
      <label class="row inline-check"><input type="checkbox" id="inspiration" ${p.inspiration ? 'checked' : ''}> ✨ Inspiration</label>
      <button class="btn ghost small" id="short-rest" title="Spend a hit die and heal">☕ Short rest</button>
      <button class="btn ghost small" id="long-rest" title="Full HP, spell slots back, half your hit dice back">🌙 Long rest</button>
    </div>
    <div class="field" style="margin-top:10px"><label for="f-conditions">Conditions</label><input id="f-conditions" data-f="conditions" value="${esc(p.conditions || '')}" placeholder="e.g. Poisoned, Prone (separate with commas)">
      <div class="cond-chips" id="cond-chips">${condChips(p)}</div></div>
  </div>

  <div class="card">
    <div class="row between"><h3>Ability Scores</h3>
      <div class="tabs roll-mode" style="margin:0" role="radiogroup" aria-label="Roll with"><button data-rmode="normal" class="active">Normal</button><button data-rmode="adv">Advantage</button><button data-rmode="dis">Disadvantage</button></div></div>
    <p class="small muted" style="margin-top:0">Tap a modifier, save or skill to roll it. The result goes into the game log for everyone. <span id="stats-line">${statsLine(p)}</span></p>
    <div class="abilities">${ABILITIES.map((a) => `
      <div class="ability"><div class="name">${a}</div><button class="modv roll" id="mod-${a}" data-roll-ab="${a}" title="Roll a ${a} check">${fmtMod(mod(p.abilities[a]))}</button>
      <input type="number" data-ab="${a}" value="${p.abilities[a]}" min="1" max="30" aria-label="${a} score"></div>`).join('')}</div>
    <div class="grid cols-2" style="margin-top:14px">
      <div><h4>Saving throws</h4><div id="saves">${savesHtml(p)}</div></div>
      <div><h4>Skills</h4><div id="skills" class="skills">${skillsHtml(p)}</div>
        <p class="small muted">Tap the circle: empty = not proficient, half = proficient, full = expertise.</p></div>
    </div>
  </div>

  <div class="card">
    <div class="row between"><h3>Attacks</h3><button class="btn ghost small" data-add="attacks">+ Add attack</button></div>
    <table class="ledger"><thead><tr><th>Name</th><th>To hit</th><th>Damage</th><th></th><th></th></tr></thead><tbody id="attacks">${listRows('attacks', p.attacks)}</tbody></table>
  </div>

  <div class="card">
    <div class="row between"><h3>Inventory</h3><button class="btn ghost small" data-add="inventory">+ Add item</button></div>
    <table class="ledger"><thead><tr><th>Item</th><th>Qty</th><th>Notes</th><th></th></tr></thead><tbody id="inventory">${listRows('inventory', p.inventory)}</tbody></table>
  </div>

  <div class="card">
    <div class="row between"><h3>Spells &amp; Abilities</h3><button class="btn ghost small" data-add="spells">+ Add spell</button></div>
    <h4 style="margin-top:4px">Spell slots</h4>
    <p class="small muted" style="margin-top:0">Set how many slots of each level, then tap a gem to mark it used. A long rest restores them.</p>
    <div id="slots">${slotsHtml(p)}</div>
    <table class="ledger" style="margin-top:10px"><thead><tr><th>Name</th><th>Level</th><th>Notes</th><th></th></tr></thead><tbody id="spells">${listRows('spells', p.spells)}</tbody></table>
  </div>

  <div class="card"><div class="grid cols-2">
    <div class="field"><label for="f-proficiencies">Proficiencies &amp; languages</label><textarea id="f-proficiencies" data-f="proficiencies">${esc(p.proficiencies)}</textarea></div>
    <div class="field"><label for="f-features">Features &amp; traits</label><textarea id="f-features" data-f="features">${esc(p.features)}</textarea></div>
  </div></div>`}

  <div class="card"><div class="field"><label for="f-notes">Notes</label><textarea id="f-notes" data-f="notes">${esc(p.notes)}</textarea></div></div>
  ${isDm ? '' : `<div class="card"><h3>Change history</h3>
    <p class="small muted">Changes the app made from what was said at the table and from the combat tracker. Undo any that are wrong. Your own edits above are never undone.</p>
    <div id="history">${historyList(log, Object.fromEntries(players.map((x) => [x.id, x])), { showWho: false })}</div></div>`}
  <div class="row between"><span class="small muted" id="saved">Everything here can be changed at any time. Changes save automatically.</span>
    <button class="btn ghost small" id="delete">Remove from party</button></div>`;
}

function condChips(p) {
  return CONDITIONS.map((c) => `<button class="chip ${hasCondition(p, c) ? 'on' : ''}" data-cond="${c}" aria-pressed="${hasCondition(p, c)}">${c}</button>`).join('');
}

export function bind(root, { cid, pid, rerender }) {
  let p;
  let base; // the sheet as last saved, to tell your edits apart from automatic ones
  let timer;
  let rollMode = 'normal';
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const ready = db.get('players', pid).then((x) => { p = x && withExtras(x); base = clone(x || {}); });

  // Save only the parts you changed, so a live update arriving meanwhile is kept.
  let saving = Promise.resolve();
  const flush = () => (saving = saving.then(async () => {
    clearTimeout(timer); timer = null;
    if (!p) return;
    const fresh = await db.get('players', pid);
    if (!fresh) return;
    let dirty = false;
    for (const k of Object.keys(p)) if (JSON.stringify(p[k]) !== JSON.stringify(base[k])) { fresh[k] = p[k]; dirty = true; }
    if (dirty) {
      await db.put('players', fresh);
      // Tell the phones at the table (and other screens) about the hand edit.
      window.dispatchEvent(new CustomEvent('tt:player-changed', { detail: { playerId: pid, byHand: true, from: 'sheet' } }));
    }
    p = withExtras(fresh); base = clone(fresh);
    const el = $('#saved', root); if (el && dirty) el.textContent = 'Saved ✓';
  }));
  const save = () => { clearTimeout(timer); timer = setTimeout(flush, 300); };
  const num = (v) => (v === '' ? 0 : Number(v));
  const NUMERIC = ['level', 'hp', 'hpMax', 'tempHp', 'ac', 'speed', 'initiative', 'gold', 'xp', 'hitDiceUsed'];
  const setVal = (f, v) => { const el = $(`[data-f="${f}"]`, root); if (el && document.activeElement !== el) el.value = v; };
  const refreshHp = () => {
    setVal('hp', p.hp); setVal('tempHp', p.tempHp ?? 0);
    $('#hp-bar', root) && ($('#hp-bar', root).style.width = `${Math.max(0, Math.min(100, (p.hp / Math.max(1, p.hpMax)) * 100))}%`);
    const d = $('#death', root); if (d) d.innerHTML = deathHtml(p);
  };
  // Saves, skills and passive scores depend on abilities and level.
  const refreshDerived = () => {
    const focused = document.activeElement;
    for (const [id, fn] of [['saves', savesHtml], ['skills', skillsHtml], ['slots', slotsHtml], ['cond-chips', condChips], ['stats-line', statsLine]]) {
      const el = $(`#${id}`, root); if (el && !el.contains(focused)) el.innerHTML = fn(p);
    }
  };

  // An automatic change landed (live during play, a phone, or an Undo): show it without losing your place.
  async function refreshFromDb() {
    await flush();
    if (!p) return;
    const focused = document.activeElement;
    $$('[data-f]', root).forEach((el) => { if (el !== focused) el.value = p[el.dataset.f] ?? ''; });
    $$('[data-ab]', root).forEach((el) => { if (el !== focused) el.value = p.abilities[el.dataset.ab]; $(`#mod-${el.dataset.ab}`, root).textContent = fmtMod(mod(el.value)); });
    for (const list of ['inventory', 'spells', 'attacks']) { const tb = $(`#${list}`, root); if (tb && !tb.contains(focused)) tb.innerHTML = listRows(list, p[list]); }
    const insp = $('#inspiration', root); if (insp) insp.checked = !!p.inspiration;
    refreshHp(); refreshDerived();
    const h = $('#history', root);
    if (h) {
      const players = await db.by('players', 'campaignId', cid);
      h.innerHTML = historyList(await history(cid, { playerId: pid }), Object.fromEntries(players.map((x) => [x.id, x])), { showWho: false });
    }
  }
  const onChanged = (e) => { if (e.detail?.playerId === pid && e.detail?.from !== 'sheet') refreshFromDb(); };
  window.addEventListener('tt:player-changed', onChanged);
  wireHistory(root);

  const doRoll = async (expr, label) => {
    await flush();
    try { await rollAndLog(cid, { who: p, label, expr, mode: rollMode }); } catch (err) { toast(err.message, 'err'); }
  };

  root.addEventListener('input', async (e) => {
    await ready;
    const t = e.target;
    if (t.dataset.f) {
      p[t.dataset.f] = NUMERIC.includes(t.dataset.f) ? num(t.value) : t.value;
      if (['hpMax', 'hp', 'tempHp'].includes(t.dataset.f)) refreshHp();
      if (['level', 'conditions'].includes(t.dataset.f)) refreshDerived();
      save();
    } else if (t.dataset.ab) { p.abilities[t.dataset.ab] = num(t.value); $(`#mod-${t.dataset.ab}`, root).textContent = fmtMod(mod(t.value)); refreshDerived(); save(); }
    else if (t.dataset.l) {
      const i = Number(t.closest('tr').dataset.i);
      p[t.dataset.l][i][t.dataset.k] = t.dataset.k === 'qty' ? num(t.value) : t.value; save();
    } else if (t.dataset.slotmax) {
      const l = t.dataset.slotmax;
      const max = Math.max(0, Math.min(9, num(t.value)));
      p.slots = { ...p.slots, [l]: { max, used: Math.min(max, p.slots?.[l]?.used || 0) } };
      const box = t.closest('.slot');
      box.classList.toggle('empty', !max);
      box.querySelector('.pips').innerHTML = Array.from({ length: max }, (_, i) => `<button class="pip ${i < p.slots[l].used ? 'used' : ''}" data-pip="${l}" data-n="${i + 1}" aria-label="${ORD[l]} slot ${i + 1}"></button>`).join('');
      save();
    } else if (t.id === 'custom-color') { p.color = t.value; root.querySelector('.card').style.setProperty('--c', p.color); $('#avatar', root).style.setProperty('--c', p.color); save(); }
  });

  root.addEventListener('change', async (e) => {
    await ready;
    const t = e.target;
    if (t.dataset.save) { p.saves = { ...p.saves, [t.dataset.save]: t.checked }; refreshDerived(); save(); }
    else if (t.id === 'inspiration') { p.inspiration = t.checked; save(); }
    else if (t.dataset.l === 'attacks') {
      // Keep the Hit / Dmg buttons in step with the bonus and damage typed in.
      const tr = t.closest('tr');
      const it = p.attacks[Number(tr.dataset.i)];
      const tmp = document.createElement('tbody');
      tmp.innerHTML = listRows('attacks', [it]);
      tr.querySelector('td.nowrap').innerHTML = tmp.querySelector('td.nowrap').innerHTML;
    }
  });

  root.addEventListener('click', async (e) => {
    await ready;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.roll) doRoll(b.dataset.roll, b.dataset.label);
    else if (b.dataset.rollAb) doRoll(d20expr(mod(p.abilities[b.dataset.rollAb])), `${b.dataset.rollAb} check`);
    else if (b.dataset.rmode) { rollMode = b.dataset.rmode; $$('[data-rmode]', root).forEach((x) => x.classList.toggle('active', x === b)); }
    else if (b.dataset.hpop) {
      const amt = num($('#hp-amt', root).value);
      if (!amt) return toast('Type an amount first.', 'err');
      if (b.dataset.hpop === 'damage') damage(p, amt); else heal(p, amt);
      $('#hp-amt', root).value = '';
      refreshHp(); save();
    } else if (b.dataset.cond) {
      toggleCondition(p, b.dataset.cond); setVal('conditions', p.conditions); refreshDerived(); save();
    } else if (b.dataset.skill) {
      const k = b.dataset.skill;
      p.skills = { ...p.skills, [k]: ((Number(p.skills?.[k]) || 0) + 1) % 3 };
      refreshDerived(); save();
    } else if (b.dataset.pip) {
      const l = b.dataset.pip, n = Number(b.dataset.n);
      const s = { ...(p.slots[l] || { max: 0, used: 0 }) };
      s.used = s.used >= n ? n - 1 : n;
      p.slots = { ...p.slots, [l]: s };
      refreshDerived(); save();
    } else if (b.dataset.death) {
      const k = b.dataset.death, n = Number(b.dataset.n);
      const d = { ...(p.deathSaves || { ok: 0, fail: 0 }) };
      d[k] = d[k] >= n ? n - 1 : n;
      p.deathSaves = d; refreshHp(); save();
    } else if (b.id === 'short-rest') {
      const level = Math.max(1, Number(p.level) || 1);
      if ((Number(p.hitDiceUsed) || 0) >= level) return toast('No hit dice left. A long rest gets some back.', 'err');
      if (!(await confirmDialog(`Spend one hit die (d${hitDie(p)} ${signed(mod(p.abilities.CON))} CON) to heal?`, 'Spend a hit die'))) return;
      const r = roll(`1d${hitDie(p)}${mod(p.abilities.CON) ? signed(mod(p.abilities.CON)) : ''}`);
      const healed = Math.max(0, r.total);
      heal(p, healed); p.hitDiceUsed = (Number(p.hitDiceUsed) || 0) + 1;
      setVal('hitDiceUsed', p.hitDiceUsed); refreshHp(); await flush();
      toast(`Short rest: healed ${healed} HP (${r.detail})`);
    } else if (b.id === 'long-rest') {
      if (!(await confirmDialog('Take a long rest? HP goes back to full, temp HP goes away, spell slots come back and you regain half your hit dice.', 'Long rest'))) return;
      longRest(p); setVal('hitDiceUsed', p.hitDiceUsed); refreshHp(); refreshDerived(); await flush();
      toast('Long rest taken. Rested and ready.');
    } else if (b.dataset.color) {
      p.color = b.dataset.color; await flush(); rerender();
    } else if (b.dataset.avatar) {
      p.avatar = b.dataset.avatar; await flush(); $('#avatar', root).innerHTML = esc(p.avatar);
    } else if (b.dataset.add) {
      const blank = { inventory: { name: '', qty: 1, notes: '' }, spells: { name: '', level: '', notes: '' }, attacks: { name: '', bonus: '', damage: '', notes: '' } }[b.dataset.add];
      p[b.dataset.add] = [...(p[b.dataset.add] || []), blank];
      await flush();
      $(`#${b.dataset.add}`, root).innerHTML = listRows(b.dataset.add, p[b.dataset.add]);
      $(`#${b.dataset.add} tr:last-child input`, root)?.focus();
    } else if (b.dataset.rm) {
      p[b.dataset.rm].splice(Number(b.closest('tr').dataset.i), 1);
      await flush();
      $(`#${b.dataset.rm}`, root).innerHTML = listRows(b.dataset.rm, p[b.dataset.rm]);
    } else if (b.dataset.qty) {
      const i = Number(b.closest('tr').dataset.i);
      p.inventory[i].qty = Math.max(0, num(p.inventory[i].qty) + Number(b.dataset.qty));
      b.parentElement.querySelector('input').value = p.inventory[i].qty; save();
    } else if (b.id === 'delete') {
      if (await confirmDialog(`Remove ${p.characterName || p.realName || 'this player'} from the party? Their sheet will be deleted.`, 'Remove')) {
        p = null; clearTimeout(timer); await db.del('players', pid); toast('Removed from the party'); location.hash = `#/c/${cid}/party`;
      }
    }
  });

  $('#avatar-file', root).addEventListener('change', async (e) => {
    await ready;
    const file = e.target.files[0];
    if (!file) return;
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const s = Math.min(img.width, img.height);
    c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160);
    p.avatar = c.toDataURL('image/jpeg', 0.85);
    await flush();
    $('#avatar', root).innerHTML = `<img src="${p.avatar}" alt="">`;
  });

  return async () => { window.removeEventListener('tt:player-changed', onChanged); await flush(); };
}

// Combat tracker: initiative order, rounds and turns, hit points and conditions for the
// party and the monsters. Damage and conditions on a character go to their sheet through
// applyChange, so each one shows in the change history with an Undo.
import { db, uid } from '../db.js';
import { esc, toast, confirmDialog, heart, $, $$, corners, textOn } from '../ui.js';
import { applyChange } from '../changes.js';
import { roll, rollAndLog, signed } from '../dice.js';
import { CONDITIONS, damage, heal, toggleCondition, hasCondition, initBonus } from '../rules.js';

export const key = 'combat';

export async function activeEncounter(cid) {
  return (await db.by('encounters', 'campaignId', cid)).find((e) => e.active) || null;
}

// Sorted turn order: highest initiative first, ties go to the higher bonus.
export function order(enc) {
  return [...enc.combatants].sort((a, b) => (b.init ?? -99) - (a.init ?? -99) || (b.initBonus || 0) - (a.initBonus || 0) || a.name.localeCompare(b.name));
}

// What the phones at the table see: monsters' exact HP stays hidden.
export function publicCombat(enc, players) {
  if (!enc) return null;
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  return {
    name: enc.name, round: enc.round, currentId: enc.currentId,
    order: order(enc).map((c) => {
      const p = c.playerId && byId[c.playerId];
      const hp = p ? p.hp : c.hp, max = p ? p.hpMax : c.hpMax;
      return { id: c.id, playerId: c.playerId || null, name: p ? (p.characterName || p.realName) : c.name, init: c.init, color: p?.color || c.color || '',
        status: hp <= 0 ? 'Down' : max && hp <= max / 2 ? 'Bloodied' : 'Healthy', conditions: p ? p.conditions : c.conditions };
    }),
  };
}

const announce = () => window.dispatchEvent(new CustomEvent('tt:combat'));

export async function render({ cid, state }) {
  const enc = await activeEncounter(cid);
  const players = (await db.by('players', 'campaignId', cid)).filter((p) => p.role !== 'dm').sort((a, b) => a.order - b.order);
  if (!enc) {
    const past = (await db.by('encounters', 'campaignId', cid)).filter((e) => !e.active).sort((a, b) => b.createdAt - a.createdAt);
    return `
    <div class="crumb">${esc(state.campaign.name)}</div>
    <div class="topbar"><h1>Combat</h1></div>
    <div class="card framed">${corners()}
      <h2>Roll for initiative!</h2>
      <p>Track turn order, rounds, hit points and conditions for the party and the monsters. Damage you enter for a character goes straight onto their sheet (with an Undo), and the phones at the table show whose turn it is.</p>
      <div class="field"><label>Who’s in the fight?</label>
        <div class="present-list" style="justify-content:flex-start">${players.map((p) => `<label style="--c:${p.color}"><input type="checkbox" value="${p.id}" checked> ${esc(p.characterName || p.realName || 'Unnamed')}</label>`).join('')}</div></div>
      <div class="field" style="max-width:360px"><label for="enc-name">Name this fight (optional)</label><input id="enc-name" placeholder="Ambush at the old bridge"></div>
      <button class="btn" id="start">⚔️ Start combat</button>
    </div>
    ${past.length ? `<div class="card"><h3>Earlier fights</h3><ul>${past.slice(0, 10).map((e) => `<li>${esc(e.name || 'Combat')} · ${e.round} round${e.round === 1 ? '' : 's'} · ${new Date(e.createdAt).toLocaleDateString()}</li>`).join('')}</ul></div>` : ''}`;
  }
  return `
  <div class="crumb">${esc(state.campaign.name)}</div>
  <div class="topbar"><h1>${esc(enc.name || 'Combat')}</h1><span class="round-badge" id="round">Round ${enc.round}</span></div>
  <div class="card sticky-top">
    <div class="row between">
      <div class="row"><button class="btn ghost" id="prev" aria-label="Previous turn">◀ Back</button><button class="btn" id="next">Next turn ▶</button></div>
      <div class="row"><button class="btn gold small" id="roll-init">🎲 Roll initiative</button></div>
    </div>
    <p class="small muted" style="margin:8px 0 0">Initiative rolls for anyone without a number. Type a number in the box to use a roll made at the table.</p>
  </div>
  <div id="combatants"></div>
  <details class="card" id="add-box" ${enc.combatants.some((c) => c.kind === 'npc') ? '' : 'open'}><summary><h3 style="display:inline">+ Add monsters or NPCs</h3></summary>
    <form id="add-npc" class="fields" style="margin-top:10px">
      <div class="field"><label for="n-name">Name</label><input id="n-name" required placeholder="Goblin"></div>
      <div class="field"><label for="n-count">How many</label><input id="n-count" type="number" min="1" max="20" value="1"></div>
      <div class="field"><label for="n-hp">HP (number or dice)</label><input id="n-hp" placeholder="7 or 2d6"></div>
      <div class="field"><label for="n-ac">AC</label><input id="n-ac" type="number" placeholder="13"></div>
      <div class="field"><label for="n-init">Initiative bonus</label><input id="n-init" type="number" placeholder="+2"></div>
      <div class="field" style="align-self:end"><button class="btn" type="submit">Add</button></div>
    </form>
    <div class="row" style="margin-top:6px"><span class="small muted">Add a party member who joined late:</span>
      ${players.filter((p) => !enc.combatants.some((c) => c.playerId === p.id)).map((p) => `<button class="btn ghost small" data-add-pc="${p.id}">${esc(p.characterName || p.realName || 'Unnamed')}</button>`).join('') || '<span class="small muted">everyone’s in.</span>'}</div>
  </details>
  <div class="card"><h3>End the fight</h3>
    <div class="row"><div class="field" style="margin:0;max-width:220px"><label for="xp">XP to share (optional)</label><input id="xp" type="number" min="0" placeholder="e.g. 450"></div>
      <button class="btn" id="end" style="align-self:end">🏁 End combat</button></div>
    <p class="small muted">XP is split evenly between the party members in the fight and added to their sheets (with an Undo).</p></div>`;
}

function row(c, p, isCurrent) {
  const pc = !!p;
  const name = pc ? (p.characterName || p.realName || 'Unnamed') : c.name;
  const hp = pc ? p.hp : c.hp, max = pc ? p.hpMax : c.hpMax, temp = pc ? p.tempHp : c.tempHp;
  const ac = pc ? p.ac : c.ac;
  const conds = String((pc ? p.conditions : c.conditions) || '').split(',').map((x) => x.trim()).filter(Boolean);
  const color = pc ? p.color : c.color || '#6d4c41';
  const down = Number(hp) <= 0;
  const pct = max ? Math.max(0, Math.min(100, (hp / max) * 100)) : 0;
  return `<div class="card combatant ${isCurrent ? 'current' : ''} ${down ? 'down' : ''}" data-id="${c.id}" style="--c:${color}">
    <div class="row" style="flex-wrap:nowrap;align-items:flex-start">
      <input class="init" type="number" data-init value="${c.init ?? ''}" placeholder="–" aria-label="Initiative for ${esc(name)}">
      <div style="flex:1;min-width:0">
        <div class="row between"><div><strong class="cname">${isCurrent ? '▶ ' : ''}${esc(name)}</strong> ${pc ? `<span class="tag" style="--c:${color};--fg:${textOn(color)}">party</span>` : ''}
          <span class="small muted">🛡 ${esc(ac ?? '–')} · init ${signed(c.initBonus || 0)}</span></div>
          <button class="btn ghost small icon" data-remove aria-label="Remove ${esc(name)} from the fight">✕</button></div>
        <div class="row" style="gap:8px;margin-top:4px">
          <span class="hp-read">${heart()} <strong>${esc(hp ?? '?')}</strong>${max ? ` / ${esc(max)}` : ''}${temp ? ` <span class="small muted">+${esc(temp)} temp</span>` : ''}</span>
          ${max ? `<span class="hp-bar small-bar"><i style="width:${pct}%"></i></span>` : ''}
          ${down ? `<span class="pill warn">${pc ? 'Down: death saves' : 'Defeated'}</span>` : ''}
        </div>
        <div class="row" style="gap:6px;margin-top:6px;flex-wrap:nowrap">
          <input type="number" min="0" inputmode="numeric" data-amt placeholder="Amount" aria-label="Amount for ${esc(name)}" style="max-width:90px;min-height:36px">
          <button class="btn small" data-hit>Damage</button><button class="btn gold small" data-heal>Heal</button>
          <select data-cond aria-label="Add or remove a condition" style="max-width:150px;min-height:36px"><option value="">+ Condition</option>${CONDITIONS.map((x) => `<option>${x}</option>`).join('')}</select>
        </div>
        ${conds.length ? `<div class="cond-chips">${conds.map((x) => `<button class="chip on" data-uncond="${esc(x)}" title="Remove ${esc(x)}">${esc(x)} ✕</button>`).join('')}</div>` : ''}
      </div>
    </div></div>`;
}

export function bind(root, { cid, rerender }) {
  let enc;
  let players = [];
  const byId = () => Object.fromEntries(players.map((p) => [p.id, p]));
  const save = async () => { await db.put('encounters', enc); announce(); };
  const load = async () => {
    [enc, players] = await Promise.all([activeEncounter(cid), db.by('players', 'campaignId', cid)]);
  };
  const draw = () => {
    const el = $('#combatants', root);
    if (!el || !enc) return;
    const focused = document.activeElement;
    if (el.contains(focused) && focused.matches('input')) return; // don't wipe what someone's typing
    const ids = byId();
    const list = order(enc);
    el.innerHTML = list.length ? list.map((c) => row(c, c.playerId && ids[c.playerId], c.id === enc.currentId)).join('') : '<p class="muted">No one in the fight yet.</p>';
    const r = $('#round', root); if (r) r.textContent = `Round ${enc.round}`;
  };
  const ready = load().then(draw);

  const onPlayer = async () => { players = await db.by('players', 'campaignId', cid); draw(); };
  window.addEventListener('tt:player-changed', onPlayer);
  const onRemote = async () => { await load(); draw(); };
  window.addEventListener('tt:combat-remote', onRemote);

  const find = (el) => enc?.combatants.find((c) => c.id === el.closest('[data-id]')?.dataset.id);
  const nameOf = (c) => (c.playerId ? (byId()[c.playerId]?.characterName || 'Someone') : c.name);

  async function changeHp(c, amount, isHeal) {
    if (!amount) return toast('Type an amount first.', 'err');
    if (c.playerId) {
      await applyChange({ playerId: c.playerId, kind: 'hp', amount: isHeal ? amount : -amount, item: '', description: `${isHeal ? 'Healed' : 'Hit'} for ${amount} in ${enc.name || 'combat'}` }, { source: 'combat' });
      players = await db.by('players', 'campaignId', cid);
    } else {
      if (isHeal) heal(c, amount); else damage(c, amount);
      await save();
    }
    draw();
  }

  root.addEventListener('click', async (e) => {
    await ready;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'start') {
      const ids = $$('.present-list input:checked', root).map((i) => i.value);
      const ps = players.filter((p) => ids.includes(p.id));
      enc = { id: uid(), campaignId: cid, name: $('#enc-name', root).value.trim(), active: true, round: 1, currentId: null, createdAt: Date.now(),
        combatants: ps.map((p) => ({ id: uid(), kind: 'pc', playerId: p.id, name: p.characterName || p.realName, init: null, initBonus: initBonus(p) })) };
      await save(); rerender();
      return;
    }
    if (!enc) return;
    const c = find(b);
    if (b.id === 'roll-init') {
      for (const x of enc.combatants.filter((x) => x.init == null)) {
        if (x.playerId) {
          const p = byId()[x.playerId];
          x.initBonus = p ? initBonus(p) : 0;
          const r = await rollAndLog(cid, { who: p, label: 'Initiative', expr: `1d20${x.initBonus ? signed(x.initBonus) : ''}` });
          x.init = r.total;
        } else x.init = roll(`1d20${x.initBonus ? signed(x.initBonus) : ''}`).total;
      }
      if (!enc.currentId) enc.currentId = order(enc)[0]?.id || null;
      await save(); draw();
    } else if (b.id === 'next' || b.id === 'prev') {
      const list = order(enc);
      if (!list.length) return;
      let i = list.findIndex((x) => x.id === enc.currentId);
      if (i < 0) { enc.currentId = list[0].id; } else {
        i += b.id === 'next' ? 1 : -1;
        if (i >= list.length) { i = 0; enc.round++; toast(`Round ${enc.round}`); }
        if (i < 0) { i = list.length - 1; enc.round = Math.max(1, enc.round - 1); }
        enc.currentId = list[i].id;
      }
      await save(); draw();
      const cur = $('.combatant.current', root); cur?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (c && (b.hasAttribute('data-hit') || b.hasAttribute('data-heal'))) {
      const amt = Number(b.closest('.combatant').querySelector('[data-amt]').value);
      b.closest('.combatant').querySelector('[data-amt]').blur();
      await changeHp(c, amt, b.hasAttribute('data-heal'));
    } else if (c && b.dataset.uncond) {
      await setCondition(c, b.dataset.uncond, false);
    } else if (c && b.hasAttribute('data-remove')) {
      if (!(await confirmDialog(`Remove ${nameOf(c)} from the fight?`, 'Remove'))) return;
      if (enc.currentId === c.id) { const list = order(enc); const i = list.findIndex((x) => x.id === c.id); enc.currentId = list[(i + 1) % list.length]?.id === c.id ? null : list[(i + 1) % list.length]?.id; }
      enc.combatants = enc.combatants.filter((x) => x.id !== c.id);
      await save(); draw();
    } else if (b.dataset.addPc) {
      const p = byId()[b.dataset.addPc];
      enc.combatants.push({ id: uid(), kind: 'pc', playerId: p.id, name: p.characterName || p.realName, init: null, initBonus: initBonus(p) });
      await save(); rerender();
    } else if (b.id === 'end') {
      const xp = Math.max(0, Number($('#xp', root).value) || 0);
      const pcs = enc.combatants.filter((x) => x.playerId && byId()[x.playerId]);
      const each = pcs.length ? Math.floor(xp / pcs.length) : 0;
      if (!(await confirmDialog(`End this fight${each ? ` and give ${each} XP to each of the ${pcs.length} party members` : ''}?`, 'End combat'))) return;
      for (const x of pcs) if (each) await applyChange({ playerId: x.playerId, kind: 'xp', amount: each, item: '', description: `XP for ${enc.name || 'the fight'}` }, { source: 'combat' });
      enc.active = false; enc.endedAt = Date.now();
      await save();
      toast(each ? `Victory! ${each} XP each.` : 'Combat ended');
      rerender();
    }
  });

  async function setCondition(c, name, on) {
    if (c.playerId) {
      const p = byId()[c.playerId];
      if (hasCondition(p, name) === on) return;
      await applyChange({ playerId: c.playerId, kind: 'condition', item: name, amount: on ? 1 : -1, description: `${on ? 'Became' : 'No longer'} ${name.toLowerCase()} in ${enc.name || 'combat'}` }, { source: 'combat' });
      players = await db.by('players', 'campaignId', cid);
    } else { toggleCondition(c, name); await save(); }
    draw();
  }

  root.addEventListener('change', async (e) => {
    await ready;
    const t = e.target;
    const c = enc && find(t);
    if (!c) return;
    if (t.hasAttribute('data-init')) {
      c.init = t.value === '' ? null : Number(t.value);
      if (!enc.currentId) enc.currentId = order(enc)[0]?.id || null;
      t.blur(); await save(); draw();
    } else if (t.hasAttribute('data-cond') && t.value) {
      const name = t.value; t.value = '';
      const has = c.playerId ? hasCondition(byId()[c.playerId], name) : hasCondition(c, name);
      await setCondition(c, name, !has);
    }
  });

  $('#add-npc', root)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await ready;
    const name = $('#n-name', root).value.trim() || 'Monster';
    const count = Math.max(1, Math.min(20, Number($('#n-count', root).value) || 1));
    const hpText = $('#n-hp', root).value.trim();
    const colors = ['#6d4c41', '#455a64', '#827717', '#5d4037', '#37474f'];
    for (let i = 0; i < count; i++) {
      let hp = Number(hpText);
      if (hpText && Number.isNaN(hp)) { try { hp = Math.max(1, roll(hpText).total); } catch (err) { return toast(err.message, 'err'); } }
      enc.combatants.push({ id: uid(), kind: 'npc', name: count > 1 ? `${name} ${i + 1}` : name, init: null, initBonus: Number($('#n-init', root).value) || 0,
        hp: hp || 0, hpMax: hp || 0, tempHp: 0, ac: Number($('#n-ac', root).value) || null, conditions: '', color: colors[enc.combatants.length % colors.length] });
    }
    await save();
    $('#n-name', root).value = ''; $('#n-count', root).value = 1;
    $('#n-name', root).focus();
    draw();
    toast(`Added ${count > 1 ? `${count} × ${name}` : name}`);
  });

  return () => { window.removeEventListener('tt:player-changed', onPlayer); window.removeEventListener('tt:combat-remote', onRemote); };
}

// Applies sheet changes Claude heard at the table, keeps a history of each one,
// and can undo any of them later. Undo reverses only that change, so edits made
// by hand afterwards are kept.
import { db, uid } from './db.js';

export const CHANGE_KINDS = ['hp', 'temp_hp', 'max_hp', 'gold', 'xp', 'level', 'add_item', 'remove_item', 'add_spell', 'condition', 'note'];

// Changes are made one at a time, so live updates and the end-of-session pass
// never overwrite each other.
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));

const num = (v) => Number(v) || 0;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const conditionsOf = (p) => String(p.conditions || '').split(',').map((x) => x.trim()).filter(Boolean);

export function changeLabel(c) {
  const n = num(c.amount);
  const sign = (x) => `${x >= 0 ? '+' : ''}${x}`;
  switch (c.kind) {
    case 'hp': return `HP ${sign(n)}`;
    case 'temp_hp': return `Temp HP ${n}`;
    case 'max_hp': return `Max HP ${sign(n)}`;
    case 'gold': return `Gold ${sign(n)} gp`;
    case 'xp': return `XP ${sign(n)}`;
    case 'level': return `Level → ${n}`;
    case 'add_item': return `+ ${c.item}${n > 1 ? ` ×${n}` : ''}`;
    case 'remove_item': return `− ${c.item}${n > 1 ? ` ×${n}` : ''}`;
    case 'add_spell': return `New spell/ability: ${c.item}`;
    case 'condition': return n < 0 ? `No longer ${c.item}` : `Now ${c.item}`;
    default: return 'Note added';
  }
}

function changed(playerId) {
  window.dispatchEvent(new CustomEvent('tt:player-changed', { detail: { playerId } }));
}

// Make the change on the sheet. Returns what actually happened (for undo), or null if nothing changed.
function perform(p, c) {
  const n = num(c.amount);
  switch (c.kind) {
    case 'hp': {
      // Damage comes off temporary HP first.
      const before = num(p.hp), tempBefore = num(p.tempHp);
      const fromTemp = n < 0 ? Math.min(tempBefore, -n) : 0;
      if (fromTemp) p.tempHp = tempBefore - fromTemp;
      p.hp = Math.max(0, Math.min(num(p.hpMax) || before + Math.max(0, n), before + n + fromTemp));
      if (p.hp === before && !fromTemp) return null;
      return { field: 'hp', delta: p.hp - before, tempDelta: -fromTemp };
    }
    case 'temp_hp': {
      const before = num(p.tempHp);
      p.tempHp = Math.max(0, n);
      return p.tempHp === before ? null : { field: 'tempHp', delta: p.tempHp - before };
    }
    case 'max_hp': case 'gold': case 'xp': {
      const field = { max_hp: 'hpMax', gold: 'gold', xp: 'xp' }[c.kind];
      const before = num(p[field]);
      p[field] = Math.max(0, before + n);
      return p[field] === before ? null : { field, delta: p[field] - before };
    }
    case 'level': {
      if (n < 1 || n > 30 || n === num(p.level)) return null;
      const before = num(p.level);
      p.level = n;
      return { before, after: n };
    }
    case 'add_item': {
      if (!c.item) return null;
      const qty = Math.max(1, Math.abs(n) || 1);
      const it = p.inventory.find((i) => same(i.name, c.item));
      if (it) it.qty = num(it.qty) + qty; else p.inventory.push({ name: c.item, qty, notes: '' });
      return { item: it ? it.name : c.item, qty };
    }
    case 'remove_item': {
      const it = p.inventory.find((i) => same(i.name, c.item));
      if (!it) return null;
      const qty = Math.min(num(it.qty) || 1, Math.max(1, Math.abs(n) || 1));
      it.qty = num(it.qty) - qty;
      if (it.qty <= 0) p.inventory.splice(p.inventory.indexOf(it), 1);
      return { item: it.name, qty, notes: it.notes || '' };
    }
    case 'add_spell': {
      if (!c.item || p.spells.some((s) => same(s.name, c.item))) return null;
      p.spells.push({ name: c.item, level: '', notes: '' });
      return { item: c.item };
    }
    case 'condition': {
      if (!c.item) return null;
      const list = conditionsOf(p);
      const has = list.some((x) => same(x, c.item));
      if (n < 0) { if (!has) return null; p.conditions = list.filter((x) => !same(x, c.item)).join(', '); return { item: c.item, removed: true }; }
      if (has) return null;
      p.conditions = [...list, c.item].join(', ');
      return { item: c.item, removed: false };
    }
    default: {
      const line = `• ${c.description}`;
      p.notes = `${p.notes ? `${p.notes}\n` : ''}${line}`;
      return { line };
    }
  }
}

function reverse(p, e) {
  const fx = e.effect;
  switch (e.kind) {
    case 'hp': case 'temp_hp': case 'max_hp': case 'gold': case 'xp': {
      p[fx.field] = Math.max(0, num(p[fx.field]) - fx.delta);
      if (fx.field === 'hp' && num(p.hpMax)) p.hp = Math.min(p.hp, num(p.hpMax));
      if (fx.tempDelta) p.tempHp = Math.max(0, num(p.tempHp) - fx.tempDelta);
      break;
    }
    case 'level': if (num(p.level) === fx.after) p.level = fx.before; break;
    case 'add_item': {
      const it = p.inventory.find((i) => same(i.name, fx.item));
      if (it) { it.qty = num(it.qty) - fx.qty; if (it.qty <= 0) p.inventory.splice(p.inventory.indexOf(it), 1); }
      break;
    }
    case 'remove_item': {
      const it = p.inventory.find((i) => same(i.name, fx.item));
      if (it) it.qty = num(it.qty) + fx.qty; else p.inventory.push({ name: fx.item, qty: fx.qty, notes: fx.notes });
      break;
    }
    case 'add_spell': p.spells = p.spells.filter((s) => !same(s.name, fx.item)); break;
    case 'condition': {
      const list = conditionsOf(p).filter((x) => !same(x, fx.item));
      p.conditions = (fx.removed ? [...list, fx.item] : list).join(', ');
      break;
    }
    default: p.notes = String(p.notes || '').split('\n').filter((l) => l !== fx.line).join('\n');
  }
}

// c: { playerId, kind, item, amount, description }; meta: { source: 'live' | 'summary', sessionId }
export function applyChange(c, meta = {}) {
  return serial(async () => {
    const p = await db.get('players', c.playerId);
    if (!p) return null;
    const effect = perform(p, c);
    if (!effect) return null;
    await db.put('players', p);
    const entry = {
      id: uid(), campaignId: p.campaignId, playerId: p.id, sessionId: meta.sessionId || null,
      source: meta.source || 'summary', at: Date.now(),
      kind: c.kind, item: c.item || '', amount: num(c.amount), description: c.description || '', effect, undone: false,
    };
    await db.put('changelog', entry);
    changed(p.id);
    return entry;
  });
}

export function undoChange(entryId) {
  return serial(async () => {
    const e = await db.get('changelog', entryId);
    if (!e || e.undone) return e;
    const p = await db.get('players', e.playerId);
    if (p) { reverse(p, e); await db.put('players', p); }
    e.undone = true; e.undoneAt = Date.now();
    await db.put('changelog', e);
    changed(e.playerId);
    return e;
  });
}

export function redoChange(entryId) {
  return serial(async () => {
    const e = await db.get('changelog', entryId);
    if (!e || !e.undone) return e;
    const p = await db.get('players', e.playerId);
    if (!p) return e;
    const effect = perform(p, e);
    if (effect) { await db.put('players', p); e.effect = effect; }
    e.undone = false;
    await db.put('changelog', e);
    changed(e.playerId);
    return e;
  });
}

export async function history(campaignId, { playerId, sessionId } = {}) {
  return (await db.by('changelog', 'campaignId', campaignId))
    .filter((e) => (!playerId || e.playerId === playerId) && (!sessionId || e.sessionId === sessionId))
    .sort((a, b) => b.at - a.at);
}

// One list item per change, with Undo / Redo. Wire clicks with wireHistory().
export function historyList(entries, byId, { showWho = true } = {}) {
  if (!entries.length) return '<p class="muted small">No automatic changes yet.</p>';
  const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `<ul class="changelog">${entries.map((e) => {
    const p = byId[e.playerId];
    return `<li class="${e.undone ? 'undone' : ''}" data-entry="${e.id}" style="--c:${p?.color || '#888'}">
      <div class="desc">${showWho && p ? `<strong>${escape(p.characterName || p.realName || 'Someone')}</strong> · ` : ''}<span class="lbl">${escape(changeLabel(e))}</span>
        <div class="small muted">${escape(e.description)} · ${{ live: '🎙️ heard live', combat: '⚔️ combat tracker', phone: '📱 from a phone' }[e.source] || '📜 from summary'} · ${when(e.at)}${e.undone ? ' · <em>undone</em>' : ''}</div></div>
      <button class="btn ghost small" data-${e.undone ? 'redo' : 'undo'}="${e.id}">${e.undone ? 'Redo' : 'Undo'}</button></li>`;
  }).join('')}</ul>`;
}

function escape(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function wireHistory(root, after) {
  root.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-undo], button[data-redo]');
    if (!b) return;
    b.disabled = true;
    if (b.dataset.undo) await undoChange(b.dataset.undo); else await redoChange(b.dataset.redo);
    after?.();
  });
}

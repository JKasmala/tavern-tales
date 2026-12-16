// Dice: parse "2d6+3", roll with advantage or disadvantage, and keep a shared game log.
// Every roll is saved to the campaign's log and announced with a `tt:roll` event,
// which the dice panel, the phones at the table and the combat tracker listen to.
import { db, uid } from './db.js';

let activeSessionId = null; // rolls made while recording are tied to that session
export const setRollSession = (id) => { activeSessionId = id; };

const rand = (sides) => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] % sides) + 1;
};

// "d20+5", "2d6 + 1d4 - 1", "4d6kh3" (keep highest 3). Returns null when it can't be read.
export function parse(expr) {
  const clean = String(expr || '').toLowerCase().replace(/\s+/g, '');
  if (!clean || !/^[+-]?(\d*d\d+(k[hl]\d+)?|\d+)([+-](\d*d\d+(k[hl]\d+)?|\d+))*$/.test(clean)) return null;
  const terms = [];
  for (const m of clean.matchAll(/([+-]?)(?:(\d*)d(\d+)(?:k([hl])(\d+))?|(\d+))/g)) {
    const sign = m[1] === '-' ? -1 : 1;
    if (m[3]) {
      const count = Math.min(100, Number(m[2] || 1));
      const sides = Math.min(1000, Number(m[3]));
      if (!count || sides < 2) return null;
      terms.push({ sign, count, sides, keep: m[4] ? { hl: m[4], n: Number(m[5]) } : null });
    } else terms.push({ sign, flat: Number(m[6]) });
  }
  return terms;
}

// mode: 'normal' | 'adv' | 'dis' (applies to a single d20 in the roll)
export function roll(expr, mode = 'normal') {
  const terms = parse(expr);
  if (!terms) throw new Error(`“${expr}” isn’t a dice roll the app understands. Try something like 1d20+5 or 2d6+3.`);
  let total = 0, nat = null;
  const parts = [];
  let advUsed = false;
  for (const t of terms) {
    if (t.flat != null) { total += t.sign * t.flat; parts.push(`${t.sign < 0 ? '−' : '+'} ${t.flat}`); continue; }
    let values = Array.from({ length: t.count }, () => rand(t.sides));
    let dropped = [];
    if (t.sides === 20 && t.count === 1 && mode !== 'normal' && !advUsed) {
      advUsed = true;
      const other = rand(20);
      const keep = mode === 'adv' ? Math.max(values[0], other) : Math.min(values[0], other);
      dropped = [keep === values[0] ? other : values[0]];
      values = [keep];
    } else if (t.keep) {
      const sorted = [...values].sort((a, b) => (t.keep.hl === 'h' ? b - a : a - b));
      const kept = sorted.slice(0, t.keep.n);
      dropped = sorted.slice(t.keep.n);
      values = kept;
    }
    const sum = values.reduce((a, b) => a + b, 0);
    total += t.sign * sum;
    if (t.sides === 20 && t.count === 1 && nat == null) nat = values[0];
    parts.push(`${t.sign < 0 ? '−' : parts.length ? '+' : ''} ${t.count}d${t.sides} [${values.join(', ')}${dropped.length ? ` · dropped ${dropped.join(', ')}` : ''}]`.trim());
  }
  return {
    expr: String(expr).replace(/\s+/g, ''), mode, total,
    detail: parts.join(' ').replace(/^\+ /, ''),
    crit: nat === 20 ? 'nat20' : nat === 1 ? 'nat1' : null,
  };
}

export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
export const d20expr = (bonus) => `1d20${Number(bonus) ? signed(Number(bonus)) : ''}`;

// Roll and add it to the campaign's game log. who: a player (or null for "the DM / someone").
export async function rollAndLog(campaignId, { who = null, whoName = '', label = '', expr, mode = 'normal', source = 'app' }) {
  const r = roll(expr, mode);
  return logRoll(campaignId, { ...r, who: who?.id || null, whoName: whoName || (who ? (who.characterName || who.realName || 'Someone') : 'Dungeon Master'), color: who?.color || '', label, source });
}

// Save a roll made elsewhere (for example on a player's phone).
export async function logRoll(campaignId, r) {
  const entry = {
    id: r.id || uid(), campaignId, sessionId: activeSessionId, at: r.at || Date.now(),
    who: r.who || null, whoName: r.whoName || 'Someone', color: r.color || '', label: r.label || '',
    expr: r.expr, mode: r.mode || 'normal', total: r.total, detail: r.detail || '', crit: r.crit || null, source: r.source || 'app',
  };
  await db.put('rolls', entry);
  window.dispatchEvent(new CustomEvent('tt:roll', { detail: entry }));
  return entry;
}

export async function recentRolls(campaignId, limit = 50) {
  return (await db.by('rolls', 'campaignId', campaignId)).sort((a, b) => b.at - a.at).slice(0, limit);
}

export function rollLine(r) {
  const mode = r.mode === 'adv' ? ' (advantage)' : r.mode === 'dis' ? ' (disadvantage)' : '';
  return `${r.whoName}${r.label ? ` · ${r.label}` : ''}: ${r.total}${r.crit === 'nat20' ? ' — natural 20!' : r.crit === 'nat1' ? ' — natural 1' : ''}${mode}`;
}

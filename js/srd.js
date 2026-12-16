// The rules library, in two editions:
//   2024: SRD 5.2.1, prepared by tools/build_srd.py into data/srd/*.json
//   2014: SRD 5.1, prepared by tools/build_srd14.py into data/srd14/*.json
// Files load on first use; the service worker keeps a copy so the library works offline.
import { EDITIONS } from './table-rules.js';

export const CATS = [
  { id: 'rules', name: 'How to Play', icon: '📖', blurb: 'Checks, combat, resting, travel, creating a character' },
  { id: 'glossary', name: 'Rules Glossary', icon: '🔤', blurb: 'Every game term, A to Z' },
  { id: 'conditions', name: 'Conditions', icon: '🌀', blurb: 'Grappled, Prone, Stunned and the rest' },
  { id: 'classes', name: 'Classes', icon: '⚔️', blurb: 'Features by level, subclasses, spell lists' },
  { id: 'species', name: 'Species', icon: '🧝', blurb: 'Traits for each people' },
  { id: 'backgrounds', name: 'Backgrounds', icon: '📜', blurb: 'Where your hero came from' },
  { id: 'feats', name: 'Feats', icon: '⭐', blurb: 'Origin, general, fighting style, epic boons' },
  { id: 'spells', name: 'Spells', icon: '✨', blurb: 'Filter by level, class and school' },
  { id: 'equipment', name: 'Equipment', icon: '🎒', blurb: 'Weapons, armor, gear, tools, poisons' },
  { id: 'magic-items', name: 'Magic Items', icon: '💎', blurb: 'Treasure from common to artifact' },
  { id: 'monsters', name: 'Monsters', icon: '🐉', blurb: 'Stat blocks by challenge rating' },
];
// The 2014 reference has no rules glossary, calls species "races", and has one background and one feat.
const CATS_2014 = CATS.filter((c) => c.id !== 'glossary').map((c) => ({
  ...c,
  ...(c.id === 'rules' ? { blurb: 'Combat, ability checks, adventuring, resting, spellcasting' } : {}),
  ...(c.id === 'species' ? { name: 'Races', blurb: 'Traits for each race and subrace' } : {}),
  ...(c.id === 'feats' ? { blurb: 'The one feat in this reference' } : {}),
  ...(c.id === 'backgrounds' ? { blurb: 'The one background in this reference' } : {}),
  ...(c.id === 'classes' ? { blurb: 'Features by level, one subclass each, spell lists' } : {}),
}));
export const catsFor = (ed) => (String(ed) === '2014' ? CATS_2014 : CATS);
export const catById = (id, ed = '2024') => catsFor(ed).find((c) => c.id === id);

const cache = new Map();

export function loadCat(id, ed = '2024') {
  const key = `${ed}/${id}`;
  if (!cache.has(key)) {
    const dir = (EDITIONS[ed] || EDITIONS[2024]).dir;
    cache.set(key, fetch(`${dir}/${id}.json`).then((r) => {
      if (!r.ok) throw new Error(`Couldn’t load the ${catById(id, ed)?.name || id} library (${r.status}).`);
      return r.json();
    }).then((list) => {
      list.forEach((e, i) => { e.cat = id; e.i = i; e.ed = ed; });
      return list;
    }).catch((err) => { cache.delete(key); throw err; }));
  }
  return cache.get(key);
}

export const loadAll = (ed = '2024') => Promise.all(catsFor(ed).map((c) => loadCat(c.id, ed)));

export const plainText = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

// Search: names first, then section headings inside entries, then the full text.
const indexes = new Map();
export function buildIndex(ed = '2024') {
  if (!indexes.has(ed)) {
    indexes.set(ed, loadAll(ed).then((lists) => {
      const index = [];
      for (const list of lists) {
        for (const e of list) {
          index.push({ e, name: fold(e.n), sub: fold(e.s || ''), text: null });
          for (const [anchor, name] of e.a || []) index.push({ e, anchor, aname: name, name: fold(name), sub: '', text: '', isAnchor: true });
        }
      }
      return index;
    }).catch((err) => { indexes.delete(ed); throw err; }));
  }
  return indexes.get(ed);
}

export const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'");

export function search(idx, query, { limit = 80, skip = null } = {}) {
  const q = fold(query.trim());
  if (!q) return [];
  // Loose word endings, so "grapple" finds Grappling and "spells" finds Spell.
  const terms = q.split(/\s+/).filter(Boolean).map((t) => (t.length > 4 ? t.replace(/(es|e|s)$/, '') : t));
  const out = [];
  for (const it of idx) {
    if (skip?.has(it.e.cat)) continue;
    let score = 0;
    if (it.name === q) score = 100;
    else if (it.name.startsWith(q)) score = 80;
    else if (terms.every((t) => it.name.includes(t))) score = new RegExp(`\\b${escRe(terms[0])}`).test(it.name) ? 65 : 55;
    else if (!it.isAnchor && terms.every((t) => it.sub.includes(t))) score = 35;
    else if (!it.isAnchor && q.length >= 3) {
      if (it.text == null) it.text = fold(plainText(it.e.h));
      if (terms.every((t) => it.text.includes(t))) score = 15;
    }
    if (!score) continue;
    if (it.isAnchor) score -= 12;
    out.push({ ...it, score });
  }
  out.sort((a, b) => b.score - a.score || a.e.n.length - b.e.n.length || a.e.n.localeCompare(b.e.n));
  // One hit per entry and anchor is plenty.
  const seen = new Set();
  return out.filter((r) => { const k = `${r.e.cat}/${r.e.id}/${r.anchor || ''}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, limit);
}

export function snippet(e, query, len = 150) {
  const text = plainText(e.h);
  const f = fold(text);
  const t = fold(query.trim()).split(/\s+/)[0] || '';
  const at = t ? f.indexOf(t) : -1;
  if (at < 0) return text.slice(0, len) + (text.length > len ? '…' : '');
  const start = Math.max(0, at - 50);
  return (start ? '…' : '') + text.slice(start, start + len) + (start + len < text.length ? '…' : '');
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export { escRe };

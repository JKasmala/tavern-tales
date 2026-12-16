// Which rules a table plays with: the edition (2024 or 2014 reference), optional rules,
// the DM's own house rules, and library shelves hidden from players.
// Saved on the campaign as `campaign.rules`, so it goes along in campaign exports.
// Phones at the table receive a copy from the host and keep it in localStorage.
import { db } from './db.js';

export const EDITIONS = {
  2024: { id: '2024', name: '2024 rules', dir: 'data/srd', doc: 'SRD 5.2.1' },
  2014: { id: '2014', name: '2014 rules', dir: 'data/srd14', doc: 'SRD 5.1' },
};
export const EDITION_LIST = [EDITIONS[2024], EDITIONS[2014]];
export const editionName = (ed) => EDITIONS[ed]?.name || EDITIONS[2024].name;

// Optional and common table rules. `def` is the standard rule; anything else is a table choice.
// `where` lists library pages (per edition) where the choice is shown as a note.
export const OPTIONS = [
  { id: 'scores', name: 'Ability scores', kind: 'choice', def: 'any',
    choices: [['any', 'Any of the standard methods'], ['array', 'Standard array (15, 14, 13, 12, 10, 8)'], ['buy', 'Point buy (27 points)'], ['roll', 'Roll 4d6, drop the lowest die']],
    where: { 2024: ['rules/create-your-character'], 2014: ['rules/ability-scores-and-modifiers'] } },
  { id: 'hp', name: 'Hit points on level up', kind: 'choice', def: 'either',
    choices: [['either', 'Roll or take the fixed value'], ['fixed', 'Always take the fixed value'], ['roll', 'Always roll'], ['reroll', 'Roll, rerolling 1s'], ['max', 'Maximum every level']],
    where: { 2024: ['rules/level-advancement'], 2014: [] } },
  { id: 'feats', name: 'Feats', kind: 'toggle', def: true, eds: ['2014'],
    on: 'Allowed in place of an Ability Score Improvement', off: 'Not used: Ability Score Improvements only',
    where: { 2014: ['feats/grappler'] } },
  { id: 'multiclass', name: 'Multiclassing', kind: 'toggle', def: true,
    on: 'Allowed', off: 'Not allowed',
    where: { 2024: ['rules/multiclassing'], 2014: [] } },
  { id: 'initiative', name: 'Initiative', kind: 'choice', def: 'each',
    choices: [['each', 'Everyone rolls once (standard)'], ['side', 'One roll per side'], ['reroll', 'Everyone rerolls every round']],
    where: { 2024: ['glossary/initiative', 'rules/combat'], 2014: ['rules/the-order-of-combat'] } },
  { id: 'flanking', name: 'Flanking', kind: 'toggle', def: false,
    on: 'Melee attacks have advantage when an ally is directly opposite you across the enemy', off: 'Not used',
    where: { 2024: ['rules/combat'], 2014: ['rules/making-an-attack'] } },
  { id: 'diagonals', name: 'Diagonals on a grid', kind: 'choice', def: 'five',
    choices: [['five', 'Every square costs 5 feet'], ['alt', 'Every second diagonal costs 10 feet']],
    where: { 2024: ['rules/combat'], 2014: ['rules/movement-and-position'] } },
  { id: 'crits', name: 'Critical hits', kind: 'choice', def: 'dice',
    choices: [['dice', 'Roll the damage dice twice (standard)'], ['max', 'Maximum on one set of dice, then roll the other set'], ['double', 'Roll once and double the total']],
    where: { 2024: ['rules/damage-and-healing', 'glossary/critical-hit'], 2014: ['rules/damage-and-healing'] } },
  { id: 'fumbles', name: 'Critical fumbles', kind: 'toggle', def: false,
    on: 'A natural 1 on an attack roll causes a small mishap, chosen by the DM', off: 'Not used',
    where: { 2024: ['rules/d20-tests'], 2014: ['rules/making-an-attack'] } },
  { id: 'massive', name: 'Massive damage', kind: 'toggle', def: false,
    on: 'Taking damage of half your hit point maximum or more at once: DC 15 Constitution save, or you are Stunned until the end of your next turn', off: 'Not used',
    where: { 2024: ['rules/damage-and-healing'], 2014: ['rules/damage-and-healing'] } },
  { id: 'deathsaves', name: 'Death saving throws', kind: 'choice', def: 'open',
    choices: [['open', 'Rolled in the open'], ['secret', 'The DM rolls them in secret']],
    where: { 2024: ['glossary/death-saving-throw', 'rules/damage-and-healing'], 2014: ['rules/damage-and-healing'] } },
  { id: 'potions', name: 'Drinking a potion', kind: 'choice', def: 'action', eds: ['2014'],
    choices: [['action', 'Takes an action (standard)'], ['bonus', 'Drinking one yourself is a bonus action; giving one to someone else is an action']],
    where: { 2014: ['magic-items/potion-of-healing'] } },
  { id: 'resting', name: 'Resting', kind: 'choice', def: 'standard',
    choices: [['standard', 'Short rest 1 hour, long rest 8 hours'], ['gritty', 'Gritty: short rest 8 hours, long rest 7 days'], ['heroic', 'Heroic: short rest 5 minutes, long rest 1 hour']],
    where: { 2024: ['glossary/short-rest', 'glossary/long-rest'], 2014: ['rules/resting'] } },
  { id: 'encumbrance', name: 'Carrying weight', kind: 'choice', def: 'capacity',
    choices: [['capacity', 'Only the carrying capacity limit (standard)'], ['encumbrance', 'Encumbrance: over 5 × Strength in pounds, speed −10 feet; over 10 × Strength, speed −20 feet and disadvantage on Strength, Dexterity and Constitution rolls'], ['ignore', 'Don’t track weight']],
    where: { 2024: ['glossary/carrying-capacity', 'rules/exploration'], 2014: ['rules/using-each-ability'] } },
  { id: 'components', name: 'Spell components', kind: 'choice', def: 'all',
    choices: [['all', 'Track every component'], ['costly', 'Only track material components that have a cost']],
    where: { 2024: ['rules/casting-spells'], 2014: ['rules/casting-a-spell'] } },
];

export const DEFAULT_RULES = () => ({ edition: '2024', opts: {}, house: '', hidden: [] });

export function normalize(r) {
  const d = DEFAULT_RULES();
  if (!r || typeof r !== 'object') return d;
  return {
    edition: EDITIONS[r.edition] ? String(r.edition) : d.edition,
    opts: r.opts && typeof r.opts === 'object' ? { ...r.opts } : {},
    house: typeof r.house === 'string' ? r.house.slice(0, 8000) : '',
    hidden: Array.isArray(r.hidden) ? r.hidden.filter((x) => typeof x === 'string') : [],
  };
}

export const rulesOf = (campaign) => normalize(campaign?.rules);
export const appliesTo = (o, ed) => !o.eds || o.eds.includes(ed);
export const optValue = (r, o) => (o.id in r.opts ? r.opts[o.id] : o.def);
export const isChanged = (r, o) => appliesTo(o, r.edition) && optValue(r, o) !== o.def;
export const activeOptions = (r) => OPTIONS.filter((o) => isChanged(r, o));

export function optionText(r, o) {
  const v = optValue(r, o);
  if (o.kind === 'toggle') return v ? o.on : o.off;
  return o.choices.find(([k]) => k === v)?.[1] || '';
}

// Table rules that touch a library page (e.g. "rules/combat" or "glossary/short-rest").
export function notesFor(r, edition, cat, id) {
  if (edition !== r.edition) return [];
  const page = `${cat}/${id}`;
  return activeOptions(r).filter((o) => (o.where?.[edition] || []).includes(page));
}

export async function saveRules(cid, patch) {
  const c = await db.get('campaigns', cid);
  if (!c) throw new Error('That campaign is gone.');
  c.rules = normalize({ ...rulesOf(c), ...patch });
  await db.put('campaigns', c);
  window.dispatchEvent(new CustomEvent('tt:rules-changed', { detail: { campaignId: cid, rules: c.rules } }));
  return c.rules;
}

// ---------- On a player's phone: the table's rules, as last sent by the host ----------
const TABLE_KEY = 'tt-table-rules';
export function tableRules() {
  try { const t = JSON.parse(localStorage.getItem(TABLE_KEY) || 'null'); return t ? { ...normalize(t), campaign: String(t.campaign || 'your table') } : null; } catch { return null; }
}
export function setTableRules(rules, campaign) {
  localStorage.setItem(TABLE_KEY, JSON.stringify({ ...normalize(rules), campaign }));
}
export const clearTableRules = () => localStorage.removeItem(TABLE_KEY);

// One paragraph for Claude, so answers about rules follow the table's choices.
export function rulesForPrompt(r) {
  const lines = [`The table plays the ${editionName(r.edition)} of the fifth-edition reference.`];
  for (const o of activeOptions(r)) lines.push(`- ${o.name}: ${optionText(r, o)}`);
  if (r.house.trim()) lines.push(`House rules from the DM:\n${r.house.trim()}`);
  return lines.join('\n');
}

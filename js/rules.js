// Generic tabletop-fantasy rules helpers used by the character sheet, dice and combat tracker.
import { mod } from './db.js';

export const SKILLS = [
  ['acrobatics', 'Acrobatics', 'DEX'], ['animal', 'Animal Handling', 'WIS'], ['arcana', 'Arcana', 'INT'],
  ['athletics', 'Athletics', 'STR'], ['deception', 'Deception', 'CHA'], ['history', 'History', 'INT'],
  ['insight', 'Insight', 'WIS'], ['intimidation', 'Intimidation', 'CHA'], ['investigation', 'Investigation', 'INT'],
  ['medicine', 'Medicine', 'WIS'], ['nature', 'Nature', 'INT'], ['perception', 'Perception', 'WIS'],
  ['performance', 'Performance', 'CHA'], ['persuasion', 'Persuasion', 'CHA'], ['religion', 'Religion', 'INT'],
  ['sleight', 'Sleight of Hand', 'DEX'], ['stealth', 'Stealth', 'DEX'], ['survival', 'Survival', 'WIS'],
];

export const CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible',
  'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious', 'Concentrating'];

export const profBonus = (level) => 2 + Math.floor((Math.max(1, Math.min(20, Number(level) || 1)) - 1) / 4);

export const abilityMod = (p, ab) => mod(p.abilities?.[ab]);
export const saveBonus = (p, ab) => abilityMod(p, ab) + (p.saves?.[ab] ? profBonus(p.level) : 0);
export function skillBonus(p, key) {
  const sk = SKILLS.find((s) => s[0] === key);
  const rank = Number(p.skills?.[key] || 0);
  return abilityMod(p, sk[2]) + rank * profBonus(p.level);
}
export const passive = (p, key) => 10 + skillBonus(p, key);

// Damage comes off temporary HP first; healing never goes over max HP.
export function damage(p, amount) {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  const fromTemp = Math.min(Number(p.tempHp) || 0, n);
  p.tempHp = (Number(p.tempHp) || 0) - fromTemp;
  p.hp = Math.max(0, (Number(p.hp) || 0) - (n - fromTemp));
  return p;
}
export function heal(p, amount) {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  const max = Number(p.hpMax) || 0;
  p.hp = Math.min(max || Infinity, (Number(p.hp) || 0) + n);
  if (p.hp > 0 && p.deathSaves) p.deathSaves = { ok: 0, fail: 0 };
  return p;
}

const conditionsOf = (p) => String(p.conditions || '').split(',').map((x) => x.trim()).filter(Boolean);
export function toggleCondition(p, name) {
  const list = conditionsOf(p);
  const has = list.some((x) => x.toLowerCase() === name.toLowerCase());
  p.conditions = (has ? list.filter((x) => x.toLowerCase() !== name.toLowerCase()) : [...list, name]).join(', ');
  return p;
}
export const hasCondition = (p, name) => conditionsOf(p).some((x) => x.toLowerCase() === name.toLowerCase());

// Rests. Short rest: nothing automatic beyond what the player chooses (hit dice are rolled by hand).
// Long rest: full HP, temp HP gone, spell slots back, half the hit dice back, death saves cleared.
export function longRest(p) {
  p.hp = Number(p.hpMax) || p.hp;
  p.tempHp = 0;
  for (const s of Object.values(p.slots || {})) s.used = 0;
  const level = Math.max(1, Number(p.level) || 1);
  p.hitDiceUsed = Math.max(0, (Number(p.hitDiceUsed) || 0) - Math.max(1, Math.floor(level / 2)));
  p.deathSaves = { ok: 0, fail: 0 };
  return p;
}

// The die size of a sheet's hit dice ("4d10" -> 10), for short-rest healing.
export const hitDie = (p) => Number(String(p.hitDice || '').match(/d(\d+)/i)?.[1]) || 8;

// Initiative: the sheet's own bonus if one was typed in, otherwise the DEX modifier.
export const initBonus = (p) => (p.initiative !== '' && p.initiative != null && Number(p.initiative) !== 0 ? Number(p.initiative) : abilityMod(p, 'DEX'));

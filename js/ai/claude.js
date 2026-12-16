// Claude: suggests who is who, writes summaries and recaps, and answers questions.
// Uses the official Anthropic SDK, loaded in the browser with the user's own key.
import Anthropic from 'https://esm.sh/@anthropic-ai/sdk@1.21.0';
import { displayName } from '../ui.js';
import { CHANGE_KINDS } from '../changes.js';
import { rulesOf, rulesForPrompt } from '../table-rules.js';

export const MODELS = [
  ['claude-opus-5-5', 'Claude Opus 5.5 — best quality (default)'],
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5 — faster, about half the cost'],
  ['claude-haiku-5-5', 'Claude Haiku 5.5 — fastest and cheapest'],
];
// Server-side refusal fallback is available on these models; Haiku has none.
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);

function client(settings) {
  if (!settings.claudeKey) throw new Error('Add your Claude (Anthropic) API key in Settings first.');
  return new Anthropic({ apiKey: settings.claudeKey, dangerouslyAllowBrowser: true });
}

function friendly(err) {
  if (err instanceof Anthropic.AuthenticationError) return new Error('Claude rejected the API key. Check it in Settings.');
  if (err instanceof Anthropic.PermissionDeniedError) return new Error('This Claude API key is not allowed to use that model. Try another model in Settings.');
  if (err instanceof Anthropic.RateLimitError) return new Error('Claude is busy (rate limit). Wait a minute and try again.');
  if (err instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(err.message)) return new Error('Your Anthropic account is out of credits. Add credits at console.anthropic.com.');
    return new Error(`Claude could not handle the request: ${err.message}`);
  }
  if (err instanceof Anthropic.APIConnectionError) return new Error('Could not reach Claude. Check your internet connection.');
  if (err instanceof Anthropic.APIError) return new Error(`Claude error (${err.status}): ${err.message}`);
  return err;
}

async function run(settings, { system, messages, schema, effort = 'medium', maxTokens = 16000, onText }) {
  const model = settings.claudeModel || 'claude-opus-5-5';
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages,
    output_config: { effort, ...(schema && { format: { type: 'json_schema', schema } }) },
  };
  if (FALLBACK_MODELS.has(model)) Object.assign(params, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  try {
    const stream = client(settings).beta.messages.stream(params);
    if (onText) stream.on('text', (_delta, snapshot) => onText(snapshot));
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new Error('Claude declined to answer this one. Try rephrasing.');
    if (msg.stop_reason === 'max_tokens') throw new Error('The answer was too long and got cut off. Try again, or ask about a smaller part.');
    const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return schema ? JSON.parse(text) : text;
  } catch (err) {
    throw friendly(err);
  }
}

export async function testKey(settings) {
  // Uses the same request shape as the summary (structured JSON), so a passing
  // test means summaries will work too.
  const res = await run(settings, {
    system: 'You are a connection test.',
    messages: [{ role: 'user', content: 'Reply with ok set to true.' }],
    schema: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } },
    effort: 'low', maxTokens: 2000,
  });
  return res.ok === true;
}

// ---------- Context builders ----------
const SYSTEM_BASE = `You are the Chronicler for a group playing a tabletop fantasy roleplaying game (D&D-style).
You keep the campaign's record straight so the group can pick up where they left off.
Always refer to player characters by their character names, and mention the real player name only when it helps.
Never invent events that are not in the material you were given; if something is unclear, say so.`;

export function rosterText(players) {
  return players.map((p) => p.role === 'dm'
    ? `- Dungeon Master (narrator, voices all NPCs): played by ${p.realName || 'unknown'} [id ${p.id}]`
    : `- ${p.characterName || 'Unnamed'} — ${[p.race, p.klass].filter(Boolean).join(' ') || 'adventurer'}, level ${p.level}; played by ${p.realName || 'unknown'} [id ${p.id}]; HP ${p.hp}/${p.hpMax}${p.tempHp ? ` (+${p.tempHp} temp)` : ''}, AC ${p.ac}, gold ${p.gold}, XP ${p.xp || 0}${p.conditions ? `, conditions: ${p.conditions}` : ''}; spells/abilities: ${(p.spells || []).map((x) => x.name).filter(Boolean).join(', ') || 'none'}; inventory: ${p.inventory.map((i) => `${i.name} x${i.qty}`).join(', ') || 'none'}`).join('\n');
}

export function transcriptText(session, players, mode = 'both') {
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  return (session.utterances || []).map((u) => {
    const pid = u.playerId || session.speakerMap?.[u.speaker];
    const who = pid && byId[pid] ? displayName(byId[pid], mode) : `Speaker ${u.speaker}`;
    return `${who}: ${u.text}`;
  }).join('\n');
}

// ---------- 1. Who is who ----------
export async function suggestSpeakers(settings, utterances, players) {
  const labels = [...new Set(utterances.map((u) => u.speaker))];
  const samples = labels.map((l) => {
    const lines = utterances.filter((u) => u.speaker === l);
    return `Speaker ${l} (${lines.length} lines):\n${lines.slice(0, 40).map((u) => `  "${u.text.slice(0, 220)}"`).join('\n')}`;
  }).join('\n\n');
  const flow = utterances.slice(0, 250).map((u) => `${u.speaker}: ${u.text.slice(0, 200)}`).join('\n');
  const schema = {
    type: 'object', additionalProperties: false, required: ['matches'],
    properties: { matches: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['speaker', 'playerId', 'confidence', 'reason'],
      properties: {
        speaker: { type: 'string' },
        playerId: { type: 'string', description: 'id from the roster, or empty string if unknown' },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        reason: { type: 'string' },
      } } } },
  };
  const res = await run(settings, {
    system: `${SYSTEM_BASE}\nYour job now: match anonymous speaker labels from an automatic transcript to the people at the table.`,
    messages: [{ role: 'user', content: `The people at the table:\n${rosterText(players)}\n\nSample lines per speaker label:\n${samples}\n\nThe opening of the conversation in order:\n${flow}\n\nMatch each speaker label to a roster id. Clues: the Dungeon Master narrates, describes scenes and voices NPCs; players say what their character does ("I attack…"), and others address them by character or real name. Two labels may be the same person. Use an empty playerId if you cannot tell. Keep each reason under 20 words.` }],
    schema, effort: 'medium',
  });
  return res.matches;
}

// ---------- 2. Session summary + sheet changes ----------
const CHANGE_ITEM = {
  type: 'object', additionalProperties: false, required: ['playerId', 'kind', 'item', 'amount', 'description'],
  properties: {
    playerId: { type: 'string', description: 'roster id of the character whose sheet changes' },
    kind: { type: 'string', enum: CHANGE_KINDS },
    item: { type: 'string', description: 'item, spell/ability or condition name for add_item, remove_item, add_spell, condition; else empty' },
    amount: { type: 'number', description: 'hp/max_hp/gold/xp change (negative = lost), the new temp HP for temp_hp, item quantity, the new level, condition 1 = gained / -1 = ended, 0 otherwise' },
    description: { type: 'string', description: 'Short plain-language reason, e.g. "Hit by the ogre\'s club for 9"' },
  },
};

const CHANGE_RULES = `Sheet change rules:
- Only changes that actually happened in the game and were clearly said: damage taken, healing, temporary HP, gold found, spent or paid, XP awarded, level ups, items picked up, bought, given away, used up or lost, new spells or abilities learned, conditions gained or ended (poisoned, frightened, prone, exhausted…).
- Never include plans, hypotheticals, rules questions, rolls whose result was not applied, or out-of-game chat.
- Never guess numbers that were not said. Use each character's roster id.
- A shared reward split between the party ("we each get 20 gold") becomes one change per character.
- Use "note" only for something important about a character that fits nowhere else.`;

const SUMMARY_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['title', 'summary', 'keyEvents', 'lore', 'sheetChanges', 'openThreads'],
  properties: {
    title: { type: 'string', description: 'Evocative 3-8 word title for the session' },
    summary: { type: 'string', description: 'A readable 3-6 paragraph narrative summary of the session' },
    keyEvents: { type: 'array', items: { type: 'string' } },
    openThreads: { type: 'array', items: { type: 'string' }, description: 'Unresolved quests, promises, mysteries, cliffhangers' },
    lore: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['type', 'name', 'details'],
      properties: { type: { type: 'string', enum: ['NPC', 'Location', 'Quest', 'Item', 'Faction', 'Fact'] }, name: { type: 'string' }, details: { type: 'string' } } } },
    sheetChanges: { type: 'array', items: CHANGE_ITEM },
  },
};

export async function summarizeSession(settings, { campaign, session, players, lore, previous, alreadyApplied, rolls = [] }) {
  return run(settings, {
    system: SYSTEM_BASE,
    messages: [{ role: 'user', content: `Campaign: ${campaign.name}${campaign.description ? ` — ${campaign.description}` : ''}

The party and their current character sheets:
${rosterText(players)}

Known lore so far:
${lore.map((l) => `- [${l.type}] ${l.name}: ${l.details}`).join('\n') || '(none yet)'}

Summaries of earlier sessions:
${previous.map((s) => `Session ${s.number}: ${s.summary}`).join('\n\n') || '(this is the first session)'}

${rolls.length ? `Dice rolled in the app during this session, in order (use them to confirm what happened, e.g. a natural 20 or a failed save; don't list them all):
${rolls.slice(-150).map((r) => `- ${r.whoName}${r.label ? ` · ${r.label}` : ''}: ${r.total}${r.crit === 'nat20' ? ' (natural 20)' : r.crit === 'nat1' ? ' (natural 1)' : ''}`).join('\n')}

` : ''}Transcript of session ${session.number} (automatic speech-to-text, so expect some misheard words and table chatter):
"""
${transcriptText(session, players)}
"""

Write the session record:
- summary: what happened in the story, in the order it happened (skip out-of-game chatter).
- keyEvents: short bullet-style lines.
- lore: NPCs, places, quests, notable items and factions that appeared or changed (only new info).
- sheetChanges: changes to the character sheets from this session (see the rules below).${alreadyApplied?.length ? `
  These were ALREADY applied live during the game, so do not list them again:
${alreadyApplied.map((c) => `  - ${c}`).join('\n')}` : ''}
- openThreads: what is unresolved going into next session.

${CHANGE_RULES}` }],
    schema: SUMMARY_SCHEMA, effort: 'medium', maxTokens: 32000,
  });
}

// ---------- 2b. Live: sheet changes from the last few minutes of play ----------
export async function liveChanges(settings, { players, recent, earlier, alreadyApplied }) {
  const res = await run(settings, {
    system: `${SYSTEM_BASE}\nYou are listening to a game in progress and keeping the character sheets up to date as they play.\n\n${CHANGE_RULES}\n- When unsure who something happened to, or whether it really happened, leave it out: the group can always edit sheets by hand.`,
    messages: [{ role: 'user', content: `The characters and their sheets right now:
${rosterText(players)}

Changes already made this session (do not repeat them):
${alreadyApplied.length ? alreadyApplied.map((c) => `- ${c}`).join('\n') : '(none yet)'}

The few minutes just before this, already handled (context only):
"""
${earlier || '(start of the session)'}
"""

The latest few minutes of table talk (automatic speech-to-text; expect misheard words. Lines that start with a name were matched to that person by their own phone's microphone and are reliable. "Speaker X" letters are not names and may change between clips):
"""
${recent}
"""

List the sheet changes that happened in the latest few minutes. An empty list is a normal answer.` }],
    schema: { type: 'object', additionalProperties: false, required: ['changes'], properties: { changes: { type: 'array', items: CHANGE_ITEM } } },
    effort: 'low', maxTokens: 8000,
  });
  return res.changes;
}

// ---------- 3. "Previously on…" recap ----------
export async function recap(settings, { campaign, sessions, players, lore }, onText) {
  return run(settings, {
    system: SYSTEM_BASE,
    messages: [{ role: 'user', content: `Campaign: ${campaign.name}

The party right now:
${rosterText(players)}

Lore:
${lore.map((l) => `- [${l.type}] ${l.name}: ${l.details}`).join('\n') || '(none)'}

Session records, oldest first:
${sessions.map((s) => `Session ${s.number} — ${s.title || ''}\n${s.summary}\nOpen threads: ${(s.openThreads || []).join('; ')}`).join('\n\n')}

Write a "Previously on…" recap to read aloud at the start of the next game. Speak like a storyteller in second person plural to the party ("When last we left our heroes…"). Cover the big picture briefly, then the most recent session in more detail, and end with where the party stands and the choices or threats in front of them. About 250-450 words. Plain paragraphs, no headings or lists.` }],
    effort: 'medium', maxTokens: 8000, onText,
  });
}

// ---------- 4. Ask anything ----------
export async function answer(settings, { campaign, sessions, players, lore, excerpts }, history, onText) {
  const context = `Campaign: ${campaign.name}

Rules this table plays by (use them when answering rules questions):
${rulesForPrompt(rulesOf(campaign))}

The party:
${rosterText(players)}

Lore:
${lore.map((l) => `- [${l.type}] ${l.name}: ${l.details}`).join('\n') || '(none)'}

Session records:
${sessions.map((s) => `Session ${s.number} — ${s.title || ''}\n${s.summary}\nKey events: ${(s.keyEvents || []).join('; ')}`).join('\n\n') || '(no sessions yet)'}

Transcript passages that may be relevant to the latest question:
${excerpts || '(none found)'}`;
  return run(settings, {
    system: `${SYSTEM_BASE}\nAnswer questions about the campaign briefly and conversationally (it may be read aloud), usually in 1-4 sentences. Say which session something happened in when you know. If the records don't say, say you don't know rather than guessing.\n\n${context}`,
    messages: history,
    effort: 'low', maxTokens: 4000, onText,
  });
}

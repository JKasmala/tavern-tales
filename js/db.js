// Tiny promise wrapper around IndexedDB. All app data lives on this device.
const DB_NAME = 'tavern-tales';
const DB_VERSION = 3;
const STORES = {
  campaigns: { keyPath: 'id' },
  players: { keyPath: 'id', indexes: ['campaignId'] },
  sessions: { keyPath: 'id', indexes: ['campaignId'] },
  chunks: { keyPath: 'id', indexes: ['sessionId'] },
  lore: { keyPath: 'id', indexes: ['campaignId'] },
  chats: { keyPath: 'id', indexes: ['campaignId'] },
  changelog: { keyPath: 'id', indexes: ['campaignId'] }, // every automatic sheet change, so it can be undone
  rolls: { keyPath: 'id', indexes: ['campaignId'] }, // the shared game log of dice rolls
  encounters: { keyPath: 'id', indexes: ['campaignId'] }, // combat / initiative tracker
  kv: { keyPath: 'key' },
};

let dbPromise;
function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          const s = db.createObjectStore(name, { keyPath: cfg.keyPath });
          (cfg.indexes || []).forEach((i) => s.createIndex(i, i));
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(store, mode = 'readonly') {
  const db = await open();
  return db.transaction(store, mode).objectStore(store);
}

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const db = {
  async get(store, id) { return wrap((await tx(store)).get(id)); },
  async all(store) { return wrap((await tx(store)).getAll()); },
  async by(store, index, value) { return wrap((await tx(store)).index(index).getAll(value)); },
  async put(store, obj) { await wrap((await tx(store, 'readwrite')).put(obj)); return obj; },
  async del(store, id) { return wrap((await tx(store, 'readwrite')).delete(id)); },
  async delBy(store, index, value) {
    const s = await tx(store, 'readwrite');
    const keys = await wrap(s.index(index).getAllKeys(value));
    await Promise.all(keys.map((k) => wrap(s.delete(k))));
  },
};

// ---- Settings (key/value) ----
export const DEFAULT_SETTINGS = {
  appName: 'Tavern Tales',
  claudeKey: '',
  assemblyKey: '',
  claudeModel: 'claude-opus-5-5',
  theme: 'parchment',
  textSize: 100,
  transcriptStyle: 'bubbles', // bubbles | compact
  nameDisplay: 'both', // real | character | both
  ttsVoice: '',
  ttsRate: 1,
  ttsPitch: 1,
  autoRead: false,
  reduceMotion: false,
  ambient: true, // moving theme backgrounds (snow, embers, ...)
  liveUpdates: true, // update character sheets while recording
  liveMinutes: 3, // how often live updates check the table talk
  autoApply: true, // apply the end-of-session changes without asking
  autoMatchVoices: true, // use the players' phones to tell who is speaking, and skip "Match the voices" when it's clear
  phonesEditSheets: true, // players can change their own HP, conditions and spell slots from their phones
  hostMic: 'dm', // with phones as microphones: whose voice this device's own microphone picks up ('none' to leave it off)
};

export async function getSettings() {
  const row = await db.get('kv', 'settings');
  return { ...DEFAULT_SETTINGS, ...(row ? row.value : {}) };
}
export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  await db.put('kv', { key: 'settings', value: next });
  return next;
}

// ---- Domain helpers ----
export const ABILITIES = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

// Seven defaults chosen to be easy to tell apart (and readable on parchment and dark).
export const SPEAKER_PALETTE = ['#b3261e', '#1f5fa8', '#2e7d32', '#8e44ad', '#c77700', '#00838f', '#6d4c41', '#ad1457', '#455a64', '#827717'];

export function newPlayer(campaignId, index, role = 'player') {
  return {
    id: uid(), campaignId, role, order: index,
    realName: '', characterName: '', avatar: role === 'dm' ? '🧙' : '🛡️',
    color: SPEAKER_PALETTE[index % SPEAKER_PALETTE.length],
    race: '', klass: '', level: 1, background: '', alignment: '',
    abilities: { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 },
    hp: 10, hpMax: 10, tempHp: 0, ac: 10, speed: 30, initiative: 0, xp: 0, hitDice: '', conditions: '',
    proficiencies: '', features: '',
    inventory: [], spells: [], gold: 0, notes: '',
    ...SHEET_EXTRAS(),
  };
}

// Sheet parts added in version 3. Older sheets get them filled in when opened.
export const SHEET_EXTRAS = () => ({
  saves: {}, // ability -> true when proficient in that saving throw
  skills: {}, // skill key -> 1 proficient, 2 expertise
  attacks: [], // { name, bonus, damage, notes }
  slots: {}, // spell level "1".."9" -> { max, used }
  deathSaves: { ok: 0, fail: 0 },
  inspiration: false,
  hitDiceUsed: 0,
});
export function withExtras(p) {
  const d = SHEET_EXTRAS();
  for (const k of Object.keys(d)) if (p[k] == null) p[k] = d[k];
  return p;
}

export const mod = (score) => Math.floor((Number(score || 10) - 10) / 2);
export const fmtMod = (m) => (m >= 0 ? `+${m}` : `${m}`);

export async function campaignBundle(campaignId, { includeAudio = false } = {}) {
  const [campaign, players, sessions, lore, chats, changelog, rolls, encounters] = await Promise.all([
    db.get('campaigns', campaignId),
    db.by('players', 'campaignId', campaignId),
    db.by('sessions', 'campaignId', campaignId),
    db.by('lore', 'campaignId', campaignId),
    db.by('chats', 'campaignId', campaignId),
    db.by('changelog', 'campaignId', campaignId),
    db.by('rolls', 'campaignId', campaignId),
    db.by('encounters', 'campaignId', campaignId),
  ]);
  let chunks = [];
  if (includeAudio) {
    for (const s of sessions) {
      const cs = await db.by('chunks', 'sessionId', s.id);
      for (const c of cs) chunks.push({ ...c, blob: await blobToDataUrl(c.blob), type: c.blob.type });
    }
  }
  return { format: 'tavern-tales', version: 1, exportedAt: new Date().toISOString(), campaign, players, sessions, lore, chats, changelog, rolls, encounters, chunks };
}

export async function deleteCampaign(campaignId) {
  const sessions = await db.by('sessions', 'campaignId', campaignId);
  for (const s of sessions) await db.delBy('chunks', 'sessionId', s.id);
  await Promise.all(['players', 'sessions', 'lore', 'chats', 'changelog', 'rolls', 'encounters'].map((st) => db.delBy(st, 'campaignId', campaignId)));
  await db.del('campaigns', campaignId);
}

export async function importBundle(bundle) {
  if (!bundle || bundle.format !== 'tavern-tales') throw new Error('This file is not a Tavern Tales campaign export.');
  const existing = await db.get('campaigns', bundle.campaign.id);
  if (existing) await deleteCampaign(existing.id); // replace with the imported copy
  await db.put('campaigns', bundle.campaign);
  for (const p of bundle.players || []) await db.put('players', p);
  for (const s of bundle.sessions || []) await db.put('sessions', s);
  for (const l of bundle.lore || []) await db.put('lore', l);
  for (const c of bundle.chats || []) await db.put('chats', c);
  for (const c of bundle.changelog || []) await db.put('changelog', c);
  for (const r of bundle.rolls || []) await db.put('rolls', r);
  for (const e of bundle.encounters || []) await db.put('encounters', e);
  for (const c of bundle.chunks || []) {
    const blob = await (await fetch(c.blob)).blob();
    await db.put('chunks', { ...c, blob: new Blob([blob], { type: c.type || blob.type }) });
  }
  return bundle.campaign;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

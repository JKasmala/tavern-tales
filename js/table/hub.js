// The host side of "phones as microphones". Runs on the device that records (it has the
// campaign and the API keys). Each player's phone connects with a join code, picks who
// they are, and sends its microphone here. All the microphones are mixed into the one
// session recording, and how loud each phone is gets logged so lines can be credited to
// the right person. Phones also get their own character sheet, the dice log and combat.
import { rulesOf } from '../table-rules.js';
import { db, getSettings, withExtras } from '../db.js';
import { logRoll, recentRolls } from '../dice.js';
import { applyChange } from '../changes.js';
import { activeEncounter, publicCombat } from '../views/combat.js';
import { hasCondition } from '../rules.js';
import { loadPeer, newCode, hostId, friendlyPeerError, meter } from './peer.js';

let hub = null; // one table at a time, kept while moving between screens
export const getHub = () => hub;

export async function openTable(campaignId) {
  if (hub && hub.campaignId === campaignId && hub.state !== 'closed') return hub;
  if (hub) hub.close();
  hub = new TableHub(campaignId);
  try { await hub.open(); } catch (err) { hub.close(); hub = null; throw err; }
  return hub;
}

const PHONE_OPS = new Set(['damage', 'heal', 'temp', 'condition', 'death', 'slot', 'inspiration']);

class TableHub {
  constructor(campaignId) {
    this.campaignId = campaignId;
    this.members = new Map(); // phone peer id -> member
    this.local = null; // this device's own microphone
    this.state = 'opening';
    this.status = { recording: false, paused: false };
    this.listeners = new Set();
  }

  onUpdate(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  #emit() { for (const fn of this.listeners) { try { fn(this); } catch (e) { console.error(e); } } }

  async open() {
    const Peer = await loadPeer();
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    await this.ctx.resume().catch(() => {});
    this.dest = this.ctx.createMediaStreamDestination();
    // A silent source keeps the mix running even before anyone joins.
    const silence = this.ctx.createConstantSource?.();
    if (silence) { const g = this.ctx.createGain(); g.gain.value = 0; silence.connect(g).connect(this.dest); silence.start(); }

    for (let attempt = 0; attempt < 4; attempt++) {
      this.code = newCode();
      try {
        this.peer = await new Promise((resolve, reject) => {
          const peer = new Peer(hostId(this.code), { debug: 1 });
          peer.once('open', () => resolve(peer));
          peer.once('error', (err) => { peer.destroy(); reject(err); });
        });
        break;
      } catch (err) {
        if (err.type !== 'unavailable-id' || attempt === 3) throw new Error(friendlyPeerError(err));
      }
    }
    this.state = 'open';
    this.peer.on('connection', (conn) => this.#onConnection(conn));
    this.peer.on('call', (call) => this.#onCall(call));
    this.peer.on('disconnected', () => { if (this.state === 'open') setTimeout(() => this.peer && !this.peer.destroyed && this.peer.reconnect(), 2000); });
    this.peer.on('error', (err) => console.warn('Table connection problem', err.type, err));

    this.onPlayer = (e) => this.#sendSheet(e.detail?.playerId);
    this.onRoll = (e) => { if (e.detail.campaignId === this.campaignId) this.broadcast({ t: 'roll', roll: e.detail }); };
    this.onCombat = () => this.#sendCombat();
    this.onRules = (e) => { if (e.detail?.campaignId === this.campaignId) this.broadcast({ t: 'rules', rules: e.detail.rules }); };
    window.addEventListener('tt:rules-changed', this.onRules);
    window.addEventListener('tt:player-changed', this.onPlayer);
    window.addEventListener('tt:roll', this.onRoll);
    window.addEventListener('tt:combat', this.onCombat);
    this.#emit();
  }

  get mixStream() { return this.dest.stream; }
  get isOpen() { return this.state === 'open'; }

  close() {
    this.state = 'closed';
    for (const m of this.members.values()) this.#dropMember(m, 'The host closed the table.');
    this.members.clear();
    this.removeLocalMic();
    window.removeEventListener('tt:player-changed', this.onPlayer);
    window.removeEventListener('tt:roll', this.onRoll);
    window.removeEventListener('tt:combat', this.onCombat);
    window.removeEventListener('tt:rules-changed', this.onRules);
    try { this.peer?.destroy(); } catch { /* already gone */ }
    this.ctx?.close().catch(() => {});
    if (hub === this) hub = null;
    this.#emit();
  }

  // ---------- this device's own microphone ----------
  async useLocalMic(playerId) {
    this.removeLocalMic();
    if (!playerId || playerId === 'none') return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const source = this.ctx.createMediaStreamSource(stream);
    source.connect(this.dest);
    this.local = { playerId, stream, source, level: meter(this.ctx, source) };
    this.#emit();
  }
  removeLocalMic() {
    if (!this.local) return;
    try { this.local.source.disconnect(); } catch { /* fine */ }
    this.local.stream.getTracks().forEach((t) => t.stop());
    this.local = null;
    this.#emit();
  }

  // ---------- levels for "who is talking" ----------
  levels() {
    const out = {};
    const add = (pid, v) => { if (pid) out[pid] = Math.max(out[pid] || 0, v); };
    for (const m of this.members.values()) if (m.level && m.playerId) add(m.playerId, m.muted ? 0 : m.level());
    if (this.local) add(this.local.playerId, this.local.level());
    return out;
  }

  list() {
    return [...this.members.values()].map((m) => ({ peerId: m.peerId, playerId: m.playerId, device: m.device, hasAudio: !!m.stream, muted: !!m.muted, level: m.level && !m.muted ? m.level() : 0 }));
  }

  setStatus(s) { this.status = { ...this.status, ...s }; this.broadcast({ t: 'status', ...this.status }); }

  broadcast(msg) { for (const m of this.members.values()) this.#send(m, msg); }
  #send(m, msg) { try { if (m.conn?.open) m.conn.send(msg); } catch (e) { console.warn(e); } }

  kick(peerId) {
    const m = this.members.get(peerId);
    if (m) { this.#dropMember(m, 'The host removed this phone from the table.'); this.members.delete(peerId); this.#emit(); this.#sendRoster(); }
  }

  // ---------- connections ----------
  #onConnection(conn) {
    const m = this.members.get(conn.peer) || { peerId: conn.peer };
    m.conn = conn;
    this.members.set(conn.peer, m);
    conn.on('data', (msg) => this.#onMessage(m, msg).catch((err) => { console.warn(err); this.#send(m, { t: 'error', message: err.message }); }));
    conn.on('close', () => { if (this.members.get(conn.peer) === m) { this.#dropMember(m); this.members.delete(conn.peer); this.#emit(); this.#sendRoster(); } });
    conn.on('error', (err) => console.warn('Phone connection error', err));
  }

  #onCall(call) {
    const m = this.members.get(call.peer) || { peerId: call.peer };
    this.members.set(call.peer, m);
    m.call?.close();
    m.call = call;
    call.answer(); // receive only: the host sends no audio back
    call.on('stream', (stream) => this.#attachStream(m, stream));
    call.on('close', () => { if (m.call === call) { this.#detachStream(m); this.#emit(); } });
  }

  #attachStream(m, stream) {
    this.#detachStream(m);
    // Chrome only lets Web Audio hear a remote stream that is also playing in a (muted) element.
    const el = new Audio();
    el.muted = true; el.srcObject = stream; el.play().catch(() => {});
    const source = this.ctx.createMediaStreamSource(stream);
    source.connect(this.dest);
    Object.assign(m, { stream, el, source, level: meter(this.ctx, source) });
    this.#emit();
  }
  #detachStream(m) {
    try { m.source?.disconnect(); } catch { /* fine */ }
    if (m.el) { m.el.srcObject = null; }
    Object.assign(m, { stream: null, el: null, source: null, level: null });
  }
  #dropMember(m, reason) {
    if (reason) this.#send(m, { t: 'bye', reason });
    this.#detachStream(m);
    try { m.call?.close(); } catch { /* fine */ }
    if (reason) setTimeout(() => { try { m.conn?.close(); } catch { /* fine */ } }, 300);
  }

  async #roster() {
    const players = (await db.by('players', 'campaignId', this.campaignId)).sort((a, b) => a.order - b.order);
    const taken = new Set([...this.members.values()].map((x) => x.playerId).filter(Boolean));
    return players.map((p) => ({ id: p.id, role: p.role, realName: p.realName, characterName: p.characterName, color: p.color,
      avatar: p.avatar?.startsWith('data:') ? '' : p.avatar, taken: taken.has(p.id) }));
  }
  async #sendRoster() { if (!this.members.size) return; const roster = await this.#roster(); this.broadcast({ t: 'roster', roster }); }

  async #sendSheet(playerId) {
    if (!playerId) return;
    const targets = [...this.members.values()].filter((m) => m.playerId === playerId);
    if (!targets.length) return;
    const p = await db.get('players', playerId);
    if (p) for (const m of targets) this.#send(m, { t: 'sheet', sheet: withExtras(p) });
    this.#sendCombat();
  }

  async #sendCombat() {
    if (!this.members.size) return;
    const [enc, players] = await Promise.all([activeEncounter(this.campaignId), db.by('players', 'campaignId', this.campaignId)]);
    this.broadcast({ t: 'combat', combat: publicCombat(enc, players) });
  }

  async #onMessage(m, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello') {
      m.device = String(msg.device || '').slice(0, 60);
      const campaign = await db.get('campaigns', this.campaignId);
      this.#send(m, { t: 'welcome', campaign: campaign?.name || 'Campaign', roster: await this.#roster(), rules: rulesOf(campaign), ...this.status });
      if (msg.playerId) await this.#claim(m, msg.playerId);
      this.#emit();
    } else if (msg.t === 'claim') {
      await this.#claim(m, msg.playerId);
    } else if (msg.t === 'mute') {
      m.muted = !!msg.muted; this.#emit();
    } else if (msg.t === 'roll' && m.playerId) {
      const p = await db.get('players', m.playerId);
      const r = msg.roll || {};
      if (typeof r.total !== 'number' || !r.expr) return;
      await logRoll(this.campaignId, {
        id: String(r.id || ''), at: Date.now(), who: p?.role === 'dm' ? null : m.playerId,
        whoName: p?.role === 'dm' ? 'Dungeon Master' : (p?.characterName || p?.realName || 'Someone'), color: p?.color || '',
        label: String(r.label || '').slice(0, 80), expr: String(r.expr).slice(0, 60), mode: r.mode, total: r.total,
        detail: String(r.detail || '').slice(0, 300), crit: r.crit || null, source: 'phone',
      });
    } else if (msg.t === 'op' && m.playerId) {
      await this.#op(m, msg);
    }
  }

  async #claim(m, playerId) {
    const p = await db.get('players', playerId);
    if (!p || p.campaignId !== this.campaignId) return this.#send(m, { t: 'claim-failed', message: 'That person isn’t in this campaign.' });
    const other = [...this.members.values()].find((x) => x !== m && x.playerId === playerId);
    if (other) {
      // The same person reconnecting from the same phone replaces the stale connection.
      if (other.device && other.device === m.device) { this.#dropMember(other); this.members.delete(other.peerId); }
      else return this.#send(m, { t: 'claim-failed', message: `${p.characterName || p.realName || 'That person'} is already connected on another phone.` });
    }
    m.playerId = playerId;
    this.#send(m, { t: 'claimed', playerId, sheet: withExtras(p), rolls: await recentRolls(this.campaignId, 30) });
    await this.#sendCombat();
    await this.#sendRoster();
    this.#emit();
  }

  // A player changed their own sheet from their phone. HP and conditions go through
  // applyChange (so they show in the history with Undo); the rest are plain hand edits.
  async #op(m, msg) {
    const settings = await getSettings();
    if (!settings.phonesEditSheets) return this.#send(m, { t: 'error', message: 'The host has turned off sheet changes from phones. Ask the DM.' });
    if (!PHONE_OPS.has(msg.op)) return;
    const pid = m.playerId;
    const n = Math.max(0, Math.min(999, Math.round(Number(msg.amount) || 0)));
    const p = await db.get('players', pid);
    if (!p) return;
    withExtras(p);
    const who = p.characterName || p.realName || 'Someone';
    if (msg.op === 'damage' || msg.op === 'heal') {
      if (!n) return;
      await applyChange({ playerId: pid, kind: 'hp', amount: msg.op === 'heal' ? n : -n, item: '', description: `${who} ${msg.op === 'heal' ? 'healed' : 'took'} ${n} (entered on their phone)` }, { source: 'phone' });
      return;
    }
    if (msg.op === 'condition') {
      const name = String(msg.name || '').slice(0, 40);
      if (!name) return;
      const on = !hasCondition(p, name);
      await applyChange({ playerId: pid, kind: 'condition', item: name, amount: on ? 1 : -1, description: `${on ? 'Now' : 'No longer'} ${name.toLowerCase()} (set on their phone)` }, { source: 'phone' });
      return;
    }
    // Hand edits on a fresh copy, like the sheet screen does.
    if (msg.op === 'temp') p.tempHp = n;
    else if (msg.op === 'inspiration') p.inspiration = !!msg.on;
    else if (msg.op === 'death') {
      const k = msg.kind === 'fail' ? 'fail' : 'ok';
      p.deathSaves = { ...p.deathSaves, [k]: Math.max(0, Math.min(3, n)) };
    } else if (msg.op === 'slot') {
      const l = String(Math.max(1, Math.min(9, Number(msg.level) || 1)));
      const s = p.slots?.[l];
      if (!s) return;
      p.slots = { ...p.slots, [l]: { ...s, used: Math.max(0, Math.min(s.max, n)) } };
    }
    await db.put('players', p);
    window.dispatchEvent(new CustomEvent('tt:player-changed', { detail: { playerId: pid, byHand: true, from: 'phone' } }));
  }
}

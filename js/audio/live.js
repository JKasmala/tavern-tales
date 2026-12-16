// Live sheet updates while recording. Every few minutes a short clip of the table
// is transcribed and Claude picks out what changed (damage, gold, loot, level ups…),
// which is applied to the character sheets right away. Each change can be undone.
// This runs next to the main recording and never touches it.
import { db, getSettings } from '../db.js';
import * as aai from '../ai/assemblyai.js';
import * as claude from '../ai/claude.js';
import { applyChange, history, changeLabel } from '../changes.js';

const MIN_CLIP_MS = 8_000; // shorter tail ends are skipped

export class LiveUpdater {
  // whoSaid(utterances, clipStartMs): optional, names each line using the phones' levels.
  constructor(session, stream, mime, { onStatus, onChange, now, whoSaid } = {}) {
    Object.assign(this, { session, stream, mime, onStatus, onChange, now, whoSaid });
    this.status = '';
    this.stopped = false;
    this.paused = false;
    this.work = Promise.resolve();
    this.earlier = '';
    this.checks = 0;
  }

  setStatus(text, kind = 'info') {
    this.status = text;
    this.statusKind = kind;
    this.onStatus?.(text, kind);
  }

  async start() {
    const s = await getSettings();
    this.settings = s;
    if (!s.liveUpdates) return this.setStatus('Live sheet updates are off (turn them on in Settings).', 'off');
    if (!s.claudeKey || !s.assemblyKey) return this.setStatus('Add both API keys in Settings to update sheets while you play.', 'off');
    this.segMs = Math.max(1, Number(s.liveMinutes) || 3) * 60_000;
    this.active = true;
    this.#nextClip();
    this.setStatus(`Listening. Sheets update about every ${s.liveMinutes || 3} minutes.`);
  }

  pause() { this.paused = true; try { this.rec?.pause(); } catch { /* not recording */ } }
  resume() { this.paused = false; try { this.rec?.resume(); } catch { /* not recording */ } }

  // Ends the current clip and finishes checking it in the background.
  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.rec && this.rec.state !== 'inactive') {
      const ended = new Promise((res) => this.rec.addEventListener('stop', () => setTimeout(res, 0), { once: true }));
      this.rec.stop();
      await ended;
    }
    return this.work;
  }

  #nextClip() {
    if (this.stopped) return;
    const parts = [];
    let rec;
    try {
      rec = new MediaRecorder(this.stream, this.mime ? { mimeType: this.mime, audioBitsPerSecond: 48_000 } : {});
    } catch (err) {
      return this.setStatus(`Live updates could not start: ${err.message}`, 'err');
    }
    this.rec = rec;
    const began = performance.now();
    const clipStart = this.now?.() ?? 0;
    rec.ondataavailable = (e) => e.data?.size && parts.push(e.data);
    rec.onstop = () => {
      const ms = performance.now() - began;
      if (parts.length && ms >= MIN_CLIP_MS && !this.failed) {
        const blob = new Blob(parts, { type: rec.mimeType || this.mime || 'audio/webm' });
        this.work = this.work.then(() => this.#check(blob, clipStart));
      }
      if (!this.stopped) this.#nextClip();
    };
    rec.start();
    if (this.paused) rec.pause();
    this.timer = setTimeout(() => rec.state !== 'inactive' && rec.stop(), this.segMs);
  }

  async #check(blob, clipStart = 0) {
    const s = this.settings;
    const n = ++this.checks;
    try {
      this.setStatus('Checking the last few minutes for sheet changes…', 'busy');
      const url = await aai.upload(s.assemblyKey, blob);
      const id = await aai.submit(s.assemblyKey, url, (this.session.present || []).length || 7);
      const t = await aai.poll(s.assemblyKey, id);
      const utts = aai.toUtterances(t);
      const names = this.whoSaid ? this.whoSaid(utts, clipStart) : [];
      const recent = utts.map((u, i) => `${names[i] || `Speaker ${u.speaker}`}: ${u.text}`).join('\n') || t.text || '';
      if (!recent.trim()) { this.setStatus('Listening. Nothing was said in the last clip.'); return; }

      const all = await db.by('players', 'campaignId', this.session.campaignId);
      const players = all.filter((p) => !this.session.present?.length || this.session.present.includes(p.id));
      const byId = Object.fromEntries(all.map((p) => [p.id, p]));
      const done = (await history(this.session.campaignId, { sessionId: this.session.id })).filter((e) => !e.undone);
      const alreadyApplied = done.map((e) => `${byId[e.playerId]?.characterName || 'Someone'}: ${changeLabel(e)} (${e.description})`);

      const changes = await claude.liveChanges(s, { players, recent, earlier: this.earlier, alreadyApplied });
      this.earlier = recent.slice(-4000);
      let made = 0;
      for (const c of changes) {
        if (!byId[c.playerId]) continue;
        const entry = await applyChange(c, { source: 'live', sessionId: this.session.id });
        if (entry) { made++; this.onChange?.(entry, byId[c.playerId]); }
      }
      const at = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      this.setStatus(made ? `Updated ${made} thing${made > 1 ? 's' : ''} at ${at}. Still listening.` : `Checked at ${at}: no sheet changes. Still listening.`);
    } catch (err) {
      console.warn('Live update failed', n, err);
      if (/rejected the API key|out of credits/i.test(err.message)) { this.failed = this.stopped = true; clearTimeout(this.timer); this.rec?.state !== 'inactive' && this.rec?.stop(); }
      this.setStatus(`Live update skipped: ${err.message}${this.stopped ? '' : ' Will try again with the next clip.'}`, 'err');
    }
  }
}

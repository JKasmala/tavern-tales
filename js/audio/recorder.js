// Records the table through the device microphone. Audio is saved to the device
// every 30 seconds, so closing the app or a crash loses at most a few seconds.
import { db, uid } from '../db.js';

const SLICE_MS = 30_000;

function pickMime() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
}

export class SessionRecorder {
  constructor(sessionId, { onLevel, onTick, onError } = {}) {
    Object.assign(this, { sessionId, onLevel, onTick, onError });
    this.index = 0;
    this.elapsed = 0;
    this.state = 'idle';
  }

  // stream: record this instead of the device microphone (the phones' mix when the table is open).
  async start(startIndex = 0, startElapsed = 0, stream = null) {
    this.index = startIndex;
    this.elapsed = startElapsed;
    this.ownStream = !stream;
    if (stream) this.stream = stream;
    else {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot record audio. Try Chrome, Edge or Safari.');
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    }
    const mimeType = pickMime();
    this.rec = new MediaRecorder(this.stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 48_000 });
    this.mime = this.rec.mimeType || mimeType || 'audio/webm';
    this.pending = Promise.resolve();
    this.rec.ondataavailable = (e) => {
      if (!e.data || !e.data.size) return;
      const chunk = { id: uid(), sessionId: this.sessionId, index: this.index++, blob: e.data, at: Date.now() };
      this.pending = this.pending.then(() => db.put('chunks', chunk)).catch((err) => this.onError?.(err));
    };
    this.rec.onerror = (e) => this.onError?.(e.error || new Error('Recording error'));
    this.rec.start(SLICE_MS);
    this.state = 'recording';
    this.lastTick = performance.now();
    this.#meter();
    await this.#wakeLock();
    this.timer = setInterval(() => {
      const now = performance.now();
      if (this.state === 'recording') this.elapsed += now - this.lastTick;
      this.lastTick = now;
      this.onTick?.(this.elapsed);
    }, 500);
  }

  // Position in the recording right now (paused time not counted), in ms.
  now() { return this.elapsed + (this.state === 'recording' ? performance.now() - this.lastTick : 0); }

  pause() { if (this.state === 'recording') { const t = performance.now(); this.elapsed += t - this.lastTick; this.lastTick = t; this.rec.pause(); this.state = 'paused'; } }
  resume() { if (this.state === 'paused') { this.rec.resume(); this.state = 'recording'; this.lastTick = performance.now(); } }

  async stop() {
    if (!this.rec || this.state === 'idle') return;
    const stopped = new Promise((r) => (this.rec.onstop = r));
    this.rec.stop();
    await stopped;
    await this.pending;
    this.#teardown();
    this.state = 'idle';
  }

  #teardown() {
    clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    if (this.ownStream) this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.lock?.release().catch(() => {});
    document.removeEventListener('visibilitychange', this.relock);
  }

  #meter() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = this.ctx.createMediaStreamSource(this.stream);
      const an = this.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        this.onLevel?.(this.state === 'recording' ? Math.min(1, Math.sqrt(sum / buf.length) * 4) : 0);
        this.raf = requestAnimationFrame(loop);
      };
      loop();
    } catch { /* level meter is decoration only */ }
  }

  async #wakeLock() {
    if (!('wakeLock' in navigator)) return;
    const get = async () => { try { this.lock = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ } };
    await get();
    this.relock = () => { if (document.visibilityState === 'visible' && this.state !== 'idle') get(); };
    document.addEventListener('visibilitychange', this.relock);
  }
}

// Join a session's saved pieces back into one audio file.
export async function sessionAudio(sessionId) {
  const chunks = (await db.by('chunks', 'sessionId', sessionId)).sort((a, b) => a.index - b.index);
  if (!chunks.length) return null;
  return new Blob(chunks.map((c) => c.blob), { type: chunks[0].blob.type || 'audio/webm' });
}

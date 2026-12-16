// The phone side of "phones as microphones": connects to the host with the join code,
// sends this phone's microphone, and passes messages both ways. Reconnects on its own
// if the Wi-Fi blips or the screen was off for a moment.
import { loadPeer, hostId, friendlyPeerError, meter } from './peer.js';

export class TableClient {
  constructor(code, { onMessage, onState, onLevel } = {}) {
    Object.assign(this, { code, onMessage, onState, onLevel });
    this.state = 'idle';
    this.muted = false;
    this.playerId = null;
    this.closed = false;
    this.device = localStorage.getItem('tt-device') || (() => { const d = `phone-${Math.random().toString(36).slice(2, 10)}`; localStorage.setItem('tt-device', d); return d; })();
  }

  #set(state, message = '') { this.state = state; this.onState?.(state, message); }

  async connect() {
    const Peer = await loadPeer();
    this.#set('connecting');
    if (!this.peer || this.peer.destroyed) {
      this.peer = await new Promise((resolve, reject) => {
        const peer = new Peer({ debug: 1 });
        peer.once('open', () => resolve(peer));
        peer.once('error', (err) => { peer.destroy(); reject(new Error(friendlyPeerError(err))); });
      });
      this.peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') { this.#set(this.everConnected ? 'reconnecting' : 'failed', friendlyPeerError(err)); if (this.everConnected) this.#retry(); }
        else console.warn('Connection problem', err.type, err);
      });
      this.peer.on('disconnected', () => { if (!this.closed) setTimeout(() => this.peer && !this.peer.destroyed && this.peer.reconnect(), 2000); });
    }
    const conn = this.peer.connect(hostId(this.code), { reliable: true });
    this.conn = conn;
    conn.on('open', () => {
      this.everConnected = true;
      this.#set('connected');
      this.send({ t: 'hello', device: this.device, playerId: this.playerId });
      if (this.playerId && this.stream) this.#call();
    });
    conn.on('data', (msg) => {
      if (msg?.t === 'claimed') { this.playerId = msg.playerId; if (this.stream) this.#call(); }
      if (msg?.t === 'bye') { this.closed = true; this.leave(); this.#set('ended', msg.reason); }
      this.onMessage?.(msg);
    });
    conn.on('close', () => { if (this.conn === conn && !this.closed) { this.#set('reconnecting', 'Lost the connection to the host. Reconnecting…'); this.#retry(); } });
  }

  #retry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => { if (!this.closed) this.connect().catch((err) => { this.#set('reconnecting', err.message); this.#retry(); }); }, 3000);
  }

  send(msg) { try { if (this.conn?.open) { this.conn.send(msg); return true; } } catch (e) { console.warn(e); } return false; }

  claim(playerId) { this.playerId = playerId; this.send({ t: 'claim', playerId }); }

  async startMic() {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(window.isSecureContext ? 'This browser can’t use the microphone.' : 'The microphone only works when the app is opened from its secure https:// link.');
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.stream.getAudioTracks().forEach((t) => (t.enabled = !this.muted));
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const level = meter(this.ctx, this.ctx.createMediaStreamSource(this.stream));
      const loop = () => { this.onLevel?.(this.muted ? 0 : level() / 255); this.raf = requestAnimationFrame(loop); };
      loop();
    } catch { /* the meter is decoration */ }
    await this.#wakeLock();
    if (this.playerId && this.conn?.open) this.#call();
  }

  #call() {
    try { this.call?.close(); } catch { /* fine */ }
    this.call = this.peer.call(hostId(this.code), this.stream, { metadata: { playerId: this.playerId } });
  }

  setMuted(muted) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    this.send({ t: 'mute', muted });
  }

  async #wakeLock() {
    if (!('wakeLock' in navigator)) return;
    const get = async () => { try { this.lock = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ } };
    await get();
    this.relock = () => { if (document.visibilityState === 'visible' && !this.closed) get(); };
    document.addEventListener('visibilitychange', this.relock);
  }

  leave() {
    this.closed = true;
    clearTimeout(this.retryTimer);
    cancelAnimationFrame(this.raf);
    try { this.call?.close(); } catch { /* fine */ }
    try { this.conn?.close(); } catch { /* fine */ }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.ctx?.close().catch(() => {});
    this.lock?.release().catch(() => {});
    document.removeEventListener('visibilitychange', this.relock);
    setTimeout(() => { try { this.peer?.destroy(); } catch { /* fine */ } }, 300);
  }
}

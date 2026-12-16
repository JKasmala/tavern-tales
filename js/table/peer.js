// Connecting phones to the host device. Uses WebRTC through PeerJS: a free public
// "matchmaking" server introduces the devices, then audio and messages go directly
// between them (or through a relay when a network blocks direct connections).
// Nothing is stored on that server, and API keys never leave the host device.

const PEERJS = 'https://esm.sh/peerjs@1.5.4';
const QRCODE = 'https://esm.sh/qrcode@1.5.4';
const PREFIX = 'tavern-tales-table-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

let peerLib;
export async function loadPeer() {
  if (!peerLib) {
    try { peerLib = (await import(PEERJS)).Peer; } catch {
      throw new Error('Could not load the connection library. Phones as microphones needs an internet connection.');
    }
  }
  return peerLib;
}

export function newCode() {
  const a = new Uint32Array(6);
  crypto.getRandomValues(a);
  return Array.from(a, (v) => ALPHABET[v % ALPHABET.length]).join('');
}
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const hostId = (code) => PREFIX + cleanCode(code);

export function joinLink(code) {
  return `${location.origin}${location.pathname}#/join/${cleanCode(code)}`;
}

// Phones can only use the microphone on https:// pages (or localhost on the same device).
export const canPhonesJoinHere = () => location.protocol === 'https:';

export async function qrSvg(text) {
  try {
    const QR = (await import(QRCODE)).default;
    return await QR.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2b1d12', light: '#fffaf0' } });
  } catch { return ''; }
}

export function friendlyPeerError(err) {
  const t = err?.type || '';
  if (t === 'peer-unavailable') return 'No table found with that code. Check the code on the host screen, and that the table is open.';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Could not reach the connection server. Check the internet connection and try again.';
  if (t === 'browser-incompatible') return 'This browser can’t connect devices. Try Chrome or Safari.';
  return err?.message || 'Connection problem.';
}

// Small RMS meter for a stream, 0-255.
export function meter(ctx, source) {
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  source.connect(an);
  const buf = new Uint8Array(an.fftSize);
  return () => {
    an.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += ((v - 128) / 128) ** 2;
    return Math.min(255, Math.sqrt(sum / buf.length) * 255 * 4);
  };
}

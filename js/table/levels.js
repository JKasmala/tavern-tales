// Who is talking? When the players' phones are the microphones, each phone hears its
// own player much louder than everyone else. While recording, the host samples how loud
// each phone is 4 times a second. After transcription, each line is credited to the
// phone that was loudest (compared with how loud that phone usually gets) while it was said.

export const STEP_MS = 250;

export class LevelLog {
  constructor(step = STEP_MS) { this.step = step; this.tracks = {}; }

  // ms: position in the recording (paused time not counted). levels: { playerId: 0-255 }
  add(ms, levels) {
    const i = Math.max(0, Math.round(ms / this.step));
    for (const [pid, v] of Object.entries(levels)) {
      const a = (this.tracks[pid] ||= []);
      while (a.length < i) a.push(0);
      a[i] = Math.max(a[i] || 0, Math.max(0, Math.min(255, Math.round(v))));
    }
  }

  get size() { return Object.keys(this.tracks).length; }

  // Compact form for saving with the session (base64 of one byte per sample).
  toJSON() {
    const tracks = {};
    for (const [pid, a] of Object.entries(this.tracks)) {
      let bin = '';
      const bytes = Uint8Array.from(a, (v) => v || 0);
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      tracks[pid] = btoa(bin);
    }
    return { step: this.step, tracks };
  }
}

function decode(levels) {
  if (!levels?.tracks) return null;
  const tracks = {};
  for (const [pid, v] of Object.entries(levels.tracks)) {
    if (typeof v === 'string') { const bin = atob(v); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); tracks[pid] = a; }
    else tracks[pid] = v;
  }
  return Object.keys(tracks).length ? { step: levels.step || STEP_MS, tracks } : null;
}

// How loud each phone gets when its own player talks: the 90th percentile of its non-silent samples.
function references(tracks) {
  const ref = {};
  for (const [pid, a] of Object.entries(tracks)) {
    const vals = Array.from(a).filter((v) => v > 2).sort((x, y) => x - y);
    ref[pid] = Math.max(10, vals.length ? vals[Math.floor(vals.length * 0.9)] : 10);
  }
  return ref;
}

// For each utterance: { playerId, strength } or null when no phone clearly stood out.
// offsetMs: where these utterances start within the recording (for live clips).
export function attribute(levels, utterances, offsetMs = 0) {
  const L = decode(levels);
  if (!L) return utterances.map(() => null);
  const ref = references(L.tracks);
  const pids = Object.keys(L.tracks);
  return utterances.map((u) => {
    const i0 = Math.max(0, Math.floor((offsetMs + u.start) / L.step));
    const i1 = Math.max(i0 + 1, Math.ceil((offsetMs + u.end) / L.step));
    const scores = pids.map((pid) => {
      const a = L.tracks[pid];
      let sum = 0, n = 0;
      for (let i = i0; i < i1 && i < a.length; i++) { sum += a[i]; n++; }
      return { pid, score: n ? sum / n / ref[pid] : 0 };
    }).sort((x, y) => y.score - x.score);
    const [top, second = { score: 0 }] = scores;
    if (!top || top.score < 0.2) return null;
    const ratio = top.score / Math.max(0.02, second.score);
    return ratio >= 1.6 ? { playerId: top.pid, strength: ratio } : null;
  });
}

// Turn per-line credits into a voice → person match for each speaker label.
// Returns { map: { label: playerId }, suggestions: [{ speaker, playerId, confidence, reason }], perLine }
export function matchFromPhones(levels, utterances, playersById) {
  const perLine = attribute(levels, utterances);
  const byLabel = {};
  utterances.forEach((u, i) => {
    const d = Math.max(1, u.end - u.start);
    const b = (byLabel[u.speaker] ||= { total: 0, votes: {} });
    b.total += d;
    if (perLine[i]) b.votes[perLine[i].playerId] = (b.votes[perLine[i].playerId] || 0) + d;
  });
  const map = {};
  const suggestions = [];
  for (const [label, b] of Object.entries(byLabel)) {
    const ranked = Object.entries(b.votes).sort((x, y) => y[1] - x[1]);
    const voted = ranked.reduce((s, [, v]) => s + v, 0);
    if (!ranked.length || !playersById[ranked[0][0]]) continue;
    const [pid, v] = ranked[0];
    const share = v / voted, coverage = voted / b.total;
    if (share < 0.6 || coverage < 0.25) continue;
    map[label] = pid;
    const p = playersById[pid];
    suggestions.push({ speaker: label, playerId: pid, confidence: share >= 0.8 && coverage >= 0.4 ? 'high' : 'medium',
      reason: `Loudest on ${p.realName || p.characterName || 'their'}${p.realName || p.characterName ? '’s' : ''} phone for ${Math.round(share * 100)}% of these lines`, fromPhones: true });
  }
  return { map, suggestions, perLine };
}

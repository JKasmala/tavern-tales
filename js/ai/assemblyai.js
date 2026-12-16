// AssemblyAI: turns a recording into a transcript with "Speaker A / B / C…" labels.
// Called directly from the browser with the user's own key.
const BASE = 'https://api.assemblyai.com';

async function call(key, path, opts = {}) {
  const res = await fetch(BASE + path, { ...opts, headers: { authorization: key, ...(opts.headers || {}) } });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { error: text }; }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error('AssemblyAI rejected the API key. Check it in Settings.');
    throw new Error(`AssemblyAI error (${res.status}): ${body.error || text}`);
  }
  return body;
}

export async function testKey(key) {
  // Listing transcripts is free and only needs a valid key.
  await call(key, '/v2/transcript?limit=1');
  return true;
}

export async function upload(key, blob, onProgress) {
  onProgress?.('Uploading audio…');
  const { upload_url } = await call(key, '/v2/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: blob });
  return upload_url;
}

// speakers: how many people were at the table. AssemblyAI uses it as a hard
// ceiling and a floor, which noticeably improves accuracy at a big table.
export async function submit(key, audioUrl, speakers) {
  const n = Math.max(1, Math.min(10, speakers || 2));
  const body = {
    audio_url: audioUrl,
    speaker_labels: true,
    punctuate: true,
    format_text: true,
    speaker_options: { min_speakers_expected: Math.max(1, n - 2), max_speakers_expected: n },
  };
  const { id } = await call(key, '/v2/transcript', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return id;
}

export async function poll(key, id, onProgress, signal) {
  for (;;) {
    if (signal?.aborted) throw new Error('Stopped');
    const t = await call(key, `/v2/transcript/${id}`);
    if (t.status === 'completed') return t;
    if (t.status === 'error') throw new Error(`Transcription failed: ${t.error}`);
    onProgress?.(t.status === 'queued' ? 'Waiting in line at AssemblyAI…' : 'Listening to the recording and telling voices apart…');
    await new Promise((r) => setTimeout(r, 5000));
  }
}

export function toUtterances(t) {
  return (t.utterances || []).map((u, i) => ({ i, speaker: u.speaker, text: u.text, start: u.start, end: u.end }));
}

// Short clip → text (used by the 🎤 button when the browser has no speech recognition).
export async function transcribeClip(key, blob, onProgress) {
  const url = await upload(key, blob, onProgress);
  const { id } = await call(key, '/v2/transcript', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audio_url: url }) });
  const t = await poll(key, id, onProgress);
  return t.text || '';
}

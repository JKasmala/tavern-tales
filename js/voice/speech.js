// Read aloud (built-in device voices, free and offline) and voice questions.
import { transcribeClip } from '../ai/assemblyai.js';

const synth = window.speechSynthesis;
let current = null; // { el, sentences, idx, cancelled, onEnd }

export const canSpeak = !!synth;

export function voices() {
  return synth ? synth.getVoices().filter((v) => /^en/i.test(v.lang) || synth.getVoices().length < 15) : [];
}
export function onVoicesChanged(fn) { if (synth) synth.addEventListener?.('voiceschanged', fn); }

function splitSentences(text) {
  return (text.match(/[^.!?…\n]+[.!?…]*["”’)]*\s*/g) || [text]).map((s) => s.trim()).filter(Boolean);
}

// Speak text. If `el` is given, its paragraphs are re-rendered with the sentence
// being spoken highlighted.
export function speak(text, settings, { el, onEnd, onState } = {}) {
  if (!synth) return;
  stopSpeaking();
  const sentences = splitSentences(text.replace(/[*#_]/g, ''));
  const job = { sentences, idx: 0, cancelled: false, onEnd, onState, el, original: el?.innerHTML };
  current = job;
  const voice = synth.getVoices().find((v) => v.voiceURI === settings.ttsVoice);
  const next = () => {
    if (job.cancelled) return;
    if (job.idx >= sentences.length) { finish(job); return; }
    const u = new SpeechSynthesisUtterance(sentences[job.idx]);
    if (voice) u.voice = voice;
    u.rate = Number(settings.ttsRate) || 1;
    u.pitch = Number(settings.ttsPitch) || 1;
    u.onstart = () => highlight(job);
    u.onend = () => { job.idx++; next(); };
    u.onerror = () => { job.idx++; next(); };
    synth.speak(u);
  };
  onState?.('playing');
  next();
}

function highlight(job) {
  if (!job.el) return;
  const s = job.sentences[job.idx];
  const walker = document.createTreeWalker(job.el, NodeFilter.SHOW_TEXT);
  job.el.querySelectorAll('mark.speaking').forEach((m) => m.replaceWith(...m.childNodes));
  job.el.normalize();
  const probe = s.slice(0, 40);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const at = n.data.indexOf(probe);
    if (at >= 0) {
      const range = document.createRange();
      range.setStart(n, at);
      range.setEnd(n, Math.min(n.data.length, at + s.length));
      const mark = document.createElement('mark');
      mark.className = 'speaking';
      range.surroundContents(mark);
      if (!document.documentElement.classList.contains('reduce-motion')) mark.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      break;
    }
  }
}

function finish(job) {
  if (job.el && job.original != null) job.el.innerHTML = job.original;
  if (current === job) current = null;
  job.onState?.('stopped');
  job.onEnd?.();
}

export function pauseSpeaking() { if (synth?.speaking) { synth.pause(); current?.onState?.('paused'); } }
export function resumeSpeaking() { if (synth?.paused) { synth.resume(); current?.onState?.('playing'); } }
export function stopSpeaking() {
  if (!synth) return;
  if (current) { current.cancelled = true; finish(current); }
  synth.cancel();
}
export const isSpeaking = () => !!current;

// A 🔊 / ⏸ / ⏹ control bar for any block of text.
export function speakControls(id) {
  if (!canSpeak) return '';
  return `<span class="row speak-ctl" data-speak="${id}">
    <button class="btn gold small" data-act="play" aria-label="Read aloud">🔊 Read aloud</button>
    <button class="btn ghost small hidden" data-act="pause" aria-label="Pause">⏸ Pause</button>
    <button class="btn ghost small hidden" data-act="resume" aria-label="Resume">▶ Resume</button>
    <button class="btn ghost small hidden" data-act="stop" aria-label="Stop">⏹ Stop</button></span>`;
}

export function wireSpeakControls(root, getText, getSettings) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.speak-ctl button');
    if (!b) return;
    const bar = b.closest('.speak-ctl');
    const id = bar.dataset.speak;
    const set = (state) => {
      bar.querySelector('[data-act=play]').classList.toggle('hidden', state !== 'stopped');
      bar.querySelector('[data-act=pause]').classList.toggle('hidden', state !== 'playing');
      bar.querySelector('[data-act=resume]').classList.toggle('hidden', state !== 'paused');
      bar.querySelector('[data-act=stop]').classList.toggle('hidden', state === 'stopped');
    };
    const act = b.dataset.act;
    if (act === 'play') {
      root.querySelectorAll('.speak-ctl').forEach((other) => other !== bar && other.querySelector('[data-act=stop]:not(.hidden)')?.click());
      speak(getText(id), getSettings(), { el: root.querySelector(`[data-speak-text="${id}"]`), onState: set });
    } else if (act === 'pause') pauseSpeaking();
    else if (act === 'resume') resumeSpeaking();
    else if (act === 'stop') stopSpeaking();
  });
}

// ---------- Listening ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canRecognize = !!SR;

// Returns a controller: { stop() } and calls onResult(text) once a question is heard.
export function listen(settings, { onResult, onError, onState }) {
  if (SR) {
    const r = new SR();
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = false;
    let finalText = '';
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript; else interim += e.results[i][0].transcript;
      }
      onState?.('hearing', finalText + interim);
    };
    r.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') onError?.(new Error(`Microphone: ${e.error}`)); };
    r.onend = () => { onState?.('idle'); if (finalText.trim()) onResult(finalText.trim()); };
    r.start();
    onState?.('listening');
    return { stop: () => r.stop() };
  }
  // Fallback: record a short clip and send it to AssemblyAI.
  let rec, stream, chunks = [], stopped = false;
  (async () => {
    try {
      if (!settings.assemblyKey) throw new Error('Voice questions on this browser need your AssemblyAI key (Settings).');
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try {
          onState?.('thinking', 'Working out what you said…');
          const text = await transcribeClip(settings.assemblyKey, new Blob(chunks, { type: rec.mimeType }), (m) => onState?.('thinking', m));
          onState?.('idle');
          if (text.trim()) onResult(text.trim());
        } catch (err) { onState?.('idle'); onError?.(err); }
      };
      rec.start();
      onState?.('listening', 'Listening… tap the mic again when you’re done.');
      setTimeout(() => !stopped && rec.state === 'recording' && rec.stop(), 20000);
    } catch (err) { onState?.('idle'); onError?.(err); }
  })();
  return { stop: () => { stopped = true; if (rec?.state === 'recording') rec.stop(); } };
}

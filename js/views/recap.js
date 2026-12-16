import { db } from '../db.js';
import { esc, md, d20, divider, toast, fmtDate, displayName, $ } from '../ui.js';
import * as claude from '../ai/claude.js';
import { speak, stopSpeaking, speakControls, wireSpeakControls, listen, canSpeak } from '../voice/speech.js';

export const key = 'recap';

const STOP = new Set('the a an and or but of to in on at for with what who whom whose when where why how was were is are did do does we our us you your i me my it its that this those these there their they them he she his her be been have has had about from into as by can could would should will any some name called again remember last time tell'.split(' '));

async function load(cid) {
  const [campaign, players, lore, sessions] = await Promise.all([
    db.get('campaigns', cid), db.by('players', 'campaignId', cid), db.by('lore', 'campaignId', cid), db.by('sessions', 'campaignId', cid)]);
  return { campaign, players, lore, sessions: sessions.filter((s) => s.summary).sort((a, b) => a.number - b.number), all: sessions };
}

// Find transcript passages that share the question's keywords.
function findExcerpts(question, sessions, players) {
  const words = question.toLowerCase().match(/[a-z0-9']{3,}/g)?.filter((w) => !STOP.has(w)) || [];
  if (!words.length) return '';
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const hits = [];
  for (const s of sessions) {
    const us = s.utterances || [];
    us.forEach((u, i) => {
      const t = u.text.toLowerCase();
      const score = words.reduce((n, w) => n + (t.includes(w) ? (w.length > 5 ? 2 : 1) : 0), 0);
      if (score) hits.push({ s, i, score });
    });
  }
  hits.sort((a, b) => b.score - a.score);
  let out = '', used = new Set();
  for (const h of hits.slice(0, 14)) {
    const k = `${h.s.id}:${Math.floor(h.i / 4)}`;
    if (used.has(k)) continue;
    used.add(k);
    const us = h.s.utterances.slice(Math.max(0, h.i - 2), h.i + 3);
    out += `\n[Session ${h.s.number}]\n${us.map((u) => `${displayName(byId[u.playerId || h.s.speakerMap?.[u.speaker]], 'both') || `Speaker ${u.speaker}`}: ${u.text}`).join('\n')}\n`;
    if (out.length > 9000) break;
  }
  return out;
}

export async function render({ cid, state }) {
  const { campaign, sessions } = await load(cid);
  const chat = (await db.get('chats', cid))?.messages || [];
  const last = sessions.at(-1);
  return `
  <div class="crumb">${esc(campaign.name)}</div>
  <div class="topbar"><h1>Previously On…</h1></div>
  ${sessions.length ? '' : `<div class="tip">Once you’ve recorded and summarized a session, this is where you get the recap and can ask questions about the story so far.</div>`}
  <div class="row"><button class="ribbon" id="make-recap" ${sessions.length ? '' : 'disabled'}>📜 ${campaign.recap ? 'Write a fresh recap' : 'Tell us the story so far'}</button>
    ${campaign.recap ? `<span class="small muted">Last written ${fmtDate(campaign.recap.at)}${campaign.recap.through ? `, up to session ${campaign.recap.through}` : ''}${last && campaign.recap.through < last.number ? ' · <strong>new sessions since then</strong>' : ''}</span>` : ''}</div>
  <div class="scroll ${campaign.recap ? '' : 'hidden'}" id="scroll">
    <div class="row end" style="margin-top:-14px">${speakControls('recap')}</div>
    <div class="prose" id="recap-text" data-speak-text="recap">${md(campaign.recap?.text || '')}</div>
  </div>
  ${divider()}
  <div class="row between"><h2 style="margin:0">Ask the Chronicler</h2>
    <label class="row small" style="margin:0;font-family:inherit;color:var(--ink)"><input type="checkbox" id="convo"> Conversation mode (keeps listening)</label></div>
  <p class="muted small">Ask anything: “What was the blacksmith’s name?”, “What did we promise the elf?”, “How much gold does Thorn have?” Tap 🎤 to ask out loud.</p>
  <div class="chat" id="chat">${chat.map(bubble).join('')}</div>
  <div class="small muted" id="hearing" aria-live="polite" style="min-height:1.4em;margin:6px 4px"></div>
  <form class="composer" id="ask">
    <button type="button" class="btn icon round mic" id="mic" aria-label="Ask out loud">🎤</button>
    <textarea id="q" rows="1" placeholder="Ask about the campaign…" aria-label="Your question"></textarea>
    <button class="btn" type="submit">Ask</button>
  </form>
  ${chat.length ? '<div class="row end" style="margin-top:8px"><button class="btn ghost small" id="clear-chat">Clear conversation</button></div>' : ''}`;
}

function bubble(m) {
  return m.role === 'user' ? `<div class="msg user">${esc(m.content)}</div>` : `<div class="msg bot">${md(m.content)}</div>`;
}

export function bind(root, { cid, state }) {
  let listening = null;
  let busy = false;
  const settings = () => state.settings;

  wireSpeakControls(root, () => $('#recap-text', root).innerText, settings);

  $('#make-recap', root).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    stopSpeaking();
    btn.disabled = true;
    const scroll = $('#scroll', root);
    const out = $('#recap-text', root);
    scroll.classList.remove('hidden');
    out.innerHTML = `<p class="muted">${d20(28, 'loading-die')} The Chronicler is consulting the tomes…</p>`;
    try {
      const data = await load(cid);
      const text = await claude.recap(state.settings, data, (snap) => (out.innerHTML = md(snap)));
      out.innerHTML = md(text);
      data.campaign.recap = { text, at: Date.now(), through: data.sessions.at(-1)?.number || 0 };
      await db.put('campaigns', data.campaign);
      if (state.settings.autoRead) root.querySelector('[data-speak=recap] [data-act=play]')?.click();
    } catch (err) {
      out.innerHTML = `<p class="warn-box">${esc(err.message)}</p>`;
      toast(err.message, 'err');
    } finally { btn.disabled = false; }
  });

  async function ask(question) {
    if (!question.trim() || busy) return;
    busy = true;
    stopSpeaking();
    const record = (await db.get('chats', cid)) || { id: cid, campaignId: cid, messages: [] };
    record.messages.push({ role: 'user', content: question.trim() });
    const chat = $('#chat', root);
    chat.insertAdjacentHTML('beforeend', bubble(record.messages.at(-1)));
    chat.insertAdjacentHTML('beforeend', `<div class="msg bot" id="pending">${d20(22, 'loading-die')}</div>`);
    const pending = $('#pending', root);
    pending.scrollIntoView({ block: 'nearest' });
    try {
      const data = await load(cid);
      const excerpts = findExcerpts(question, data.all, data.players);
      // Keep the last 12 messages so long chats stay fast and cheap.
      const history = record.messages.slice(-12);
      const text = await claude.answer(state.settings, { ...data, excerpts }, history, (snap) => (pending.innerHTML = md(snap)));
      pending.removeAttribute('id');
      pending.innerHTML = md(text);
      record.messages.push({ role: 'assistant', content: text });
      await db.put('chats', record);
      const again = () => { if ($('#convo', root)?.checked) startListening(); };
      if (state.settings.autoRead && canSpeak) speak(text, state.settings, { onEnd: again });
      else again();
    } catch (err) {
      record.messages.pop();
      pending.innerHTML = `<span class="small">⚠️ ${esc(err.message)}</span>`;
      pending.removeAttribute('id');
    } finally { busy = false; }
  }

  $('#ask', root).addEventListener('submit', (e) => { e.preventDefault(); const q = $('#q', root); ask(q.value); q.value = ''; });
  $('#q', root).addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#ask', root).requestSubmit(); } });

  function startListening() {
    if (listening) return;
    const mic = $('#mic', root);
    const hearing = $('#hearing', root);
    stopSpeaking();
    listening = listen(state.settings, {
      onState: (st, text) => {
        mic.classList.toggle('listening', st === 'listening' || st === 'hearing');
        hearing.textContent = st === 'idle' ? '' : text || (st === 'listening' ? 'Listening…' : '');
        if (st === 'idle') listening = null;
      },
      onResult: (text) => { listening = null; ask(text); },
      onError: (err) => { listening = null; mic.classList.remove('listening'); toast(err.message, 'err'); },
    });
  }
  $('#mic', root).addEventListener('click', () => { if (listening) { listening.stop(); } else startListening(); });

  root.addEventListener('click', async (e) => {
    if (e.target.id === 'clear-chat') { await db.del('chats', cid); $('#chat', root).innerHTML = ''; e.target.remove(); }
  });

  return () => { listening?.stop(); };
}

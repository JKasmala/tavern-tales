import { db } from '../db.js';
import { esc, seal, fmtTime, toast, displayName, textOn, $, $$ } from '../ui.js';
import { sessionAudio } from '../audio/recorder.js';
import { startJob, summarize } from './session.js';

export const key = 'mapping';

export async function render({ cid, sid, state }) {
  const s = await db.get('sessions', sid);
  if (!s?.utterances) throw new Error('This session has no transcript yet.');
  const players = (await db.by('players', 'campaignId', cid)).sort((a, b) => a.order - b.order);
  const mode = state.settings.nameDisplay;
  const labels = [...new Set(s.utterances.map((u) => u.speaker))].sort();
  const counts = Object.fromEntries(labels.map((l) => [l, s.utterances.filter((u) => u.speaker === l).length]));
  labels.sort((a, b) => counts[b] - counts[a]);
  const sugg = Object.fromEntries((s.speakerSuggestions || []).map((m) => [m.speaker, m]));
  const map = s.speakerMap || {};
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));

  const block = (l) => {
    const lines = s.utterances.filter((u) => u.speaker === l);
    // Show the longest few lines: they say the most about who's talking.
    const samples = [...lines].sort((a, b) => b.text.length - a.text.length).slice(0, 4).sort((a, b) => a.start - b.start);
    const p = byId[map[l]];
    const g = sugg[l];
    return `<div class="card speaker-row" data-label="${esc(l)}" style="--c:${p?.color || 'var(--line)'}">
      <div class="row between"><h3>Voice ${esc(l)} <span class="small muted">· ${counts[l]} lines</span></h3>
        <select data-map="${esc(l)}" aria-label="Who is voice ${esc(l)}" style="max-width:280px">
          <option value="">— Not sure / ignore —</option>
          ${players.map((pl) => `<option value="${pl.id}" ${map[l] === pl.id ? 'selected' : ''}>${esc(displayName(pl, mode))}</option>`).join('')}
        </select></div>
      ${g?.playerId && byId[g.playerId] && g.fromPhones ? `<p class="small muted">📱 Matched by phone: <strong>${esc(displayName(byId[g.playerId], mode))}</strong> (${g.confidence} confidence) — ${esc(g.reason)}</p>` : ''}
      ${g?.playerId && byId[g.playerId] && !g.fromPhones ? `<p class="small muted">🔮 Claude’s guess: <strong>${esc(displayName(byId[g.playerId], mode))}</strong> (${g.confidence} confidence) — ${esc(g.reason)}</p>` : ''}
      <ul class="samples">${samples.map((u) => `<li><button class="btn ghost small" data-play="${u.start}" data-end="${u.end}" aria-label="Play this line">▶ ${fmtTime(u.start)}</button><span>“${esc(u.text.length > 220 ? `${u.text.slice(0, 220)}…` : u.text)}”</span></li>`).join('')}</ul>
    </div>`;
  };

  return `
  <div class="crumb"><a href="#/c/${cid}/session/${sid}">← Session ${s.number}</a></div>
  <div class="topbar">${seal(s.number)}<h1>Who’s Who?</h1></div>
  <div class="tip">The app heard <strong>${labels.length} different voices</strong>. For each one, play a line or two and pick who it is.
    If the app split one person into two voices, just pick the same person for both and they’ll be merged.
    You can still fix single lines later in the transcript.</div>
  <div id="blocks">${labels.map(block).join('')}</div>
  <div class="card sticky-bar"><div class="row between">
    <div id="legend" class="row"></div>
    <button class="btn" id="save">Save &amp; write the summary</button></div></div>`;
}

export function bind(root, { cid, sid, state }) {
  let s, players;
  const ready = Promise.all([db.get('sessions', sid), db.by('players', 'campaignId', cid)]).then(([a, b]) => { s = a; players = b; legend(); });
  const audio = new Audio();
  let stopAt = null;
  sessionAudio(sid).then((b) => { if (b) audio.src = URL.createObjectURL(b); });
  audio.addEventListener('timeupdate', () => { if (stopAt != null && audio.currentTime >= stopAt) { audio.pause(); stopAt = null; } });

  function current() {
    return Object.fromEntries($$('select[data-map]', root).filter((x) => x.value).map((x) => [x.dataset.map, x.value]));
  }
  function legend() {
    const map = current();
    const byId = Object.fromEntries(players.map((p) => [p.id, p]));
    const used = new Set(Object.values(map));
    const missing = players.filter((p) => (!s.present?.length || s.present.includes(p.id)) && !used.has(p.id));
    $('#legend', root).innerHTML = missing.length
      ? `<span class="small muted">Not matched yet: ${missing.map((p) => `<span class="tag" style="--c:${p.color};--fg:${textOn(p.color)}">${esc(displayName(p, 'character'))}</span>`).join(' ')}</span>`
      : '<span class="pill ok">Everyone at the table is matched</span>';
    $$('.speaker-row', root).forEach((row) => row.style.setProperty('--c', byId[map[row.dataset.label]]?.color || 'var(--line)'));
  }

  root.addEventListener('change', async (e) => { await ready; if (e.target.dataset.map != null) legend(); });
  root.addEventListener('click', async (e) => {
    await ready;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.play != null) {
      if (!audio.src) return toast('The recording isn’t on this device.', 'err');
      audio.currentTime = Number(b.dataset.play) / 1000;
      stopAt = Math.min(Number(b.dataset.end) / 1000, audio.currentTime + 10);
      audio.play();
    } else if (b.id === 'save') {
      s.speakerMap = current();
      await db.put('sessions', s);
      if (!state.settings.claudeKey) { toast('Voices saved. Add your Claude key in Settings to write the summary.', 'err'); s.status = 'summarizing'; s.error = 'Add your Claude API key in Settings, then tap Try again.'; await db.put('sessions', s); location.hash = `#/c/${cid}/session/${sid}`; return; }
      startJob(sid, summarize);
      location.hash = `#/c/${cid}/session/${sid}`;
    }
  });
  return () => { audio.pause(); if (audio.src) URL.revokeObjectURL(audio.src); };
}

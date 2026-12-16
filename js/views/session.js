import { db, uid } from '../db.js';
import { esc, textOn, d20, seal, md, fmtTime, fmtDate, toast, confirmDialog, displayName, speakerTag, corners, divider, $ } from '../ui.js';
import { sessionAudio } from '../audio/recorder.js';
import * as aai from '../ai/assemblyai.js';
import * as claude from '../ai/claude.js';
import { speakControls, wireSpeakControls } from '../voice/speech.js';
import { applyChange, changeLabel, history, historyList, wireHistory } from '../changes.js';
import { matchFromPhones } from '../table/levels.js';

export const key = 'session';

// Keeps work running if the user leaves the page; the page re-attaches when it comes back.
const jobs = new Map(); // sessionId -> { promise, message }

export async function render({ cid, sid, state }) {
  const s = await db.get('sessions', sid);
  if (!s) throw new Error('That session could not be found.');
  const players = await db.by('players', 'campaignId', cid);
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const mode = state.settings.nameDisplay;
  const job = jobs.get(sid);
  const pending = (s.sheetChanges || []).filter((c) => !c.decided);
  const made = await history(cid, { sessionId: sid });

  const head = `
  <div class="crumb"><a href="#/c/${cid}/sessions">← Sessions</a> · ${esc(state.campaign.name)}</div>
  <div class="topbar">${seal(s.number)}<h1>${esc(s.title || `Session ${s.number}`)}</h1></div>
  <p class="muted">${fmtDate(s.date)}${s.durationMs ? ` · ${fmtTime(s.durationMs)} recorded` : ''}${s.fileName ? ` · ${esc(s.fileName)}` : ''}
    · ${(s.present || []).map((id) => byId[id]).filter(Boolean).map((p) => speakerTag(p, mode)).join(' ')}</p>`;

  // Work in progress
  if (job || ['recorded', 'transcribing', 'summarizing'].includes(s.status)) {
    const failed = s.error && !job;
    return `${head}
    <div class="card framed" style="text-align:center">${corners()}
      ${failed ? `<h2>That didn’t work</h2><p class="warn-box" style="text-align:left">${esc(s.error)}</p>
        <button class="btn" id="retry">Try again</button>`
      : `${d20(70, 'loading-die')}<h2 class="fell" id="progress">${esc(job?.message || 'Getting ready…')}</h2>
        <p class="muted">A 3–4 hour session usually takes 2–10 minutes. You can leave this screen; just keep the app open.</p>`}
    </div>
    <div class="card"><h3>Recording</h3><audio id="player" controls preload="metadata" style="width:100%"></audio></div>`;
  }

  if (s.status === 'mapping') {
    return `${head}<div class="card framed">${corners()}<h2>Who’s who?</h2>
      <p>The transcript is ready. Next, match each voice to a person at the table. ${s.speakerSuggestions ? 'Claude has made its best guesses to start you off.' : ''}</p>
      <a class="btn" href="#/c/${cid}/session/${sid}/map">Match the voices</a></div>`;
  }

  // Summarized
  const lines = (s.utterances || []).map((u) => {
    const p = byId[u.playerId || s.speakerMap?.[u.speaker]];
    const color = p?.color || '#888';
    return `<div class="line" style="--c:${color}" data-i="${u.i}">
      <div class="who">${lineTag(p, u, mode)}
        <span class="time"><button class="btn ghost small" style="min-height:24px;padding:0 6px" data-seek="${u.start}">▶ ${fmtTime(u.start)}</button></span></div>
      <div class="text">${esc(u.text)}</div></div>`;
  }).join('');

  return `${head}
  ${pending.length ? `<div class="card framed" id="changes">${corners()}<h2>Suggested sheet changes</h2>
    <p class="muted">Claude spotted these in the session. Press Apply to add them to the character sheets, or Skip.</p>
    ${pending.map((c) => `<div class="change" data-cid="${c.id}">
      ${byId[c.playerId] ? speakerTag(byId[c.playerId], 'character') : '<span class="pill">Unknown</span>'}
      <div class="desc">${esc(c.description)}<div class="small muted">${changeLabel(c)}</div></div>
      <div class="acts"><button class="btn small" data-approve="${c.id}">Apply</button><button class="btn ghost small" data-reject="${c.id}">Skip</button></div></div>`).join('')}
    <div class="row end" style="margin-top:10px"><button class="btn gold small" id="approve-all">Apply all</button></div></div>` : ''}

  <div class="card" id="made">
    <div class="row between"><h2>Sheet changes this session</h2><a class="btn ghost small" href="#/c/${cid}/party">Open character sheets</a></div>
    <p class="small muted">Made automatically, during play (🎙️) and from the summary (📜). Undo anything that’s wrong, or edit the sheets by hand at any time.</p>
    <div id="made-list">${historyList(made, byId)}</div>
  </div>

  <div class="card framed">${corners()}
    <div class="row between"><h2>Session Summary</h2>${speakControls('summary')}</div>
    <div class="prose fell" style="font-size:1.08rem" data-speak-text="summary">${md(s.summary || '')}</div>
    ${s.keyEvents?.length ? `${divider()}<h3>Key moments</h3><ul>${s.keyEvents.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
    ${s.openThreads?.length ? `<h3>Loose threads</h3><ul>${s.openThreads.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
  </div>

  <div class="card"><div class="row between"><h2>Transcript</h2>
    <div class="row"><a class="btn ghost small" href="#/c/${cid}/session/${sid}/map">Re-match voices</a>
    <button class="btn ghost small" id="resummarize">Rewrite summary</button></div></div>
    <p class="small muted">${s.autoMatched ? '📱 Voices were matched using everyone’s phones. ' : ''}Tap a name to fix who said a line. Tap ▶ to hear that moment.</p>
    <audio id="player" controls preload="metadata" style="width:100%;margin-bottom:12px"></audio>
    <div class="transcript ${state.settings.transcriptStyle}">${lines || '<p class="muted">No transcript.</p>'}</div>
  </div>
  <div class="row end"><button class="btn ghost small" id="delete">Delete this session</button></div>`;
}

function lineTag(p, u, mode) {
  const color = p?.color || '#888';
  return `<button class="tag" style="--c:${color};--fg:${textOn(color)};border:0;cursor:pointer" data-reassign="${u.i}" title="Change who said this">${p ? esc(displayName(p, mode)) : `Speaker ${esc(u.speaker)}`}</button>`;
}

// ---------- The pipeline: audio → transcript → (user matches voices) → summary ----------
export async function transcribe(sid, report) {
  const { getSettings } = await import('../db.js');
  const settings = await getSettings();
  let s = await db.get('sessions', sid);
  if (!settings.assemblyKey) throw new Error('Add your AssemblyAI key in Settings, then come back and tap Try again.');
  s.status = 'transcribing'; s.error = null; await db.put('sessions', s);
  if (!s.transcriptId) {
    const audio = await sessionAudio(sid);
    if (!audio || !audio.size) throw new Error('No audio was saved for this session.');
    report(`Uploading ${(audio.size / 1e6).toFixed(1)} MB of audio…`);
    const url = await aai.upload(settings.assemblyKey, audio);
    s.transcriptId = await aai.submit(settings.assemblyKey, url, (s.present || []).length || 7);
    await db.put('sessions', s);
  }
  const t = await aai.poll(settings.assemblyKey, s.transcriptId, report);
  s = await db.get('sessions', sid);
  s.utterances = aai.toUtterances(t);
  if (!s.utterances.length) throw new Error('No speech was found in the recording.');
  if (!s.durationMs && t.audio_duration) s.durationMs = t.audio_duration * 1000;
  const all = await db.by('players', 'campaignId', s.campaignId);
  const players = all.filter((p) => !s.present?.length || s.present.includes(p.id));
  const byId = Object.fromEntries(all.map((p) => [p.id, p]));
  const labels = [...new Set(s.utterances.map((u) => u.speaker))];
  let phoneMap = {};
  // Recorded with the players' phones: credit lines by which phone heard them loudest.
  if (s.levels) {
    report('Working out who is who from the phones…');
    const m = matchFromPhones(s.levels, s.utterances, byId);
    phoneMap = m.map;
    s.speakerSuggestions = m.suggestions;
    s.speakerMap = { ...m.map };
    // A single line the voice-splitter got wrong, but one phone clearly heard: credit that phone.
    s.utterances.forEach((u, i) => { const a = m.perLine[i]; if (a && a.strength >= 2.5 && byId[a.playerId] && m.map[u.speaker] !== a.playerId) u.playerId = a.playerId; });
  }
  // Ask Claude for a first guess at any voices the phones didn't settle (optional if no key yet).
  const unsettled = labels.filter((l) => !phoneMap[l]);
  if (settings.claudeKey && unsettled.length) {
    report('Claude is working out who is who…');
    try {
      const guesses = (await claude.suggestSpeakers(settings, s.utterances, players)).filter((g) => unsettled.includes(g.speaker));
      s.speakerSuggestions = [...(s.speakerSuggestions || []), ...guesses];
      s.speakerMap = { ...Object.fromEntries(guesses.filter((g) => g.playerId).map((g) => [g.speaker, g.playerId])), ...(s.speakerMap || {}) };
    } catch (err) { console.warn(err); }
  }
  // Every voice that speaks more than a few lines was matched by the phones: skip "Match the voices".
  const total = s.utterances.reduce((n, u) => n + (u.end - u.start), 0) || 1;
  const minor = (l) => s.utterances.filter((u) => u.speaker === l).reduce((n, u) => n + (u.end - u.start), 0) / total < 0.02;
  const settled = s.levels && labels.every((l) => phoneMap[l] || minor(l));
  s.status = settled && settings.autoMatchVoices && settings.claudeKey ? 'summarizing' : 'mapping';
  if (s.status === 'summarizing') s.autoMatched = true;
  await db.put('sessions', s);
}

export async function summarize(sid, report) {
  const { getSettings } = await import('../db.js');
  const settings = await getSettings();
  let s = await db.get('sessions', sid);
  s.status = 'summarizing'; s.error = null; await db.put('sessions', s);
  report('Claude is reading the session and writing it up…');
  const [campaign, players, lore, all] = await Promise.all([
    db.get('campaigns', s.campaignId), db.by('players', 'campaignId', s.campaignId),
    db.by('lore', 'campaignId', s.campaignId), db.by('sessions', 'campaignId', s.campaignId)]);
  const previous = all.filter((x) => x.number < s.number && x.summary).sort((a, b) => a.number - b.number);
  // Changes already made this session (live, or by an earlier summary) are not repeated.
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const alreadyApplied = (await history(s.campaignId, { sessionId: sid })).filter((e) => !e.undone)
    .map((e) => `${byId[e.playerId]?.characterName || 'Someone'}: ${changeLabel(e)} (${e.description})`);
  const rolls = (await db.by('rolls', 'campaignId', s.campaignId)).filter((r) => r.sessionId === sid).sort((a, b) => a.at - b.at);
  const res = await claude.summarizeSession(settings, { campaign, session: s, players, lore, previous, alreadyApplied, rolls });
  s = await db.get('sessions', sid);
  Object.assign(s, {
    title: res.title, summary: res.summary, keyEvents: res.keyEvents, openThreads: res.openThreads,
    sheetChanges: res.sheetChanges.filter((c) => players.some((p) => p.id === c.playerId)).map((c) => ({ ...c, id: uid(), decided: false })),
    status: 'summarized', summarizedAt: Date.now(),
  });
  await db.put('sessions', s);
  if (settings.autoApply) {
    report('Updating character sheets…');
    for (const c of s.sheetChanges) { await applyChange(c, { source: 'summary', sessionId: sid }); c.decided = true; c.applied = true; }
    await db.put('sessions', s);
  }
  // Lore: merge by name (new details are appended), tagged with this session.
  for (const l of res.lore) {
    const existing = lore.find((x) => x.name.toLowerCase() === l.name.toLowerCase());
    if (existing) { if (!existing.details.includes(l.details)) existing.details += `\n(Session ${s.number}) ${l.details}`; await db.put('lore', existing); }
    else await db.put('lore', { id: uid(), campaignId: s.campaignId, type: l.type, name: l.name, details: l.details, firstSession: s.number });
  }
  campaign.updatedAt = Date.now();
  await db.put('campaigns', campaign);
}

export function startJob(sid, fn) {
  if (jobs.has(sid)) return jobs.get(sid).promise;
  const job = { message: 'Getting ready…' };
  job.promise = fn(sid, (m) => { job.message = m; const el = document.getElementById('progress'); if (el) el.textContent = m; })
    .catch(async (err) => {
      const s = await db.get('sessions', sid);
      if (s) { s.error = err.message; await db.put('sessions', s); }
      toast(err.message, 'err');
    })
    .finally(async () => {
      jobs.delete(sid);
      // Voices were matched by the phones: go straight on to the summary.
      if (fn === transcribe) { const after = await db.get('sessions', sid); if (after?.status === 'summarizing' && !after.error) startJob(sid, summarize); }
      if (location.hash.includes(sid)) window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  jobs.set(sid, job);
  return job.promise;
}

export function bind(root, { cid, sid, state, rerender }) {
  let s;
  const ready = db.get('sessions', sid).then((x) => (s = x));

  ready.then(async () => {
    // Kick off work that's due.
    if (!jobs.has(sid) && !s.error) {
      if (s.status === 'recorded' || s.status === 'transcribing') startJob(sid, transcribe);
      else if (s.status === 'summarizing') startJob(sid, summarize);
    }
    const player = $('#player', root);
    if (player) {
      const audio = await sessionAudio(sid);
      if (audio) player.src = URL.createObjectURL(audio); else player.replaceWith(Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'No audio saved on this device.' }));
    }
  });

  wireSpeakControls(root, () => s?.summary || '', () => state.settings);

  async function refreshMade() {
    const el = $('#made-list', root);
    if (!el) return;
    const players = await db.by('players', 'campaignId', cid);
    el.innerHTML = historyList(await history(cid, { sessionId: sid }), Object.fromEntries(players.map((p) => [p.id, p])));
  }
  wireHistory(root, refreshMade);

  root.addEventListener('click', async (e) => {
    await ready;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'retry') {
      s.error = null; await db.put('sessions', s);
      startJob(sid, s.utterances?.length && s.speakerMap ? summarize : transcribe); rerender();
    } else if (b.dataset.seek != null) {
      const pl = $('#player', root); if (pl) { pl.currentTime = Number(b.dataset.seek) / 1000; pl.play(); }
    } else if (b.dataset.approve || b.dataset.reject) {
      const c = s.sheetChanges.find((x) => x.id === (b.dataset.approve || b.dataset.reject));
      if (b.dataset.approve) await applyChange(c, { source: 'summary', sessionId: sid });
      c.decided = true; c.applied = !!b.dataset.approve;
      await db.put('sessions', s);
      b.closest('.change').remove();
      if (b.dataset.approve) { toast('Character sheet updated'); refreshMade(); }
      if (!s.sheetChanges.some((x) => !x.decided)) $('#changes', root)?.remove();
    } else if (b.id === 'approve-all') {
      for (const c of s.sheetChanges.filter((x) => !x.decided)) { await applyChange(c, { source: 'summary', sessionId: sid }); c.decided = true; c.applied = true; }
      await db.put('sessions', s); toast('All changes applied'); $('#changes', root)?.remove(); refreshMade();
    } else if (b.dataset.reassign != null) {
      reassign(b, Number(b.dataset.reassign));
    } else if (b.id === 'resummarize') {
      if (await confirmDialog('Ask Claude to write this session’s summary again? Sheet changes already made are kept and not repeated.', 'Rewrite')) { startJob(sid, summarize); rerender(); }
    } else if (b.id === 'delete') {
      if (await confirmDialog(`Delete session ${s.number}, its recording and transcript? This cannot be undone.`, 'Delete')) {
        await db.delBy('chunks', 'sessionId', sid); await db.del('sessions', sid);
        toast('Session deleted'); location.hash = `#/c/${cid}/sessions`;
      }
    }
  });

  async function reassign(btn, i) {
    const players = await db.by('players', 'campaignId', cid);
    const byId = Object.fromEntries(players.map((p) => [p.id, p]));
    const u = s.utterances.find((x) => x.i === i);
    const sel = document.createElement('select');
    sel.innerHTML = `<option value="">Choose who said this…</option>${players.map((p) => `<option value="${p.id}">${esc(displayName(p, state.settings.nameDisplay))}</option>`).join('')}`;
    sel.style.maxWidth = '220px';
    btn.replaceWith(sel);
    sel.focus();
    const restore = () => {
      if (!sel.isConnected) return;
      const p = byId[u.playerId || s.speakerMap?.[u.speaker]];
      const line = sel.closest('.line');
      line.style.setProperty('--c', p?.color || '#888');
      sel.outerHTML = lineTag(p, u, state.settings.nameDisplay);
    };
    sel.addEventListener('change', async () => {
      if (sel.value) { u.playerId = sel.value; await db.put('sessions', s); toast('Line updated'); }
      restore();
    });
    sel.addEventListener('blur', () => setTimeout(restore, 150));
  }
}

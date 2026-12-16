import { db, uid, getSettings, saveSettings } from '../db.js';
import { esc, runeCircle, fmtTime, toast, confirmDialog, displayName, textOn, $ } from '../ui.js';
import { SessionRecorder } from '../audio/recorder.js';
import { LiveUpdater } from '../audio/live.js';
import { history, historyList, wireHistory, changeLabel } from '../changes.js';
import { setRollSession } from '../dice.js';
import { getHub, openTable } from '../table/hub.js';
import { joinLink, canPhonesJoinHere, qrSvg } from '../table/peer.js';
import { LevelLog, STEP_MS, attribute } from '../table/levels.js';

export const key = 'record';

// The recording lives outside the page, so it keeps going while you look at
// character sheets or lore during the game.
let active = null; // { recorder, session, live, levels, timers }
export const isRecording = () => !!active;

export async function render({ cid, state }) {
  const players = (await db.by('players', 'campaignId', cid)).sort((a, b) => a.order - b.order);
  const sessions = await db.by('sessions', 'campaignId', cid);
  const unfinished = sessions.find((s) => s.status === 'recording' && s.id !== active?.session.id);
  const next = sessions.reduce((m, s) => Math.max(m, s.number), 0) + 1;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return `
  <div class="crumb">${esc(state.campaign.name)}</div>
  <div class="topbar"><h1>Record Session ${next}</h1></div>
  ${unfinished ? `<div class="warn-box">Session ${unfinished.number} was still recording when the app closed. Its audio up to that point is saved.
     <div class="row" style="margin-top:8px"><button class="btn small" id="finish-old" data-sid="${unfinished.id}">Finish &amp; transcribe it</button>
</div></div>` : ''}
  <div class="card table-card" id="table-card">${tableCard(players, state.settings)}</div>
  <div class="card framed recorder" id="recorder">
    <div class="field"><label>Who’s at the table today?</label>
      <div class="present-list">${players.map((p) => `<label style="--c:${p.color}"><input type="checkbox" value="${p.id}" checked> ${esc(p.avatar?.startsWith('data:') ? '' : p.avatar)} ${esc(displayName(p, state.settings.nameDisplay))}</label>`).join('')}</div>
      <p class="small muted">Getting this right helps the app tell the voices apart.</p></div>
    <div class="rune-wrap" id="rune">${runeCircle()}
      <div class="center"><button class="btn big-rec round" id="rec-btn" aria-label="Start recording">● Start</button></div></div>
    <div class="timer" id="timer" aria-live="polite">0:00</div>
    <div class="row" style="justify-content:center;margin:10px 0" id="rec-controls"></div>
    <div class="tip" style="text-align:left">🎙️ <strong>Best results:</strong> put the phone or laptop in the middle of the table, away from dice trays and snacks. Audio saves to this device every 30 seconds.</div>
    ${isIOS ? `<div class="warn-box" style="text-align:left">📱 <strong>iPhone/iPad:</strong> keep this app open and on screen while recording. iOS stops recording if the screen locks or you switch apps. As a backup, you can record with the Voice Memos app and import the file below.</div>` : `<p class="small muted">Keep this app open while recording; the screen will stay awake.</p>`}
  </div>
  <div class="card" id="live-card" ${active ? '' : 'hidden'}>
    <div class="row between"><h2>Live sheet updates</h2><a class="btn ghost small" href="#/c/${cid}/party">Open character sheets</a></div>
    <p class="live-status" id="live-status" aria-live="polite">${esc(active?.live?.status || '')}</p>
    <p class="small muted">Damage, healing, gold, loot, level ups and conditions are applied as they come up in play. Anything wrong? Tap <strong>Undo</strong>, or fix the sheet by hand at any time.</p>
    <div id="live-log"></div>
  </div>
  <div class="card"><h3>Already have a recording?</h3>
    <p class="muted">Import an audio file (for example from your phone’s voice recorder) and it will be transcribed the same way.</p>
    <input type="file" id="import-audio" accept="audio/*,video/*,.m4a,.mp3,.wav,.ogg,.webm,.aac">
  </div>`;
}

function hostMicId(players, settings) {
  const v = settings.hostMic || 'dm';
  if (v === 'none') return 'none';
  if (v === 'dm') return players.find((p) => p.role === 'dm')?.id || 'none';
  return players.some((p) => p.id === v) ? v : 'none';
}

function tableCard(players, settings) {
  const hub = getHub();
  const secureNote = canPhonesJoinHere() ? '' : `<p class="warn-box small">Phones can only use their microphones when the app is opened from its secure <strong>https://</strong> link, for example once it’s online with GitHub Pages (see the README). On this address, you can still try it with a second browser window on this computer.</p>`;
  if (!hub?.isOpen) {
    return `<div class="row between"><h2 style="margin:0">📱 Phones as microphones</h2></div>
      <p>Everyone joins on their own phone and it becomes their microphone. The app hears each person clearly and knows who said what, so voices get matched for you. Players also get their character sheet, dice and the combat order on their phone.</p>
      ${secureNote}
      <button class="btn gold" id="open-table" ${active ? 'disabled' : ''}>Open the table</button>
      ${active ? '<p class="small muted">Open the table before you press Start next time; this recording uses this device’s microphone.</p>' : ''}`;
  }
  const micId = hostMicId(players, settings);
  return `<div class="row between"><h2 style="margin:0">📱 The table is open</h2><button class="btn ghost small" id="close-table" ${active ? 'disabled title="End the session first"' : ''}>Close the table</button></div>
    <div class="join-box">
      <div class="qr" id="qr" aria-label="QR code to join"></div>
      <div style="flex:1;min-width:220px">
        <div class="small cinzel">Table code</div>
        <div class="big-code" aria-label="Table code ${hub.code.split('').join(' ')}">${hub.code}</div>
        <p class="small">On each phone, scan the QR code, or open the app and choose <strong>Join a table</strong>, then type the code.</p>
        <div class="row" style="flex-wrap:nowrap"><input readonly value="${esc(joinLink(hub.code))}" aria-label="Join link" id="join-link"><button class="btn ghost small" id="copy-link">Copy</button></div>
      </div>
    </div>
    ${secureNote}
    <div class="field" style="max-width:420px;margin-top:10px"><label for="host-mic">This device’s own microphone picks up</label>
      <select id="host-mic" ${active ? 'disabled' : ''}><option value="none" ${micId === 'none' ? 'selected' : ''}>Nobody (leave it off)</option>
      ${players.map((p) => `<option value="${p.id}" ${p.id === micId ? 'selected' : ''}>${esc(displayName(p, settings.nameDisplay))}</option>`).join('')}</select>
      <p class="small muted">Usually the DM, if this device sits by them and they don’t join with a phone.</p></div>
    <h3>At the table</h3>
    <ul class="members" id="members"></ul>`;
}

function membersHtml(hub, byId) {
  const list = hub.list();
  const local = hub.local && byId[hub.local.playerId];
  const items = list.map((m) => {
    const p = byId[m.playerId];
    const color = p?.color || '#888';
    return `<li style="--c:${color}" data-peer="${esc(m.peerId)}">
      ${p ? `<span class="tag" style="--c:${color};--fg:${textOn(color)}">${esc(displayName(p, 'both'))}</span>` : '<span class="muted">Choosing who they are…</span>'}
      <span class="lvl"><i style="width:${Math.round((m.level / 255) * 100)}%"></i></span>
      <span class="small muted">${m.muted ? '🔇 muted' : m.hasAudio ? '🎙️' : 'no mic yet'}</span>
      <button class="btn ghost small icon" data-kick="${esc(m.peerId)}" aria-label="Remove this phone">✕</button></li>`;
  });
  if (local) items.push(`<li style="--c:${local.color}"><span class="tag" style="--c:${local.color};--fg:${textOn(local.color)}">${esc(displayName(local, 'both'))}</span>
    <span class="lvl"><i style="width:${Math.round((hub.local.level() / 255) * 100)}%"></i></span><span class="small muted">💻 this device</span></li>`);
  return items.join('') || '<li class="muted small">No phones yet. They appear here as they join.</li>';
}

export function bind(root, { cid }) {
  const present = () => [...root.querySelectorAll('.present-list input:checked')].map((i) => i.value);
  const controls = (html) => ($('#rec-controls', root).innerHTML = html);
  const recBtn = $('#rec-btn', root);
  const rune = $('#rune', root);

  // ---------- phones as microphones ----------
  let players = [];
  let unsub = null;
  let meterTimer = null;
  const byId = () => Object.fromEntries(players.map((p) => [p.id, p]));
  async function drawTable() {
    players = (await db.by('players', 'campaignId', cid)).sort((a, b) => a.order - b.order);
    const settings = await getSettings();
    $('#table-card', root).innerHTML = tableCard(players, settings);
    const hub = getHub();
    unsub?.(); unsub = null; clearInterval(meterTimer);
    if (!hub?.isOpen) return;
    qrSvg(joinLink(hub.code)).then((svg) => { const q = $('#qr', root); if (q) q.innerHTML = svg || `<div class="big-code small">${hub.code}</div>`; });
    const drawMembers = () => { const el = $('#members', root); if (el) el.innerHTML = membersHtml(hub, byId()); };
    drawMembers();
    meterTimer = setInterval(drawMembers, 300);
    unsub = hub.onUpdate((h) => {
      if (!h.isOpen) { drawTable(); return; }
      drawMembers();
      // Tick whoever joins as being at the table (before recording starts).
      if (!active) for (const m of h.list()) { const box = root.querySelector(`.present-list input[value="${m.playerId}"]`); if (box) box.checked = true; }
    });
  }
  drawTable();

  async function newSession(source) {
    const sessions = await db.by('sessions', 'campaignId', cid);
    const number = sessions.reduce((m, s) => Math.max(m, s.number), 0) + 1;
    return db.put('sessions', { id: uid(), campaignId: cid, number, date: Date.now(), status: 'recording', source, present: present(), durationMs: 0 });
  }

  // Point the running recorder's callbacks at this page's elements.
  function attach() {
    const { recorder, session } = active;
    recorder.onLevel = (l) => rune.style.setProperty('--lvl', l.toFixed(2));
    recorder.onTick = (ms) => { $('#timer', root).textContent = fmtTime(ms); session.durationMs = ms; };
    recorder.onError = (err) => toast(`Recording problem: ${err.message}`, 'err');
    const paused = recorder.state === 'paused';
    $('#recorder', root).classList.toggle('recording', !paused);
    recBtn.textContent = paused ? 'Paused' : '● REC';
    recBtn.disabled = true;
    $('#timer', root).textContent = fmtTime(recorder.elapsed);
    controls(`<button class="btn gold" id="pause">${paused ? '▶ Resume' : '⏸ Pause'}</button><button class="btn" id="stop">⏹ End session</button>`);
    root.querySelectorAll('.present-list input').forEach((i) => (i.checked = session.present.includes(i.value)));
    $('.present-list', root).style.pointerEvents = 'none';
    $('h1', root).textContent = `Recording Session ${session.number}`;
    $('#live-card', root).hidden = false;
    if (active.live) {
      active.live.onStatus = (text, kind) => { const el = $('#live-status', root); if (el) { el.textContent = text; el.dataset.kind = kind; } };
      active.live.onStatus(active.live.status, active.live.statusKind);
    }
    showLog();
  }

  async function showLog() {
    const el = $('#live-log', root);
    if (!el || !active) return;
    const [entries, players] = await Promise.all([history(cid, { sessionId: active.session.id }), db.by('players', 'campaignId', cid)]);
    el.innerHTML = historyList(entries, Object.fromEntries(players.map((p) => [p.id, p])));
  }
  wireHistory(root, showLog);
  const onPlayerChanged = () => showLog();
  window.addEventListener('tt:player-changed', onPlayerChanged);

  async function begin() {
    if (!present().length) return toast('Tick at least one person who is at the table.', 'err');
    let session;
    try {
      session = await newSession('mic');
      const recorder = new SessionRecorder(session.id);
      active = { recorder, session };
      attach();
      const hub = getHub();
      let stream = null;
      if (hub?.isOpen) {
        const settings = await getSettings();
        const micId = hostMicId(players, settings);
        try { await hub.useLocalMic(micId); } catch (err) { toast(`This device’s microphone is off: ${err.message}`, 'err'); }
        stream = hub.mixStream;
        session.source = 'phones';
      }
      await recorder.start(0, 0, stream);
      session.mime = recorder.mime;
      await db.put('sessions', session);
      setRollSession(session.id);
      let whoSaid = null;
      if (hub?.isOpen) {
        // Log how loud each phone is, to credit lines to the right person.
        active.levels = new LevelLog();
        active.timers = [
          setInterval(() => { if (recorder.state === 'recording' && hub.isOpen) active.levels.add(recorder.now(), hub.levels()); }, STEP_MS),
          setInterval(() => saveLevels(), 30_000),
        ];
        hub.setStatus({ recording: true, paused: false });
        const names = Object.fromEntries(players.map((p) => [p.id, p.role === 'dm' ? 'Dungeon Master' : (p.characterName || p.realName)]));
        whoSaid = (utts, start) => attribute(active?.levels, utts, start).map((a) => (a ? names[a.playerId] : null));
      }
      active.live = new LiveUpdater(session, recorder.stream, recorder.mime, { onChange: liveToast, now: () => recorder.now(), whoSaid });
      attach();
      active.live.start();
      document.body.classList.add('is-recording');
      drawTable();
    } catch (err) {
      active?.timers?.forEach(clearInterval);
      active = null;
      setRollSession(null);
      if (session) { await db.del('sessions', session.id); }
      $('#recorder', root).classList.remove('recording');
      recBtn.disabled = false; recBtn.textContent = '● Start'; controls('');
      $('.present-list', root).style.pointerEvents = '';
      toast(err.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow it in your browser settings and try again.' : err.message, 'err');
    }
  }

  if (active) attach();
  recBtn.addEventListener('click', () => begin());
  root.addEventListener('click', async (e) => {
    const id = e.target.closest('button')?.id;
    if (id === 'pause' && active) {
      const { recorder } = active;
      if (recorder.state === 'recording') { recorder.pause(); active.live?.pause(); } else { recorder.resume(); active.live?.resume(); }
      getHub()?.isOpen && getHub().setStatus({ paused: recorder.state === 'paused' });
      attach();
    } else if (id === 'stop' && active) {
      if (!(await confirmDialog('End the session and start turning it into a transcript?', 'End session'))) return;
      controls('<span class="muted">Saving…</span>');
      const { recorder, session, live } = active;
      live?.stop(); // the last clip finishes checking in the background
      await recorder.stop();
      active.timers?.forEach(clearInterval);
      if (active.levels?.size) session.levels = active.levels.toJSON();
      const hub = getHub();
      if (hub?.isOpen) { hub.removeLocalMic(); hub.setStatus({ recording: false, paused: false }); }
      setRollSession(null);
      active = null;
      document.body.classList.remove('is-recording');
      session.status = 'recorded';
      await db.put('sessions', session);
      toast('Session saved!');
      location.hash = `#/c/${cid}/session/${session.id}`;
    } else if (id === 'open-table') {
      e.target.disabled = true; e.target.textContent = 'Opening…';
      try { await openTable(cid); } catch (err) { toast(err.message, 'err'); }
      drawTable();
    } else if (id === 'close-table') {
      if (!(await confirmDialog('Close the table? The phones will be disconnected.', 'Close the table'))) return;
      getHub()?.close(); drawTable();
    } else if (id === 'copy-link') {
      try { await navigator.clipboard.writeText($('#join-link', root).value); toast('Join link copied'); } catch { $('#join-link', root).select(); }
    } else if (e.target.closest('[data-kick]')) {
      const peer = e.target.closest('[data-kick]').dataset.kick;
      if (await confirmDialog('Disconnect this phone from the table?', 'Disconnect')) getHub()?.kick(peer);
    } else if (id === 'finish-old') {
      const s = await db.get('sessions', e.target.dataset.sid);
      s.status = 'recorded';
      await db.put('sessions', s);
      location.hash = `#/c/${cid}/session/${s.id}`;
    }
  });

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'host-mic') { await saveSettings({ hostMic: e.target.value }); toast('Saved'); }
  });

  $('#import-audio', root).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!present().length) return toast('Tick who was at the table first.', 'err');
    const s = await newSession('import');
    await db.put('chunks', { id: uid(), sessionId: s.id, index: 0, blob: file, at: Date.now() });
    Object.assign(s, { status: 'recorded', fileName: file.name, mime: file.type, date: file.lastModified || Date.now() });
    await db.put('sessions', s);
    toast('Recording imported');
    location.hash = `#/c/${cid}/session/${s.id}`;
  });

  return () => {
    // Leaving the page keeps recording; just stop updating this page.
    window.removeEventListener('tt:player-changed', onPlayerChanged);
    unsub?.(); clearInterval(meterTimer);
    if (active) {
      active.recorder.onLevel = null; active.recorder.onTick = (ms) => (active.session.durationMs = ms);
      if (active.live) active.live.onStatus = null;
    }
  };
}

// Keep the "who's talking" log safe on the device in case the app closes mid-game.
function saveLevels() {
  if (!active?.levels?.size) return;
  active.session.levels = active.levels.toJSON();
  db.put('sessions', active.session).catch((e) => console.warn(e));
}

// Shown on any screen while recording, so the table hears about changes as they happen.
function liveToast(entry, player) {
  toast(`${player.characterName || player.realName || 'Someone'}: ${changeLabel(entry)}`);
}

window.addEventListener('beforeunload', (e) => { if (active) { e.preventDefault(); e.returnValue = ''; } });

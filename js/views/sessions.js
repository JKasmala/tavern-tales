import { db } from '../db.js';
import { esc, seal, fmtDate, fmtTime, d20 } from '../ui.js';

export const key = 'sessions';

const STATUS = {
  recording: ['Recording…', 'warn'], recorded: ['Waiting to transcribe', 'warn'], transcribing: ['Transcribing…', 'warn'],
  mapping: ['Match the voices', 'warn'], summarizing: ['Writing summary…', 'warn'], summarized: ['Chronicled', 'ok'],
};

export async function render({ cid, state }) {
  const sessions = (await db.by('sessions', 'campaignId', cid)).sort((a, b) => b.number - a.number);
  return `
  <div class="crumb">${esc(state.campaign.name)}</div>
  <div class="topbar"><h1>Sessions</h1><a class="btn" href="#/c/${cid}/record">● Record a session</a></div>
  ${sessions.length ? sessions.map((s) => {
    const [label, kind] = STATUS[s.status] || [s.status, ''];
    return `<a class="card row" href="#/c/${cid}/session/${s.id}" style="text-decoration:none;color:inherit;flex-wrap:nowrap;align-items:flex-start">
      ${seal(s.number)}
      <div style="flex:1;min-width:0">
        <div class="row between"><h3 style="margin:0">${esc(s.title || `Session ${s.number}`)}</h3><span class="pill ${s.error ? '' : kind}">${s.error ? 'Needs attention' : label}</span></div>
        <div class="small muted">${fmtDate(s.date)}${s.durationMs ? ` · ${fmtTime(s.durationMs)}` : ''}</div>
        ${s.summary ? `<p class="fell" style="margin:.4em 0 0">${esc(s.summary.split(/\n/)[0].slice(0, 220))}${s.summary.length > 220 ? '…' : ''}</p>` : ''}
      </div></a>`;
  }).join('') : `<div class="empty">${d20(70)}<p class="fell">No sessions yet. When the party next gathers, tap <strong>Record a session</strong>.</p></div>`}`;
}

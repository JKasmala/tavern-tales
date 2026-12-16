import { db, uid } from '../db.js';
import { esc, d20, toast, confirmDialog, $ } from '../ui.js';

export const key = 'lore';

const TYPES = ['NPC', 'Location', 'Quest', 'Item', 'Faction', 'Fact'];
const ICON = { NPC: '🧝', Location: '🏰', Quest: '📜', Item: '💎', Faction: '⚜️', Fact: '🔎' };

export async function render({ cid, state }) {
  const lore = (await db.by('lore', 'campaignId', cid)).sort((a, b) => a.name.localeCompare(b.name));
  return `
  <div class="crumb">${esc(state.campaign.name)}</div>
  <div class="topbar"><h1>Lore &amp; Legends</h1><button class="btn" id="add">+ Add entry</button></div>
  <p class="muted">People, places, quests and treasures from your sessions. Claude fills this in after each session; you can edit anything.</p>
  <div class="row" style="margin-bottom:10px"><input id="search" type="search" placeholder="Search lore…" aria-label="Search lore" style="max-width:320px"></div>
  <div class="tabs" role="tablist">${['All', ...TYPES].map((t, i) => `<button role="tab" class="${i ? '' : 'active'}" data-type="${t}">${ICON[t] || '✦'} ${t === 'NPC' ? 'NPCs' : t === 'All' ? 'All' : `${t}s`}</button>`).join('')}</div>
  <div class="grid cols-2" id="entries">
    ${lore.map((l) => `<div class="card" data-id="${l.id}" data-t="${l.type}" data-s="${esc(`${l.name} ${l.details}`.toLowerCase())}">
      <div class="row between"><h3 style="margin:0">${ICON[l.type] || '✦'} ${esc(l.name)}</h3><span class="pill">${esc(l.type)}${l.firstSession ? ` · S${l.firstSession}` : ''}</span></div>
      <p style="white-space:pre-line">${esc(l.details)}</p>
      <div class="row end"><button class="btn ghost small" data-edit="${l.id}">Edit</button></div></div>`).join('')}
  </div>
  ${lore.length ? '' : `<div class="empty">${d20(60)}<p class="fell">The tomes are empty… for now.</p></div>`}
  <dialog class="card dialog" id="editor" style="max-width:520px;width:92vw">
    <form method="dialog" id="lore-form">
      <h2 id="ed-title">Lore entry</h2>
      <div class="field"><label for="l-name">Name</label><input id="l-name" required></div>
      <div class="field"><label for="l-type">Type</label><select id="l-type">${TYPES.map((t) => `<option>${t}</option>`).join('')}</select></div>
      <div class="field"><label for="l-details">Details</label><textarea id="l-details" rows="6"></textarea></div>
      <div class="row between"><button type="button" class="btn ghost small" id="l-del">Delete</button>
        <span class="row"><button type="button" class="btn ghost" id="l-cancel">Cancel</button><button class="btn" id="l-save" value="save">Save</button></span></div>
    </form>
  </dialog>`;
}

export function bind(root, { cid, rerender }) {
  const dlg = $('#editor', root);
  let editing = null;
  let type = 'All';
  const filter = () => {
    const q = $('#search', root).value.toLowerCase();
    root.querySelectorAll('#entries > .card').forEach((c) => c.classList.toggle('hidden', (type !== 'All' && c.dataset.t !== type) || (q && !c.dataset.s.includes(q))));
  };
  $('#search', root).addEventListener('input', filter);
  const fromLibrary = sessionStorage.getItem('tt-lore-q');
  if (fromLibrary) { sessionStorage.removeItem('tt-lore-q'); $('#search', root).value = fromLibrary; filter(); }

  const open = async (id) => {
    editing = id ? await db.get('lore', id) : { id: uid(), campaignId: cid, type: 'NPC', name: '', details: '' };
    $('#ed-title', root).textContent = id ? 'Edit entry' : 'New entry';
    $('#l-name', root).value = editing.name;
    $('#l-type', root).value = editing.type;
    $('#l-details', root).value = editing.details;
    $('#l-del', root).classList.toggle('hidden', !id);
    dlg.showModal();
  };

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.type) { type = b.dataset.type; root.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b)); filter(); }
    else if (b.id === 'add') open();
    else if (b.dataset.edit) open(b.dataset.edit);
    else if (b.id === 'l-cancel') dlg.close();
    else if (b.id === 'l-del') {
      dlg.close();
      if (await confirmDialog(`Delete “${editing.name}”?`, 'Delete')) { await db.del('lore', editing.id); toast('Entry deleted'); rerender(); }
    }
  });
  $('#lore-form', root).addEventListener('submit', async () => {
    Object.assign(editing, { name: $('#l-name', root).value.trim(), type: $('#l-type', root).value, details: $('#l-details', root).value.trim() });
    if (!editing.name) return;
    await db.put('lore', editing);
    toast('Saved');
    rerender();
  });
}

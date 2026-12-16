// Rules library: search and browse the free 5th-edition reference (2024 rules: SRD 5.2.1,
// 2014 rules: SRD 5.1), plus the campaign's own lore when opened from a campaign.
// Each campaign picks its edition, optional rules, house rules and shelves hidden from
// players (js/table-rules.js); phones at the table get the same choices from the host.
import { db } from '../db.js';
import { esc, $, $$, toast } from '../ui.js';
import { catsFor, catById, loadCat, loadAll, buildIndex, search, snippet, fold, escRe } from '../srd.js';
import { EDITIONS, EDITION_LIST, editionName, OPTIONS, rulesOf, tableRules, clearTableRules, optValue, optionText, activeOptions, notesFor, saveRules, appliesTo } from '../table-rules.js';
import { roll, rollAndLog } from '../dice.js';
import { showRollCard } from './dice-panel.js';

export const key = 'rules';

const RECENT_KEY = 'tt-lib-recent';
const QUERY_KEY = 'tt-lib-q';
const PEEK_KEY = 'tt-lib-peek'; // looking at the other edition for a while (this tab only)
const DEVICE_ED = 'tt-lib-ed'; // edition on a device with no campaign or table open

const QUICK = {
  2024: [
    ['conditions', 'Conditions'], ['glossary/action', 'Actions'], ['glossary/cover', 'Cover'], ['glossary/opportunity-attacks', 'Opportunity Attacks'],
    ['glossary/grappling', 'Grappling'], ['glossary/death-saving-throw', 'Death Saves'], ['glossary/concentration', 'Concentration'],
    ['glossary/advantage', 'Advantage'], ['glossary/hide', 'Hiding'], ['glossary/short-rest', 'Short Rest'], ['glossary/long-rest', 'Long Rest'],
    ['glossary/jumping', 'Jumping'], ['rules/travel-pace', 'Travel Pace'], ['rules/combat-encounters', 'Building Encounters'], ['rules/multiclassing', 'Multiclassing'],
  ],
  2014: [
    ['conditions', 'Conditions'], ['rules/actions-in-combat', 'Actions'], ['rules/cover', 'Cover'], ['rules/making-an-attack~opportunity-attacks', 'Opportunity Attacks'],
    ['rules/making-an-attack~grappling', 'Grappling'], ['rules/damage-and-healing~death-saving-throws', 'Death Saves'], ['rules/casting-a-spell~concentration', 'Concentration'],
    ['rules/advantage-and-disadvantage', 'Advantage'], ['rules/actions-in-combat~hide', 'Hiding'], ['rules/resting~short-rest', 'Short Rest'], ['rules/resting~long-rest', 'Long Rest'],
    ['rules/movement~jumping', 'Jumping'], ['rules/movement~travel-pace', 'Travel Pace'], ['rules/the-environment', 'Environment'], ['rules/between-adventures', 'Downtime'],
  ],
};

const base = (cid) => (cid ? `#/c/${cid}/rules` : '#/rules');
const href = (cid, cat, id, anchor) => `${base(cid)}/${cat}${id ? `/${encodeURIComponent(id)}${anchor ? `~${anchor}` : ''}` : ''}`;

// Which rules apply here, and which edition is on screen.
//   campaign: opened from a campaign on this device; its owner chooses the rules.
//   table: a player's phone that joined a table; the host's choices, read-only, hidden shelves apply.
//   device: no campaign or table; the edition is this device's own choice.
function libState(cid, state) {
  const own = cid ? rulesOf(state.campaign) : null;
  const table = own ? null : tableRules();
  const rules = own || table;
  const tableEd = rules ? rules.edition : (EDITIONS[localStorage.getItem(DEVICE_ED)] ? localStorage.getItem(DEVICE_ED) : '2024');
  const peek = sessionStorage.getItem(PEEK_KEY);
  const ed = rules && EDITIONS[peek] ? peek : tableEd;
  return {
    cid, rules, ed, tableEd, peeking: ed !== tableEd,
    source: own ? 'campaign' : table ? 'table' : 'device',
    tableName: own ? 'This campaign' : table?.campaign || '',
    hidden: new Set(table ? table.hidden : []), // hidden for this viewer
    dmHidden: new Set(own ? own.hidden : []), // hidden from this campaign's players
  };
}

export async function render(ctx) {
  const { cid, cat, state } = ctx;
  const L = ctx.lib = libState(cid, state);
  const joined = L.source === 'table' ? JSON.parse(localStorage.getItem('tt-join') || 'null') : null;
  const crumb = state.campaign ? `<div class="crumb"><a href="#/c/${cid}/party">← ${esc(state.campaign.name)}</a></div>`
    : joined?.code ? `<div class="crumb"><a href="#/join/${esc(joined.code)}">← Back to the table</a></div>` : '<div class="crumb"><a href="#/">← Campaigns</a></div>';
  if (cat === 'table') return renderTable(L);
  if (cat && !catById(cat, L.ed)) {
    return `${crumb}${peekBar(L)}<div class="card warn-box"><h2>Not in the library</h2><p>The ${esc(editionName(L.ed))} have no such shelf.</p><a class="btn" href="${base(cid)}">Open the library</a></div>`;
  }
  if (cat && L.hidden.has(cat)) {
    return `${crumb}<div class="card warn-box"><h2>Shelf closed</h2><p>The DM has hidden ${esc(catById(cat, L.ed).name)} from the players at ${esc(L.tableName)}.</p><a class="btn" href="${base(cid)}">Open the library</a></div>`;
  }
  if (cat && ctx.id) return renderEntry(L, { cat });
  if (cat) return renderCategory(L, { cat });
  return renderHome(L, { crumb, state });
}

// A reminder on every page while looking at the edition the table doesn't play.
function peekBar(L) {
  if (!L.peeking) return '';
  return `<div class="lib-peek" role="status"><span>📕 You’re reading the <strong>${esc(editionName(L.ed))}</strong>. ${esc(L.tableName)} plays the ${esc(editionName(L.tableEd))}.</span>
    <button type="button" class="btn small" data-ed="${L.tableEd}">Back to the ${esc(editionName(L.tableEd))}</button></div>`;
}

function edSwitch(L) {
  const note = L.source === 'device' ? 'Choose the rules you play with.' : L.peeking ? 'Just looking: the table’s rules don’t change.' : `${esc(L.tableName)} plays the ${esc(editionName(L.tableEd))}.`;
  return `<div class="lib-ed"><div class="tabs" role="radiogroup" aria-label="Rules edition">${EDITION_LIST.map((e) =>
    `<button type="button" role="radio" aria-checked="${e.id === L.ed}" class="${e.id === L.ed ? 'active' : ''}" data-ed="${e.id}">${esc(e.name)}${L.rules && e.id === L.tableEd ? ' ✓' : ''}</button>`).join('')}</div>
    <span class="small muted">${note}</span></div>`;
}

const optList = (r, list) => `<ul class="lib-table-list">${list.map((o) => `<li><strong>${esc(o.name)}:</strong> ${esc(optionText(r, o))}</li>`).join('')}</ul>`;
const houseHtml = (text) => text.trim().split(/\n{2,}/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');

// The table's choices, in short, on the library's front page.
function tableCard(L) {
  if (!L.rules) return '';
  const r = L.rules;
  const act = activeOptions(r);
  const own = L.source === 'campaign';
  return `<section class="card lib-table">
    <div class="row between"><h2>⚖️ ${own ? 'Our table’s rules' : `Table rules: ${esc(L.tableName)}`}</h2><a class="btn small ${own ? '' : 'ghost'}" href="${href(L.cid, 'table')}">${own ? 'Choose rules' : 'See all'}</a></div>
    <p class="small">Plays the <strong>${esc(editionName(r.edition))}</strong>${act.length ? `, with ${act.length} table rule${act.length === 1 ? '' : 's'}:` : ' as written.'}${!act.length && own ? ' Tap <em>Choose rules</em> to add optional rules or house rules, or to hide shelves from players.' : ''}</p>
    ${act.length ? optList(r, act) : ''}
    ${r.house.trim() ? `<details class="lib-house"><summary>House rules</summary>${houseHtml(r.house)}</details>` : ''}
    ${own && r.hidden.length ? `<p class="small muted">Hidden from players: ${esc(r.hidden.map((c) => catById(c, r.edition)?.name || c).join(', '))}.</p>` : ''}
  </section>`;
}

// ---------- Home: search, shelves, quick rules ----------
function renderHome(L, { crumb, state }) {
  const { cid } = L;
  const cats = catsFor(L.ed).filter((c) => !L.hidden.has(c.id));
  const quick = QUICK[L.ed].filter(([go]) => !L.hidden.has(go.split('/')[0]));
  return `${crumb}${peekBar(L)}
  <div class="lib-hero">
    <h1>Rules Library</h1>
    <p class="muted fell">The free 5th-edition rules reference: how to play, spells, monsters, classes and treasure${state.campaign ? ', plus your campaign’s lore' : ''}.</p>
    ${edSwitch(L)}
    <div class="lib-search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5 L21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
      <input id="lib-q" type="search" placeholder="Search rules, spells, monsters, items…" aria-label="Search the rules library" autocomplete="off" enterkeyhint="search">
    </div>
  </div>
  <div id="lib-results" aria-live="polite"></div>
  <div id="lib-home">
    ${tableCard(L)}
    <div class="lib-quick" aria-label="Common rules">${quick.map(([go, label]) => `<a class="chip" href="${base(cid)}/${go}">${esc(label)}</a>`).join('')}</div>
    <div id="lib-recent"></div>
    <div class="lib-shelves">
      ${cats.map((c) => `<a class="lib-shelf" href="${href(cid, c.id)}"><span class="ico" aria-hidden="true">${c.icon}</span>
        <span class="t">${esc(c.name)}</span><span class="b">${esc(c.blurb)}</span><span class="n"><span data-count="${c.id}"></span>${L.dmHidden.has(c.id) && !L.peeking ? ' · <span class="lib-badge">Hidden from players</span>' : ''}</span></a>`).join('')}
      ${cid ? `<a class="lib-shelf lore" href="#/c/${cid}/lore"><span class="ico" aria-hidden="true">🗺️</span><span class="t">Campaign Lore</span><span class="b">People, places and quests from your own sessions</span><span class="n" data-count="lore"></span></a>` : ''}
    </div>
    ${about()}
  </div>`;
}

function about() {
  return `<details class="lib-about card">
    <summary>About this content</summary>
    <p><strong>2024 rules.</strong> This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at <a href="https://www.dndbeyond.com/srd" target="_blank" rel="noopener">https://www.dndbeyond.com/srd</a>. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noopener">https://creativecommons.org/licenses/by/4.0/legalcode</a>.</p>
    <p><strong>2014 rules.</strong> This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at <a href="https://dnd.wizards.com/resources/systems-reference-document" target="_blank" rel="noopener">https://dnd.wizards.com/resources/systems-reference-document</a>. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noopener">https://creativecommons.org/licenses/by/4.0/legalcode</a>.</p>
    <p class="small muted">Spells, monsters, items, classes and other structured entries were prepared from the open 5e-bits data set (MIT License). Text was reformatted for this app; tables from the reference documents were rebuilt and may differ in layout. Optional table rules and house rules use this app’s own wording and are not part of either reference. Compatible with fifth edition.</p>
  </details>`;
}

// ---------- Category: filters and a grouped list ----------
function renderCategory(L, { cat }) {
  const { cid } = L;
  const c = catById(cat, L.ed);
  return `<div class="crumb"><a href="${base(cid)}">← Library</a></div>${peekBar(L)}
  <div class="topbar"><h1>${c.icon} ${esc(c.name)}</h1>${L.dmHidden.has(cat) && !L.peeking ? '<span class="lib-badge">Hidden from players</span>' : ''}</div>
  <div class="lib-filterbar">
    <input id="lib-filter" type="search" placeholder="Filter ${esc(c.name.toLowerCase())}…" aria-label="Filter ${esc(c.name)}" autocomplete="off">
    <div id="lib-filters"></div>
  </div>
  <p class="small muted" id="lib-count" aria-live="polite"></p>
  <div id="lib-list" class="lib-list"><p class="muted">Opening the shelf…</p></div>`;
}

// ---------- Entry ----------
function renderEntry(L, { cat }) {
  const { cid } = L;
  const c = catById(cat, L.ed);
  return `<div class="crumb lib-crumbs"><a href="${base(cid)}">Library</a><span aria-hidden="true">›</span><a href="${href(cid, cat)}">${esc(c.name)}</a></div>${peekBar(L)}
  <div id="lib-entry"><p class="muted">Opening the page…</p></div>`;
}

// ---------- The table's rules: chosen on the campaign's device, read-only elsewhere ----------
function renderTable(L) {
  const { cid } = L;
  const back = `<div class="crumb"><a href="${base(cid)}">← Library</a></div>`;
  if (!L.rules) {
    return `${back}<div class="card"><h2>Table rules</h2><p>Each campaign chooses its own rules. Open the library from a campaign (its Rules tab) to choose them, or join a table to see the rules your DM chose.</p></div>`;
  }
  const r = L.rules;
  if (L.source === 'table') {
    const act = activeOptions(r);
    return `${back}<div class="topbar"><h1>⚖️ Table rules</h1></div>
    <div class="card"><p>${esc(L.tableName)} plays the <strong>${esc(editionName(r.edition))}</strong>.</p>
      ${act.length ? `<h3>Table rules</h3>${optList(r, act)}` : ''}
      <p class="small muted">${act.length ? 'Everything else' : 'Everything'} follows the rules as written in the library.</p></div>
    ${r.house.trim() ? `<div class="card"><h2>House rules</h2>${houseHtml(r.house)}</div>` : ''}
    <p class="small muted">These come from the DM’s device when you join the table, and update while you’re connected.</p>
    <button type="button" class="btn ghost small" id="forget-table">Stop using these table rules</button>`;
  }
  const opts = OPTIONS.filter((o) => appliesTo(o, r.edition));
  return `${back}<div class="topbar"><h1>⚖️ Our table’s rules</h1></div>
  <p class="muted">Choose the rules this campaign plays with. Changes save as you go. They show in the library, reach players’ phones at the table straight away, and help the Chronicler answer rules questions your way.</p>
  <div class="card"><h2>Edition</h2>
    <div class="lib-ed-pick" role="radiogroup" aria-label="Edition">
      ${EDITION_LIST.map((e) => `<label class="lib-ed-card${r.edition === e.id ? ' on' : ''}"><input type="radio" name="edition" value="${e.id}" ${r.edition === e.id ? 'checked' : ''}>
        <strong>${esc(e.name)}</strong><span class="small muted">${e.id === '2024' ? 'The current rules: weapon mastery, origin feats, backgrounds that raise ability scores, and a rules glossary.' : 'The original fifth-edition rules: races and subraces with ability bonuses, and the earlier versions of classes, spells and monsters.'}</span></label>`).join('')}
    </div>
  </div>
  <div class="card"><h2>Optional rules</h2>
    <p class="small muted">Common table choices. Anything you change shows as a note on the matching page in the library. ✓ marks the standard rule.</p>
    <div class="lib-opts">${opts.map((o) => {
      const v = optValue(r, o);
      return o.kind === 'toggle'
        ? `<label class="lib-opt"><input type="checkbox" data-opt="${o.id}" ${v ? 'checked' : ''}><span><strong>${esc(o.name)}</strong><span class="small muted" data-opt-text>${esc(v ? o.on : o.off)}${v === o.def ? ' ✓' : ''}</span></span></label>`
        : `<div class="lib-opt"><label for="opt-${o.id}"><strong>${esc(o.name)}</strong></label><select id="opt-${o.id}" data-opt="${o.id}">${o.choices.map(([k, label]) =>
          `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(label)}${k === o.def ? ' ✓' : ''}</option>`).join('')}</select></div>`;
    }).join('')}</div>
  </div>
  <div class="card"><h2>House rules</h2>
    <p class="small muted">Anything else your table does its own way. Leave a blank line between rules.</p>
    <textarea id="house" rows="7" placeholder="Example: A natural 20 on a death saving throw brings you back with 1 hit point." aria-label="House rules">${esc(r.house)}</textarea>
  </div>
  <div class="card"><h2>Hide shelves from players</h2>
    <p class="small muted">Hidden shelves don’t show on players’ phones, and searches there skip them. You still see everything on this device.</p>
    <div class="lib-hide">${catsFor(r.edition).map((c) => `<label class="row"><input type="checkbox" data-hide="${c.id}" ${r.hidden.includes(c.id) ? 'checked' : ''}> ${c.icon} ${esc(c.name)}</label>`).join('')}</div>
  </div>`;
}

export async function bind(root, ctx) {
  const { cid, cat, id } = ctx;
  const L = ctx.lib;
  const go = (path) => { const [p, anchor] = path.split(/[#~]/); const [c, i] = p.split('/'); location.hash = href(cid, c, i, anchor); };
  root.addEventListener('click', (e) => {
    const ed = e.target.closest('[data-ed]');
    if (ed) { e.preventDefault(); setEdition(L, ed.dataset.ed); ctx.rerender(); return; }
    const g = e.target.closest('[data-go]');
    if (g) { e.preventDefault(); go(g.dataset.go); return; }
    const a = e.target.closest('[data-anchor]');
    if (a) { e.preventDefault(); scrollToAnchor(root, a.dataset.anchor); return; }
    const d = e.target.closest('[data-roll]');
    if (d) { e.preventDefault(); rollDice(cid, d.dataset.roll, d.dataset.label || ''); }
  });
  try {
    if (cat === 'table') return bindTable(root, ctx);
    if (cat && (!catById(cat, L.ed) || L.hidden.has(cat))) return;
    if (cat && id) await bindEntry(root, ctx);
    else if (cat) await bindCategory(root, ctx);
    else await bindHome(root, ctx);
  } catch (err) {
    console.error(err);
    const box = $('#lib-entry', root) || $('#lib-list', root) || $('#lib-results', root);
    if (box) box.innerHTML = `<div class="card warn-box"><p>${esc(err.message)}</p><p class="small">If you’re offline, open the library once while online so it can be saved on this device.</p></div>`;
  }
}

function setEdition(L, ed) {
  if (!EDITIONS[ed]) return;
  if (L.source === 'device') { localStorage.setItem(DEVICE_ED, ed); sessionStorage.removeItem(PEEK_KEY); } else if (ed === L.tableEd) sessionStorage.removeItem(PEEK_KEY);
  else sessionStorage.setItem(PEEK_KEY, ed);
  sessionStorage.removeItem(QUERY_KEY);
}

function bindTable(root, ctx) {
  const L = ctx.lib;
  if (L.source === 'table') {
    $('#forget-table', root)?.addEventListener('click', () => { clearTableRules(); sessionStorage.removeItem(PEEK_KEY); toast('This phone uses its own library choices again.'); location.hash = base(L.cid); });
    return null;
  }
  if (L.source !== 'campaign') return null;
  const save = async (patch, quiet) => {
    try { L.rules = await saveRules(L.cid, patch); ctx.state.campaign.rules = L.rules; if (!quiet) toast('Table rules saved'); } catch (err) { toast(err.message, 'err'); }
  };
  root.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'edition') { sessionStorage.removeItem(PEEK_KEY); await save({ edition: t.value }); ctx.rerender(); return; }
    if (t.dataset.opt) {
      const o = OPTIONS.find((x) => x.id === t.dataset.opt);
      const v = o.kind === 'toggle' ? t.checked : t.value;
      await save({ opts: { ...L.rules.opts, [o.id]: v } });
      const txt = t.parentElement.querySelector('[data-opt-text]');
      if (txt) txt.textContent = (v ? o.on : o.off) + (v === o.def ? ' ✓' : '');
      return;
    }
    if (t.dataset.hide) { await save({ hidden: $$('[data-hide]', root).filter((x) => x.checked).map((x) => x.dataset.hide) }); return; }
    if (t.id === 'house') { clearTimeout(timer); await save({ house: t.value }); }
  });
  // House rules also save while typing, without a toast each time.
  let timer;
  $('#house', root).addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => save({ house: e.target.value }, true), 800); });
  return () => { clearTimeout(timer); const h = $('#house', root); if (h && h.value !== L.rules.house) saveRules(L.cid, { house: h.value }).catch(() => {}); };
}

async function rollDice(cid, expr, label) {
  try {
    if (cid) await rollAndLog(cid, { expr, label });
    else showRollCard({ ...roll(expr), whoName: 'Rules library', label });
  } catch (err) { toast(err.message, 'err'); }
}

function scrollToAnchor(root, anchor) {
  const el = root.querySelector(`#${CSS.escape(anchor)}`);
  if (!el) return;
  el.scrollIntoView({ behavior: document.documentElement.classList.contains('reduce-motion') ? 'auto' : 'smooth', block: 'start' });
  el.classList.remove('lib-flash'); void el.offsetWidth; el.classList.add('lib-flash');
}

async function bindHome(root, { cid, lib: L }) {
  const q = $('#lib-q', root);
  const results = $('#lib-results', root);
  const home = $('#lib-home', root);
  const lore = cid ? await db.by('lore', 'campaignId', cid) : [];
  if (cid) { const n = root.querySelector('[data-count="lore"]'); if (n) n.textContent = `${lore.length} ${lore.length === 1 ? 'entry' : 'entries'}`; }
  showRecent(root, L);

  let idx = null;
  const cats = catsFor(L.ed);
  const ready = Promise.all([buildIndex(L.ed), loadAll(L.ed)]).then(([i, lists]) => {
    idx = i;
    lists.forEach((list, k) => { const n = root.querySelector(`[data-count="${cats[k].id}"]`); if (n) n.textContent = `${list.length}`; });
  });
  ready.catch((err) => { results.innerHTML = `<div class="card warn-box"><p>${esc(err.message)}</p></div>`; });

  let timer;
  const run = async () => {
    const text = q.value;
    sessionStorage.setItem(QUERY_KEY, text);
    if (!text.trim()) { results.innerHTML = ''; home.classList.remove('hidden'); return; }
    home.classList.add('hidden');
    if (!idx) { results.innerHTML = '<p class="muted">Opening the library…</p>'; await ready; if (q.value !== text) return; }
    results.innerHTML = renderResults(L, text, search(idx, text, { skip: L.hidden }), searchLore(lore, text));
  };
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
  // Opening a lore result fills the Lore screen's search box.
  results.addEventListener('click', (e) => { const l = e.target.closest('[data-lore-q]'); if (l) sessionStorage.setItem('tt-lore-q', l.dataset.loreQ); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = results.querySelector('a.lib-hit'); if (first) { e.preventDefault(); location.hash = first.getAttribute('href'); } }
    if (e.key === 'Escape') { q.value = ''; run(); }
  });
  const saved = sessionStorage.getItem(QUERY_KEY);
  if (saved) { q.value = saved; run(); }
  if (matchMedia('(min-width: 821px)').matches) q.focus();
}

function searchLore(lore, text) {
  const terms = fold(text.trim()).split(/\s+/).filter(Boolean);
  return lore.filter((l) => { const s = fold(`${l.name} ${l.type} ${l.details || ''}`); return terms.every((t) => s.includes(t)); })
    .sort((a, b) => (fold(a.name).includes(terms[0]) ? 0 : 1) - (fold(b.name).includes(terms[0]) ? 0 : 1)).slice(0, 12);
}

function mark(text, query) {
  const terms = query.trim().split(/\s+/).filter((t) => t.length > 1);
  let h = esc(text);
  if (!terms.length) return h;
  const re = new RegExp(`(${terms.map((t) => escRe(esc(t))).join('|')})`, 'gi');
  return h.replace(re, '<mark>$1</mark>');
}

function renderResults(L, text, hits, lore) {
  const { cid } = L;
  if (!hits.length && !lore.length) {
    return `<div class="empty"><p class="fell">Nothing found for “${esc(text)}”.</p><p class="small">Try fewer words, or a different spelling.</p></div>`;
  }
  const groups = new Map();
  for (const h of hits) {
    if (!groups.has(h.e.cat)) groups.set(h.e.cat, []);
    groups.get(h.e.cat).push(h);
  }
  // Show the shelf with the best match first.
  const order = [...groups.entries()].sort((a, b) => b[1][0].score - a[1][0].score);
  let out = `<p class="small muted">${hits.length + lore.length}${hits.length >= 80 ? '+' : ''} results</p>`;
  if (lore.length) {
    out += `<section class="lib-group"><h2>🗺️ Your campaign’s lore</h2>${lore.map((l) => `
      <a class="lib-hit" href="#/c/${cid}/lore" data-lore-q="${esc(l.name)}"><span class="n">${mark(l.name, text)}</span><span class="s">${esc(l.type)}</span>
      ${l.details ? `<span class="x">${mark(l.details.slice(0, 160), text)}${l.details.length > 160 ? '…' : ''}</span>` : ''}</a>`).join('')}</section>`;
  }
  for (const [cat, list] of order) {
    const c = catById(cat, L.ed);
    out += `<section class="lib-group"><h2>${c.icon} ${esc(c.name)} <span class="small muted">${list.length}</span></h2>${list.slice(0, 12).map((h) => `
      <a class="lib-hit" href="${href(cid, cat, h.e.id, h.anchor)}"><span class="n">${mark(h.isAnchor ? h.aname : h.e.n, text)}</span>
      <span class="s">${h.isAnchor ? `in ${esc(h.e.n)}` : esc(h.e.s || '')}</span>
      ${h.score === 15 ? `<span class="x">${mark(snippet(h.e, text), text)}</span>` : ''}</a>`).join('')}
      ${list.length > 12 ? `<p class="small muted">and ${list.length - 12} more in ${esc(c.name)}…</p>` : ''}</section>`;
  }
  return out;
}

function showRecent(root, L) {
  const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((r) => (r.ed || '2024') === L.ed && catById(r.cat, L.ed) && !L.hidden.has(r.cat)).slice(0, 8);
  if (!recent.length) return;
  $('#lib-recent', root).innerHTML = `<h3 class="lib-sub-h">Recently opened</h3><div class="lib-quick">${recent.map((r) =>
    `<a class="chip" href="${href(L.cid, r.cat, r.id)}">${catById(r.cat, L.ed)?.icon || ''} ${esc(r.n)}</a>`).join('')}</div>`;
}

function remember(e) {
  const ed = e.ed || '2024';
  const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((r) => !(r.cat === e.cat && r.id === e.id && (r.ed || '2024') === ed));
  list.unshift({ cat: e.cat, id: e.id, n: e.n, ed });
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 16)));
}

// ---------- Category ----------
const CR_BANDS = [['0–1', 0, 1], ['2–4', 2, 4], ['5–10', 5, 10], ['11–16', 11, 16], ['17+', 17, 99]];

async function bindCategory(root, { cid, cat, lib: L }) {
  const list = await loadCat(cat, L.ed);
  const state = { text: '', group: '', lvl: '', cls: '', sch: '', type: '', band: '', rar: '', conc: false, ritual: false };
  const uniq = (arr) => [...new Set(arr)].filter(Boolean);
  const groups = uniq(list.map((e) => e.g));
  const sel = (k, label, opts) => `<select data-f="${k}" aria-label="${label}"><option value="">${label}: all</option>${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`;
  const chips = (k, opts) => `<div class="lib-chips" role="group">${[['', 'All'], ...opts].map(([v, l]) => `<button type="button" class="chip${v === '' ? ' on' : ''}" data-chip="${k}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
  let f = '';
  if (cat === 'spells') {
    f = chips('lvl', [['0', 'Cantrip'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [String(n), `${n}`])]) +
      `<div class="row lib-selects">${sel('cls', 'Class', uniq(list.flatMap((e) => e.f.cls)).sort())}${sel('sch', 'School', uniq(list.map((e) => e.f.sch)).sort())}
      <button type="button" class="chip" data-toggle="conc">Concentration</button><button type="button" class="chip" data-toggle="ritual">Ritual</button></div>`;
  } else if (cat === 'monsters') {
    f = chips('band', CR_BANDS.map(([l]) => [l, `CR ${l}`])) + `<div class="row lib-selects">${sel('type', 'Type', uniq(list.map((e) => e.f.type)).sort())}</div>`;
  } else if (cat === 'magic-items') {
    f = chips('rar', groups.map((g) => [g, g])) + `<div class="row lib-selects">${sel('type', 'Kind', uniq(list.map((e) => e.f.cat)).sort())}</div>`;
  } else if (groups.length > 1) {
    f = chips('group', groups.map((g) => [g, g]));
  }
  $('#lib-filters', root).innerHTML = f;

  const listEl = $('#lib-list', root);
  const draw = () => {
    const terms = fold(state.text.trim()).split(/\s+/).filter(Boolean);
    const shown = list.filter((e) => {
      if (state.group && e.g !== state.group) return false;
      if (cat === 'spells') {
        if (state.lvl !== '' && String(e.f.lvl) !== state.lvl) return false;
        if (state.cls && !e.f.cls.includes(state.cls)) return false;
        if (state.sch && e.f.sch !== state.sch) return false;
        if (state.conc && !e.f.c) return false;
        if (state.ritual && !e.f.r) return false;
      }
      if (cat === 'monsters') {
        if (state.type && e.f.type !== state.type) return false;
        if (state.band) { const [, lo, hi] = CR_BANDS.find((b) => b[0] === state.band); if (e.f.cr < lo || e.f.cr > hi) return false; }
      }
      if (cat === 'magic-items') {
        if (state.rar && e.g !== state.rar) return false;
        if (state.type && e.f.cat !== state.type) return false;
      }
      if (terms.length) { const s = fold(`${e.n} ${e.s || ''}`); if (!terms.every((t) => s.includes(t))) return false; }
      return true;
    });
    $('#lib-count', root).textContent = `${shown.length} of ${list.length}`;
    if (!shown.length) { listEl.innerHTML = '<div class="empty"><p class="fell">Nothing on this shelf matches.</p></div>'; return; }
    let out = '', last = null;
    for (const e of shown) {
      if (e.g !== last) { if (last !== null) out += '</div>'; out += `<h2 class="lib-gh">${esc(e.g)}</h2><div class="lib-rows">`; last = e.g; }
      out += `<a class="lib-row" href="${href(cid, cat, e.id)}"><span class="n">${esc(e.n)}</span><span class="s">${esc(e.s || '')}</span></a>`;
    }
    listEl.innerHTML = out + '</div>';
  };
  draw();
  let timer;
  $('#lib-filter', root).addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { state.text = e.target.value; draw(); }, 80); });
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-chip]');
    if (c) {
      state[c.dataset.chip] = c.dataset.v;
      c.parentElement.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
      draw();
    }
    const t = e.target.closest('[data-toggle]');
    if (t) { state[t.dataset.toggle] = !state[t.dataset.toggle]; t.classList.toggle('on', state[t.dataset.toggle]); draw(); }
  });
  root.addEventListener('change', (e) => { if (e.target.dataset.f) { state[e.target.dataset.f] = e.target.value; draw(); } });
}

// ---------- Entry ----------
async function bindEntry(root, { cid, cat, id, lib: L }) {
  const [rawId, anchor] = decodeURIComponent(id).split('~');
  const list = await loadCat(cat, L.ed);
  const k = list.findIndex((e) => e.id === rawId);
  const box = $('#lib-entry', root);
  const c = catById(cat, L.ed);
  if (k < 0) { box.innerHTML = `<div class="card warn-box"><p>That page isn’t in the ${esc(editionName(L.ed))}.</p><a class="btn" href="${href(cid, cat)}">Back to ${esc(c.name)}</a></div>`; return; }
  const e = list[k];
  const prev = list[k - 1], next = list[k + 1];
  const toc = e.a || [];
  const notes = L.rules ? notesFor(L.rules, L.ed, cat, e.id) : [];
  box.innerHTML = `
  <article class="card lib-entry">
    <div class="lib-kicker">${c.icon} ${esc(c.name)}${e.g && e.g !== c.name ? ` · ${esc(e.g)}` : ''}${L.ed === '2014' ? ' · 2014 rules' : ''}</div>
    <h1>${esc(e.n)}</h1>
    ${e.s ? `<p class="lib-subtitle">${esc(e.s)}</p>` : ''}
    ${notes.length ? `<aside class="lib-note"><strong>⚖️ ${L.source === 'campaign' ? 'At our table' : `At ${esc(L.tableName)}`}</strong>${optList(L.rules, notes)}<a class="small" href="${href(cid, 'table')}">All table rules</a></aside>` : ''}
    ${toc.length > 3 ? `<details class="lib-toc"${toc.length < 12 ? ' open' : ''}><summary>On this page</summary><div class="lib-toc-links">${toc.map(([aid, name]) => `<a href="#" data-anchor="${esc(aid)}">${esc(name)}</a>`).join('')}</div></details>` : ''}
    <div class="srd">${e.h}</div>
  </article>
  <nav class="lib-prevnext" aria-label="More in ${esc(c.name)}">
    ${prev ? `<a class="btn ghost" href="${href(cid, cat, prev.id)}">‹ ${esc(prev.n)}</a>` : '<span></span>'}
    ${next ? `<a class="btn ghost" href="${href(cid, cat, next.id)}">${esc(next.n)} ›</a>` : '<span></span>'}
  </nav>`;
  diceButtons($('.srd', box), e.n);
  remember(e);
  if (anchor) requestAnimationFrame(() => scrollToAnchor(root, anchor));
}

// Dice in the text ("2d6 + 5", "Attack Roll: +9") become buttons that roll in the dice tray.
const DICE_RE = /\b(\d*d(?:4|6|8|10|12|20|100))(\s*[+−-]\s*\d+)?\b|((?:Attack Roll|Attack roll):\s*)([+−-]\d+)|([+−-]\d+)(?= to hit)/g;
const DICE_TEST = new RegExp(DICE_RE.source);
function diceButtons(el, label) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement.closest('a, button, th') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) if (DICE_TEST.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    let last = 0;
    const s = node.nodeValue;
    DICE_RE.lastIndex = 0;
    for (const m of s.matchAll(DICE_RE)) {
      frag.append(s.slice(last, m.index));
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dice-link';
      const hit = m[4] || m[5];
      if (hit) {
        if (m[3]) frag.append(m[3]);
        b.textContent = hit;
        b.dataset.roll = `1d20${hit.replace('−', '-')}`;
      } else {
        b.textContent = m[0];
        b.dataset.roll = m[0].replace(/\s+/g, '').replace('−', '-');
      }
      b.dataset.label = label;
      b.title = `Roll ${b.dataset.roll}`;
      frag.append(b);
      last = m.index + m[0].length;
    }
    frag.append(s.slice(last));
    node.replaceWith(frag);
  }
}

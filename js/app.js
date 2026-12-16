import { db, getSettings } from './db.js';
import { $, esc, d20, NAV_ICONS } from './ui.js';
import * as campaigns from './views/campaigns.js';
import * as party from './views/party.js';
import * as sheet from './views/sheet.js';
import * as sessions from './views/sessions.js';
import * as session from './views/session.js';
import * as mapping from './views/mapping.js';
import * as record from './views/record.js';
import * as recap from './views/recap.js';
import * as lore from './views/lore.js';
import * as settingsView from './views/settings.js';
import * as combat from './views/combat.js';
import * as join from './views/join.js';
import * as rules from './views/rules.js';
import { mountDicePanel } from './views/dice-panel.js';
import { stopSpeaking } from './voice/speech.js';
import { applyTheme } from './themes.js';

export const state = { settings: null, campaign: null };

const ROUTES = [
  [/^#?\/?$/, campaigns],
  [/^#\/settings$/, settingsView],
  [/^#\/rules(?:\/([^/]+))?(?:\/([^/]+))?$/, rules, ['cat', 'id']],
  [/^#\/c\/([^/]+)\/rules(?:\/([^/]+))?(?:\/([^/]+))?$/, rules, ['cid', 'cat', 'id']],
  [/^#\/join(?:\/([A-Za-z0-9]*))?$/, join, ['code']],
  [/^#\/c\/([^/]+)\/combat$/, combat, ['cid']],
  [/^#\/c\/([^/]+)\/party$/, party, ['cid']],
  [/^#\/c\/([^/]+)\/party\/([^/]+)$/, sheet, ['cid', 'pid']],
  [/^#\/c\/([^/]+)\/sessions$/, sessions, ['cid']],
  [/^#\/c\/([^/]+)\/session\/([^/]+)$/, session, ['cid', 'sid']],
  [/^#\/c\/([^/]+)\/session\/([^/]+)\/map$/, mapping, ['cid', 'sid']],
  [/^#\/c\/([^/]+)\/record$/, record, ['cid']],
  [/^#\/c\/([^/]+)\/recap$/, recap, ['cid']],
  [/^#\/c\/([^/]+)\/lore$/, lore, ['cid']],
  [/^#\/c\/([^/]+)\/settings$/, settingsView, ['cid']],
];

export function applySettings(s) {
  state.settings = s;
  applyTheme(s.theme, { ambient: s.ambient !== false });
  document.documentElement.style.setProperty('--scale', s.textSize / 100);
  document.documentElement.classList.toggle('reduce-motion', !!s.reduceMotion);
  document.title = s.appName || 'Tavern Tales';
  $('#brand-name').innerHTML = `${esc(s.appName || 'Tavern Tales')}<span class="sub">Chronicle of your adventures</span>`;
}

function renderNav(cid, current) {
  const items = cid
    ? [['party', 'Party'], ['sessions', 'Sessions'], ['record', 'Record'], ['combat', 'Combat'], ['recap', 'Recap'], ['lore', 'Lore'], ['rules', 'Rules'], ['settings', 'Settings']]
    : [['join', 'Join a table'], ['rules', 'Rules'], ['settings', 'Settings']];
  const link = ([key, label]) => {
    const href = cid ? `#/c/${cid}/${key}` : `#/${key}`;
    return `<a href="${href}" class="${current === key ? 'active' : ''}" ${current === key ? 'aria-current="page"' : ''}>${NAV_ICONS[key]}<span>${label}</span></a>`;
  };
  $('#side-nav').innerHTML = items.map(link).join('');
  $('#tab-nav').innerHTML = cid ? items.map(link).join('') : '';
  $('#tab-nav').classList.toggle('hidden', !cid);
  $('#tab-nav').style.setProperty('--tabs', items.length);
  $('#campaign-switch').innerHTML = state.campaign
    ? `<div class="fell">Campaign</div><strong>${esc(state.campaign.name)}</strong><br><a href="#/">Switch campaign</a>`
    : '';
}

let cleanup = null;
let currentView = null;

// Keep the party overview current when a sheet changes on its own (live updates, Undo).
let partyTimer;
window.addEventListener('tt:player-changed', () => {
  if (currentView !== party) return;
  clearTimeout(partyTimer);
  partyTimer = setTimeout(async () => {
    if (currentView !== party) return;
    const y = window.scrollY;
    await route();
    window.scrollTo(0, y);
  }, 400);
});

export async function route() {
  stopSpeaking();
  if (cleanup) { try { await cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const hash = location.hash || '#/';
  for (const [re, view, names = []] of ROUTES) {
    const m = hash.match(re);
    if (!m) continue;
    const params = Object.fromEntries(names.map((n, i) => [n, m[i + 1]]));
    currentView = view;
    state.campaign = params.cid ? await db.get('campaigns', params.cid) : null;
    if (params.cid && !state.campaign) { location.hash = '#/'; return; }
    const navKey = { party: 'party', sheet: 'party', sessions: 'sessions', session: 'sessions', mapping: 'sessions', record: 'record', combat: 'combat', recap: 'recap', lore: 'lore', settings: 'settings', join: 'join', rules: 'rules' };
    renderNav(params.cid, navKey[view.key] || (view === settingsView ? 'settings' : ''));
    mountDicePanel(params.cid || null);
    const root = $('#view');
    root.innerHTML = `<div class="empty">${d20(56, 'loading-die')}</div>`;
    try {
      // Each screen gets a fresh element, so its event listeners go away with it.
      const page = document.createElement('div');
      page.className = 'page';
      const ctx = { ...params, state, root: page, rerender: route };
      page.innerHTML = await view.render(ctx);
      root.replaceChildren(page);
      cleanup = (await view.bind?.(page, ctx)) || null;
    } catch (err) {
      console.error(err);
      root.innerHTML = `<div class="card warn-box"><h2>Something went wrong</h2><p>${esc(err.message)}</p><a class="btn" href="#/">Back to campaigns</a></div>`;
    }
    root.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return;
  }
  location.hash = '#/';
}

async function start() {
  $('#brand-die').innerHTML = d20(34);
  applySettings(await getSettings());
  window.addEventListener('hashchange', route);
  await route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered', e));
  }
}
start();

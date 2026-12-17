// Themes: the list shown in Settings, and the moving background each one gets.
// Colors and fonts live in css/styles.css (classic themes) and css/themes.css (the rest).
// The still scenery behind each theme is drawn in js/scenes.js.
import { sceneHtml } from './scenes.js';

export const THEMES = [
  { id: 'parchment', name: 'Parchment', icon: '📜', blurb: 'Candlelit paper and red wax. The classic look.', ambient: 'motes', motes: ['#d8a24a', '#f0c870'] },
  { id: 'light', name: 'Clean Page', icon: '☀️', blurb: 'Plain, bright and easy to read in daylight.', ambient: null },
  { id: 'dark', name: 'Dungeon at Night', icon: '🕯️', blurb: 'Dark stone and torchlight. Easy on the eyes at the table.', ambient: 'motes', motes: ['#d0a04a', '#ffcf7a'] },
  { id: 'hoard', name: 'Dragon’s Hoard', icon: '🐉', blurb: 'Black velvet, gold foil and dragon scales, with treasure that glints.', ambient: 'glint' },
  { id: 'arcane', name: 'Arcane Codex', icon: '🔮', blurb: 'Midnight indigo, glowing runes, turning sigils and starlight.', ambient: 'stars' },
  { id: 'grove', name: 'Elven Grove', icon: '🌿', blurb: 'Sunlit moss and birch, with leaves drifting down.', ambient: 'leaves' },
  { id: 'frost', name: 'Frostfang Keep', icon: '❄️', blurb: 'Frosted glass and ice blue, with snow falling.', ambient: 'snow' },
  { id: 'forge', name: 'Infernal Forge', icon: '🔥', blurb: 'Charcoal and molten orange, with embers rising.', ambient: 'embers' },
  { id: 'tide', name: 'Corsair’s Chart', icon: '🧭', blurb: 'A sea captain’s chart, navy ink and a turning compass rose.', ambient: 'rose' },
  { id: 'crypt', name: 'Necromancer’s Crypt', icon: '💀', blurb: 'Cold stone and bone, with green fog and spirit wisps.', ambient: 'fog' },
  { id: 'horror', name: 'Survival Horror', icon: '🧟', blurb: 'Steel inventory panels, a green heartbeat and a flickering old TV. Late-90s dread.', ambient: 'crt' },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const SIGIL = `<svg class="sigil" viewBox="0 0 200 200" fill="none" stroke="currentColor" aria-hidden="true">
  <circle cx="100" cy="100" r="96" stroke-width="1.5"/><circle cx="100" cy="100" r="84" stroke-width=".8" stroke-dasharray="2 5"/>
  <circle cx="100" cy="100" r="58" stroke-width="1.2"/>
  <path d="M100 16 172.7 142 27.3 142Z M100 184 27.3 58 172.7 58Z" stroke-width="1"/>
  <g stroke-width="1.4">${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 100 100)" d="M100 6v8m-4 0h8M97 10l6 0"/>`).join('')}</g>
  <circle cx="100" cy="100" r="16" stroke-width="1.5"/><path d="M100 84v32M84 100h32" stroke-width="1"/></svg>`;

const ROSE = `<svg class="rose" viewBox="0 0 200 200" fill="none" stroke="currentColor" aria-hidden="true">
  <circle cx="100" cy="100" r="92" stroke-width="1.5"/><circle cx="100" cy="100" r="80" stroke-width=".8"/>
  <g stroke-width=".6">${Array.from({ length: 32 }, (_, i) => `<path transform="rotate(${i * 11.25} 100 100)" d="M100 8v${i % 4 ? 6 : 12}"/>`).join('')}</g>
  <path d="M100 14 112 100 100 186 88 100Z M14 100 100 88 186 100 100 112Z" fill="currentColor" fill-opacity=".35" stroke-width="1.2"/>
  <path transform="rotate(45 100 100)" d="M100 40 106 100 100 160 94 100Z M40 100 100 94 160 100 100 106Z" stroke-width="1"/>
  <circle cx="100" cy="100" r="6" fill="currentColor"/><text x="100" y="34" text-anchor="middle" font-size="16" fill="currentColor" stroke="none" font-family="serif">N</text></svg>`;

const LEAF_COLORS = ['#5e8f3a', '#8cc152', '#c5a73a', '#a8742e', '#3f7a3a'];

// Fill an element with the particles for one effect. mini: a small preview tile.
export function fillAmbient(el, kind, { mini = false, motes } = {}) {
  el.className = `ambient ${kind || ''}${mini ? ' mini' : ''}`;
  if (!kind) { el.innerHTML = ''; return; }
  const small = mini || window.innerWidth < 700;
  const n = (base) => Math.round(base * (mini ? 0.3 : small ? 0.6 : 1));
  const dots = [];
  const add = (cls, vars) => dots.push(`<i${cls ? ` class="${cls}"` : ''} style="${Object.entries(vars).map(([k, v]) => `--${k}:${v}`).join(';')}"></i>`);
  const dur = (a, b) => `${rnd(a, b) * (mini ? 0.35 : 1)}s`;
  if (kind === 'snow') for (let i = 0; i < n(55); i++) { const d = rnd(9, 22); add('', { x: `${rnd(0, 100)}%`, s: `${rnd(2, 6)}px`, o: rnd(0.5, 1).toFixed(2), d: dur(d, d), delay: `-${rnd(0, d)}s`, dx: `${rnd(-8, 8)}vw` }); }
  if (kind === 'leaves') for (let i = 0; i < n(18); i++) { const d = rnd(14, 28); add('', { x: `${rnd(0, 100)}%`, s: `${rnd(6, 11)}px`, o: rnd(0.55, 0.9).toFixed(2), d: dur(d, d), delay: `-${rnd(0, d)}s`, dx: `${rnd(-15, 15)}vw`, c: pick(LEAF_COLORS) }); }
  if (kind === 'embers') for (let i = 0; i < n(40); i++) { const d = rnd(7, 16); add('', { x: `${rnd(0, 100)}%`, s: `${rnd(2, 5)}px`, o: rnd(0.6, 1).toFixed(2), d: dur(d, d), delay: `-${rnd(0, d)}s`, dx: `${rnd(-10, 10)}vw` }); }
  if (kind === 'glint') for (let i = 0; i < n(26); i++) add('', { x: `${rnd(0, 100)}%`, y: `${rnd(0, 100)}%`, s: `${rnd(3, 7)}px`, d: dur(4, 9), delay: `-${rnd(0, 9)}s` });
  if (kind === 'stars') for (let i = 0; i < n(70); i++) add('', { x: `${rnd(0, 100)}%`, y: `${rnd(0, 100)}%`, s: `${rnd(1, 3)}px`, o: rnd(0.5, 1).toFixed(2), d: dur(2, 6), delay: `-${rnd(0, 6)}s` });
  if (kind === 'motes') for (let i = 0; i < n(24); i++) add('', { x: `${rnd(0, 100)}%`, y: `${rnd(10, 100)}%`, s: `${rnd(2, 4)}px`, o: rnd(0.25, 0.6).toFixed(2), d: dur(8, 16), delay: `-${rnd(0, 16)}s`, dx: `${rnd(-30, 30)}px`, c: pick(motes || ['#d8a24a']) });
  if (kind === 'fog') {
    for (let i = 0; i < (mini ? 2 : 4); i++) add('f', { y: `${rnd(-10, 50)}%`, d: dur(30, 60), delay: `-${rnd(0, 40)}s` });
    for (let i = 0; i < n(16); i++) { const d = rnd(12, 24); add('w', { x: `${rnd(0, 100)}%`, s: `${rnd(3, 7)}px`, o: rnd(0.35, 0.8).toFixed(2), d: dur(d, d), delay: `-${rnd(0, d)}s`, dx: `${rnd(-6, 6)}vw` }); }
  }
  if (kind === 'crt') { add('roll', { d: dur(8, 11) }); add('grain', {}); }
  let extra = '';
  if (kind === 'stars') extra = SIGIL + SIGIL.replace('class="sigil"', 'class="sigil two"');
  if (kind === 'rose') extra = ROSE;
  el.innerHTML = extra + dots.join('');
}

let layer = null;
let sceneLayer = null;
let current = null;

// Apply the theme to the page: colors (via data-theme), the browser bar color, and the moving background.
export function applyTheme(id, { ambient = true } = {}) {
  const t = themeById(id);
  const html = document.documentElement;
  html.dataset.theme = t.id;
  html.classList.toggle('no-ambient', !ambient);
  const chrome = getComputedStyle(html).getPropertyValue('--chrome-2').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && chrome) meta.content = chrome;
  if (!layer) { layer = document.createElement('div'); layer.setAttribute('aria-hidden', 'true'); document.body.prepend(layer); }
  if (!sceneLayer) { sceneLayer = document.createElement('div'); sceneLayer.className = 'scene'; sceneLayer.setAttribute('aria-hidden', 'true'); document.body.prepend(sceneLayer); }
  const key = `${t.id}|${ambient}`;
  if (key === current) return;
  if (!current || current.split('|')[0] !== t.id) sceneLayer.innerHTML = sceneHtml(t.id);
  current = key;
  fillAmbient(layer, ambient ? t.ambient : null, { motes: t.motes });
}

// Small live previews for the Settings gallery.
export function themeTile(t, selected) {
  return `<button type="button" class="theme-tile${selected ? ' sel' : ''}" data-theme="${t.id}" data-pick-theme="${t.id}" aria-pressed="${selected}" aria-label="${t.name} theme">
    <div class="tt-prev"><div class="tt-side"><i></i><i></i><i></i><i></i></div>
      <div class="tt-main"><div class="scene mini">${sceneHtml(t.id)}</div><div class="ambient mini" data-amb="${t.ambient || ''}"></div>
        <div class="tt-h">Aa</div><div class="tt-card"><i></i><i></i><b></b></div><div class="tt-btn">ROLL</div></div></div>
    <div class="tt-info"><div class="tt-name"><span aria-hidden="true">${t.icon}</span>${t.name}</div><div class="tt-blurb">${t.blurb}</div></div>
  </button>`;
}

export function fillTilePreviews(root) {
  root.querySelectorAll('.ambient.mini[data-amb]').forEach((el) => {
    const t = themeById(el.closest('[data-pick-theme]').dataset.pickTheme);
    fillAmbient(el, el.dataset.amb || null, { mini: true, motes: t.motes });
  });
}

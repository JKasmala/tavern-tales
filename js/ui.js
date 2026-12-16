// Small UI helpers and the app's original SVG ornaments.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Pick readable text (dark ink or light) for any background color.
export function textOn(hex) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.4 ? '#1c140d' : '#fffaf0';
}

export function displayName(p, mode = 'both') {
  if (!p) return 'Unknown';
  const real = p.realName || '';
  const ch = p.characterName || '';
  if (p.role === 'dm') return mode === 'character' ? 'Dungeon Master' : real ? `${real} (DM)` : 'Dungeon Master';
  if (mode === 'real') return real || ch || 'Unnamed';
  if (mode === 'character') return ch || real || 'Unnamed';
  if (real && ch) return `${ch} · ${real}`;
  return ch || real || 'Unnamed';
}

export function speakerTag(p, mode) {
  const color = p?.color || '#777';
  return `<span class="tag" style="--c:${color};--fg:${textOn(color)}">${esc(p?.avatar || '')} ${esc(displayName(p, mode))}</span>`;
}

let toastTimer;
export function toast(msg, kind = 'ok') {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.className = `toast ${kind} show`;
  t.innerHTML = `${kind === 'ok' ? d20(18, 'toast-die') : '⚠️'} <span>${esc(msg)}</span>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), kind === 'ok' ? 2600 : 6000);
}

export function confirmDialog(message, okLabel = 'Yes') {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'card dialog';
    dlg.innerHTML = `<p>${esc(message)}</p><div class="row end"><button class="btn ghost" value="no">Cancel</button><button class="btn" value="yes">${esc(okLabel)}</button></div>`;
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { const v = e.target.closest('button')?.value; if (v) { dlg.close(); dlg.remove(); resolve(v === 'yes'); } });
    dlg.showModal();
  });
}

export function download(filename, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const fmtTime = (ms) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
export const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

// Very small markdown: paragraphs, **bold**, *italic*, headings, bullet lists.
export function md(text = '') {
  const lines = esc(text).split(/\n/);
  let out = '', inList = false;
  for (const raw of lines) {
    let l = raw.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');
    if (/^\s*[-•*]\s+/.test(raw)) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${l.replace(/^\s*[-•*]\s+/, '')}</li>`; continue; }
    if (inList) { out += '</ul>'; inList = false; }
    if (/^#{1,3}\s/.test(raw)) out += `<h4>${l.replace(/^#{1,3}\s/, '')}</h4>`;
    else if (l.trim()) out += `<p>${l}</p>`;
  }
  if (inList) out += '</ul>';
  return out;
}

// ---------- Original ornaments (inline SVG) ----------
export const d20 = (size = 28, cls = '') => `
<svg class="d20 ${cls}" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
  <polygon points="32,3 59,18 59,46 32,61 5,46 5,18" fill="currentColor" opacity=".18"/>
  <polygon points="32,3 59,18 59,46 32,61 5,46 5,18" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
  <polygon points="32,14 49,42 15,42" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M32 3 L32 14 M5 18 L32 14 L59 18 M5 18 L15 42 M59 18 L49 42 M5 46 L15 42 L32 61 L49 42 L59 46" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
  <text x="32" y="36" text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size="11" fill="currentColor">20</text>
</svg>`;

export const divider = () => `
<div class="divider" aria-hidden="true"><svg viewBox="0 0 200 16" preserveAspectRatio="none">
  <path d="M0 8 H84" stroke="currentColor" stroke-width="1.2"/><path d="M116 8 H200" stroke="currentColor" stroke-width="1.2"/>
  <path d="M100 1 L108 8 L100 15 L92 8 Z" fill="currentColor"/><circle cx="86" cy="8" r="2" fill="currentColor"/><circle cx="114" cy="8" r="2" fill="currentColor"/>
</svg></div>`;

export const corner = (pos) => `
<svg class="corner ${pos}" viewBox="0 0 40 40" aria-hidden="true">
  <path d="M2 38 V14 Q2 2 14 2 H38" fill="none" stroke="currentColor" stroke-width="1.6"/>
  <path d="M7 38 V17 Q7 7 17 7 H38" fill="none" stroke="currentColor" stroke-width=".8"/>
  <path d="M11 11 q6 -2 8 4 q-6 2 -8 -4 z M11 11 q-2 6 4 8 q2 -6 -4 -8 z" fill="currentColor"/>
</svg>`;

export const corners = () => ['tl', 'tr', 'bl', 'br'].map(corner).join('');

export const shield = (value, label = 'AC') => `
<div class="badge-shield" title="Armor Class"><svg viewBox="0 0 60 70" aria-hidden="true">
  <path d="M30 3 L56 12 V34 C56 52 43 62 30 67 C17 62 4 52 4 34 V12 Z" fill="var(--paper-2)" stroke="var(--gold)" stroke-width="3"/>
  <path d="M30 9 L50 16 V34 C50 48 40 56 30 60 C20 56 10 48 10 34 V16 Z" fill="none" stroke="var(--gold)" stroke-width="1"/>
</svg><span class="val">${esc(value)}</span><span class="lbl">${label}</span></div>`;

export const heart = () => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.1 1.8-1.9 3.3-3.1 5.4-3.1 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" fill="currentColor"/></svg>`;

export const seal = (n) => `
<span class="seal" aria-label="Session ${n}"><svg viewBox="0 0 48 48" aria-hidden="true">
  <path d="M24 2 l4 4 5-2 2 5 5 1 -1 5 4 4 -4 4 1 5 -5 1 -2 5 -5 -2 -4 4 -4 -4 -5 2 -2 -5 -5 -1 1 -5 -4 -4 4 -4 -1 -5 5 -1 2 -5 5 2 z" fill="var(--crimson)"/>
  <circle cx="24" cy="24" r="13" fill="none" stroke="rgba(255,240,220,.45)" stroke-width="1.5"/>
</svg><b>${esc(n)}</b></span>`;

export const runeCircle = () => `
<svg class="rune-circle" viewBox="0 0 200 200" aria-hidden="true">
  <circle cx="100" cy="100" r="92" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle cx="100" cy="100" r="80" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2 6"/>
  <g class="spin" font-family="Cinzel, serif" font-size="13" fill="currentColor" text-anchor="middle">
    ${'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃ'.split('').map((r, i) => { const a = (i / 12) * Math.PI * 2; return `<text x="${100 + Math.sin(a) * 86}" y="${104 - Math.cos(a) * 86}">${r}</text>`; }).join('')}
  </g>
  <polygon points="100,30 160,135 40,135" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <polygon points="100,170 40,65 160,65" fill="none" stroke="currentColor" stroke-width="1.5"/>
</svg>`;

export const NAV_ICONS = {
  party: '<svg viewBox="0 0 24 24"><path d="M12 2 L20 5 V11 C20 16.5 16.5 20 12 22 C7.5 20 4 16.5 4 11 V5 Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7 V17 M8 11 H16" stroke="currentColor" stroke-width="1.8"/></svg>',
  sessions: '<svg viewBox="0 0 24 24"><path d="M4 4 H11 a2 2 0 0 1 2 2 V20 a2 2 0 0 0 -2 -2 H4 Z M20 4 H13 V20 a2 2 0 0 1 2 -2 H20 Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  record: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 11 a7 7 0 0 0 14 0 M12 18 V21" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  recap: '<svg viewBox="0 0 24 24"><path d="M6 3 H17 a2 2 0 0 1 2 2 V19 a2 2 0 0 1 -2 2 H7 a2 2 0 0 1 -2 -2 V5 M5 5 a2 2 0 0 1 2 -2 M9 8 H15 M9 12 H15 M9 16 H13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  lore: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3 L14 10 L21 12 L14 14 L12 21 L10 14 L3 12 L10 10 Z" fill="currentColor" opacity=".8"/></svg>',
  rules: '<svg viewBox="0 0 24 24"><path d="M12 6 C9.5 4.2 6.5 4 3 4.5 V19 C6.5 18.5 9.5 18.7 12 20.5 C14.5 18.7 17.5 18.5 21 19 V4.5 C17.5 4 14.5 4.2 12 6 Z M12 6 V20.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M6 8.5 C7.3 8.3 8.6 8.5 9.5 9 M6 12 C7.3 11.8 8.6 12 9.5 12.5 M14.5 9 C15.4 8.5 16.7 8.3 18 8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  combat: '<svg viewBox="0 0 24 24"><path d="M4 4 L14 14 M4 4 H8 M4 4 V8 M20 4 L10 14 M20 4 H16 M20 4 V8 M7 13 L11 17 M13 17 L17 13 M9 15 L5 19 M15 15 L19 19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  join: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 18.5 H13.5 M12 7 V12 M10 10 a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M4.9 4.9 L7 7 M17 17 L19.1 19.1 M4.9 19.1 L7 17 M17 7 L19.1 4.9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};

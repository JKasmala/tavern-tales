// Scenery: a still illustration behind each theme (castle hills, a dragon's hoard, a moonlit
// graveyard...). It sits under the moving particles from themes.js and is drawn here as SVG,
// so it stays sharp at any size and costs no downloads. Colors come from CSS (--scene-*),
// set per theme in css/themes.css. Each piece is anchored to an edge, so phones in portrait
// still see the important part.

// A small seeded random generator, so a theme's scene looks the same on every visit.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (n) => Math.round(n * 10) / 10;
const svg = (cls, vb, body, par = 'xMidYMax slice') =>
  `<svg class="sc ${cls}" viewBox="${vb}" preserveAspectRatio="${par}" aria-hidden="true" focusable="false">${body}</svg>`;

// A ridge line across `w` units, by midpoint displacement. Returns [[x, y], ...].
function ridge(r, w, base, rough, steps = 6) {
  let pts = [[0, base + (r() - 0.5) * rough], [w, base + (r() - 0.5) * rough]];
  let amp = rough;
  for (let s = 0; s < steps; s++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i - 1]; const [x2, y2] = pts[i];
      next.push([(x1 + x2) / 2, (y1 + y2) / 2 + (r() - 0.5) * amp], pts[i]);
    }
    pts = next; amp *= 0.55;
  }
  return pts;
}
const fillUnder = (pts, w, h) => `M0 ${h}L${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}L${w} ${h}Z`;

// ---------- Parchment: ink-wash hills with a far-off castle ----------
function parchment() {
  const r = seeded(11);
  const back = ridge(r, 1600, 190, 120, 5); const front = ridge(r, 1600, 270, 90, 5);
  // castle on the back hill, around x = 1180
  const cx = 1180; const gy = back.reduce((a, [x, y]) => (Math.abs(x - cx) < Math.abs(a[0] - cx) ? [x, y] : a), [0, 0])[1] + 8;
  const crenel = (x, y, w) => Array.from({ length: Math.floor(w / 8) }, (_, i) => (i % 2 ? '' : `M${x + i * 8} ${y}h6v-7h-6z`)).join('');
  const tower = (x, w, h) => `M${x} ${gy}V${gy - h}h${w}V${gy}Z${crenel(x - 1, gy - h, w + 2)}`;
  const castle = tower(cx - 70, 26, 96) + tower(cx - 44, 88, 62) + tower(cx - 14, 30, 128) + tower(cx + 44, 26, 104)
    + `M${cx + 1} ${gy - 128}v-30l22 8-22 8` + `M${cx - 63} ${gy - 96}l6-22 6 22z` + `M${cx + 51} ${gy - 104}l6-24 6 24z`;
  const birds = Array.from({ length: 5 }, () => { const x = 300 + r() * 600; const y = 40 + r() * 80; const s = 6 + r() * 6;
    return `M${f(x - s)} ${f(y - s / 2)}q${f(s / 2)} ${f(s / 3)} ${f(s)} ${f(s / 2)}q${f(s / 2)} ${f(-s / 6)} ${f(s)} ${f(-s / 2)}`; }).join('');
  return svg('sc-b', '0 0 1600 360',
    `<path class="far" d="${fillUnder(back, 1600, 360)}"/><path class="far" d="${castle}"/>
     <path class="birds" d="${birds}"/><path class="near" d="${fillUnder(front, 1600, 360)}"/>`)
    + '<div class="sc-glow candle"></div>';
}

// ---------- Dungeon at Night: stone walls and two torches ----------
function dungeon() {
  const r = seeded(21);
  let blocks = '';
  for (let row = 0; row < 24; row++) {
    const y = row * 38; let x = row % 2 ? -30 : 0;
    while (x < 200) { const w = 60 + r() * 50; blocks += `<rect x="${f(x)}" y="${y}" width="${f(w - 4)}" height="34" rx="3"/>`; x += w; }
  }
  const wall = svg('sc-wall', '0 0 200 900', `<g class="stone">${blocks}</g>`, 'xMinYMid slice');
  return wall + wall.replace('sc-wall', 'sc-wall right') + '<div class="sc-glow torch l"></div><div class="sc-glow torch r"></div>';
}

// ---------- Dragon's Hoard: heaps of coins and gems ----------
function hoard() {
  const r = seeded(31); const W = 1600; const H = 380;
  const h = (x) => 250 * Math.exp(-(((x - 1180) / 320) ** 2)) + 170 * Math.exp(-(((x - 330) / 260) ** 2)) + 30;
  const coins = [];
  for (let i = 0; i < 520; i++) {
    const x = r() * W; const y = H - h(x) * Math.sqrt(r()); const rx = 13 + r() * 9;
    coins.push([y, `<g transform="translate(${f(x)} ${f(y)}) rotate(${f((r() - 0.5) * 30)})"><ellipse rx="${f(rx)}" ry="${f(rx * 0.36)}" class="coin"/><ellipse rx="${f(rx * 0.62)}" ry="${f(rx * 0.2)}" class="coin-in"/></g>`]);
  }
  const gem = (x, y, s, cls) => `<path class="${cls}" transform="translate(${f(x)} ${f(y)}) rotate(${f(r() * 40 - 20)})" d="M0 ${-s}L${s * 0.8} ${-s * 0.2}L0 ${s}L${-s * 0.8} ${-s * 0.2}Z"/>`;
  for (let i = 0; i < 16; i++) { const x = r() * W; coins.push([H, gem(x, H - h(x) * (0.55 + r() * 0.4), 8 + r() * 6, ['gem-r', 'gem-g', 'gem-b'][i % 3])]); }
  coins.sort((a, b) => a[0] - b[0]);
  const defs = `<defs><linearGradient id="sc-coin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a6"/><stop offset=".5" stop-color="#e3ad3c"/><stop offset="1" stop-color="#8a5f17"/></linearGradient></defs>`;
  return '<div class="sc-glow rays"></div>' + svg('sc-b hoard', `0 0 ${W} ${H}`, defs + coins.map((c) => c[1]).join(''));
}

// ---------- Arcane Codex: constellations and drifting nebulae ----------
function arcane() {
  const r = seeded(41); let lines = ''; let stars = '';
  for (let g = 0; g < 8; g++) {
    let x = 100 + r() * 1400; let y = 60 + r() * 760; const pts = [[x, y]];
    for (let i = 0; i < 3 + Math.floor(r() * 4); i++) { const a = r() * Math.PI * 2; x += Math.cos(a) * (50 + r() * 70); y += Math.sin(a) * (40 + r() * 60); pts.push([x, y]); }
    lines += `<polyline points="${pts.map(([a, b]) => `${f(a)},${f(b)}`).join(' ')}"/>`;
    stars += pts.map(([a, b]) => `<circle cx="${f(a)}" cy="${f(b)}" r="${f(1.6 + r() * 2.2)}"/>`).join('');
  }
  return '<div class="sc-neb a"></div><div class="sc-neb b"></div>'
    + svg('sc-full', '0 0 1600 900', `<g class="const-l">${lines}</g><g class="const-s">${stars}</g>`, 'xMidYMid slice');
}

// ---------- Elven Grove: sunbeams, great trees and ferns ----------
function tree(r, flip) {
  // trunk: tapered, slightly leaning, running off the top of the picture
  const lean = (r() - 0.5) * 40;
  let d = `M150 900C160 650 ${f(172 + lean)} 300 ${f(186 + lean)} -20L${f(214 + lean)} -20C${f(222 + lean)} 300 236 650 252 900Z`;
  // a few boughs reaching in toward the page
  for (let i = 0; i < 4; i++) {
    const y = 120 + i * 120 + r() * 40; const len = 120 + r() * 120; const up = 40 + r() * 60;
    d += `M${f(205 + lean * (1 - y / 900))} ${f(y)}q${f(len * 0.5)} ${f(-up * 0.2)} ${f(len)} ${f(-up)}l4 12q${f(-len * 0.55)} ${f(up * 0.5)} ${f(-len + 10)} ${f(up * 0.4)}Z`;
  }
  // canopy: leaf clusters across the top, plus a few hanging lower on the boughs
  const blobs = [];
  const leaf = (x, y, rad) => blobs.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(Math.min(rad, 396 - x))}"/>`);
  for (let i = 0; i < 70; i++) { const x = r() * 340; leaf(x, -30 + r() * (120 + x * 0.5), 24 + r() * 40); }
  for (let i = 0; i < 22; i++) leaf(270 + r() * 90, 200 + r() * 380, 12 + r() * 22);
  return svg(`sc-tree${flip ? ' right' : ''}`, '0 0 400 900', `<path d="${d}"/>${blobs.join('')}`, 'xMinYMin slice');
}
function grove() {
  const r = seeded(51); let blades = '';
  for (let i = 0; i < 220; i++) { const x = r() * 1600; const hgt = 30 + r() * 90; const lean = (r() - 0.5) * 60;
    blades += `M${f(x)} 200q${f(lean / 2)} ${f(-hgt / 2)} ${f(lean)} ${f(-hgt)}`; }
  return '<div class="sc-glow beams"></div>' + tree(r, false) + tree(r, true)
    + svg('sc-b ferns', '0 0 1600 200', `<path d="${blades}"/>`);
}

// ---------- Frostfang Keep: mountain ranges and an aurora ----------
function peaks(r, w, base, n, hmin, hmax) {
  const pts = [[0, base - r() * hmin]]; const step = w / n;
  for (let i = 0; i < n; i++) {
    const x = i * step; pts.push([x + step * (0.35 + r() * 0.3), base - hmin - r() * (hmax - hmin)], [x + step, base - r() * hmin * 0.6]);
  }
  // roughen the slopes
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1]; const [x2, y2] = pts[i];
    for (let k = 1; k <= 4; k++) { const t = k / 5; out.push([x1 + (x2 - x1) * t + (r() - 0.5) * 10, y1 + (y2 - y1) * t + (r() - 0.5) * 18]); }
    out.push(pts[i]);
  }
  return out;
}
function frost() {
  const r = seeded(61); const W = 1600; const H = 520;
  const l1 = peaks(r, W, 330, 6, 60, 270); const l2 = peaks(r, W, 420, 8, 30, 140); const l3 = ridge(r, W, 470, 50, 6);
  let snow = `M0 0H${W}V170`;
  for (let x = W; x >= 0; x -= 40) snow += `L${x} ${f(185 + (r() - 0.5) * 50 + ((x / 40) % 2 ? 22 : 0))}`;
  snow += 'Z';
  return '<div class="sc-aur a"></div><div class="sc-aur b"></div>'
    + svg('sc-b peaks', `0 0 ${W} ${H}`, `<defs><clipPath id="sc-m1"><path d="${fillUnder(l1, W, H)}"/></clipPath></defs>
      <path class="m1" d="${fillUnder(l1, W, H)}"/><path class="cap" clip-path="url(#sc-m1)" d="${snow}"/>
      <path class="m2" d="${fillUnder(l2, W, H)}"/><path class="m3" d="${fillUnder(l3, W, H)}"/>`);
}

// ---------- Infernal Forge: cracked rock, glowing seams and an anvil ----------
function forge() {
  const r = seeded(71); const W = 1600; const H = 320;
  const top = ridge(r, W, 150, 120, 6);
  let cracks = '';
  for (let i = 0; i < 14; i++) {
    let x = r() * W; let y = 200 + r() * 100; let d = `M${f(x)} ${f(y)}`;
    for (let s = 0; s < 6; s++) { x += (r() - 0.5) * 90; y += (r() - 0.6) * 40; d += `L${f(x)} ${f(y)}`; }
    cracks += `<path d="${d}" style="animation-delay:-${f(r() * 4)}s"/>`;
  }
  const ax = 1180; const ay = top.reduce((a, [x, y]) => (Math.abs(x - ax) < Math.abs(a[0] - ax) ? [x, y] : a), [0, 0])[1] + 6;
  const anvil = 'M-175 -108Q-130 -122 -100 -122L100 -122L100 -96L70 -92Q40 -88 34 -70L34 -44L60 -30L66 0L-66 0L-60 -30L-34 -44L-34 -70Q-40 -88 -70 -94Q-130 -98 -175 -108Z';
  return svg('sc-b rock', `0 0 ${W} ${H}`, `<path class="rock" d="${fillUnder(top, W, H)}"/><g class="crack">${cracks}</g><path class="anvil" transform="translate(${ax} ${f(ay)}) scale(.9)" d="${anvil}"/>`);
}

// ---------- Corsair's Chart: rhumb lines, rolling waves and a ship ----------
function tide() {
  let rays = '';
  for (const [cx, cy, n] of [[1380, 720, 32], [220, 180, 16]]) {
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; rays += `M${cx} ${cy}L${f(cx + Math.cos(a) * 2200)} ${f(cy + Math.sin(a) * 2200)}`; }
  }
  const wave = (amp, per, y) => { let d = `M0 ${y}`; for (let x = 0; x < 3200; x += per) d += `q${per / 4} ${-amp} ${per / 2} 0t${per / 2} 0`; return `${d}V200H0Z`; };
  const waves = svg('sc-wave w1', '0 0 3200 200', `<path d="${wave(14, 320, 120)}"/>`, 'none')
    + svg('sc-wave w2', '0 0 3200 200', `<path d="${wave(18, 400, 140)}"/>`, 'none')
    + svg('sc-wave w3', '0 0 3200 200', `<path d="${wave(10, 260, 160)}"/>`, 'none');
  const ship = svg('sc-ship', '0 0 120 110', '<path class="hull" d="M8 78h104l-14 18H24Z"/><path class="mast" d="M40 78V14M72 78V6M40 18 74 12"/>'
    + '<path class="sail" d="M42 20q20 14 0 30zM42 52q22 12 0 24zM74 12q22 16 0 34zM74 48q24 12 0 28z"/><path class="flag" d="M72 6l14 4-14 4z"/>', 'xMidYMid meet');
  return svg('sc-full rhumb', '0 0 1600 900', `<path d="${rays}"/>`, 'xMidYMid slice') + waves + ship;
}

// ---------- Necromancer's Crypt: moon, graveyard and a dead tree ----------
function branch(r, x, y, ang, len, w, depth) {
  if (depth === 0 || len < 6) return '';
  const x2 = x + Math.cos(ang) * len; const y2 = y + Math.sin(ang) * len;
  let s = `<path d="M${f(x)} ${f(y)}L${f(x2)} ${f(y2)}" stroke-width="${f(w)}"/>`;
  const kids = 2 + (r() < 0.3 ? 1 : 0);
  for (let k = 0; k < kids; k++) s += branch(r, x2, y2, ang + (r() - 0.5) * 1.3, len * (0.62 + r() * 0.18), w * 0.66, depth - 1);
  return s;
}
function crypt() {
  const r = seeded(81); const W = 1600; const H = 340;
  const ground = ridge(r, W, 270, 50, 5);
  const gy = (x) => ground.reduce((a, [px, py]) => (Math.abs(px - x) < Math.abs(a[0] - x) ? [px, py] : a), [0, 0])[1];
  let stones = '';
  for (let i = 0; i < 13; i++) {
    const x = 360 + i * 92 + r() * 40; const y = gy(x) + 8; const w = 26 + r() * 20; const h = 40 + r() * 46; const rot = f((r() - 0.5) * 14);
    stones += r() < 0.3
      ? `<path transform="translate(${f(x)} ${f(y)}) rotate(${rot})" d="M-5 0V${f(-h)}h10V0ZM${f(-w / 2)} ${f(-h * 0.72)}h${f(w)}v9h${f(-w)}Z"/>`
      : `<path transform="translate(${f(x)} ${f(y)}) rotate(${rot})" d="M${f(-w / 2)} 0V${f(-h + w / 2)}a${f(w / 2)} ${f(w / 2)} 0 0 1 ${f(w)} 0V0Z"/>`;
  }
  let fence = ''; const fx = 1240;
  for (let i = 0; i < 26; i++) { const x = fx + i * 14; const y = gy(x) + 6; fence += `M${x} ${f(y)}V${f(y - 64)}l-4 6h8l-4 -6`; }
  fence += `M${fx} ${f(gy(fx) - 46)}L${fx + 350} ${f(gy(fx + 350) - 46)}M${fx} ${f(gy(fx) - 16)}L${fx + 350} ${f(gy(fx + 350) - 16)}`;
  const tr = seeded(83);
  const deadTree = `<g class="branch">${branch(tr, 180, gy(180) + 10, -Math.PI / 2 - 0.08, 120, 20, 8)}</g>`;
  return '<div class="sc-moon"></div>'
    + svg('sc-b yard', `0 0 ${W} ${H}`, `<path d="${fillUnder(ground, W, H)}"/>${stones}<path class="fence" d="${fence}"/>${deadTree}`);
}

// ---------- Survival Horror: a heartbeat monitor, a flashlight and dripping walls ----------
function horror() {
  const W = 1600; const H = 260; const y0 = 170;
  let grid = '';
  for (let x = 0; x <= W; x += 40) grid += `M${x} 0V${H}`;
  for (let y = 10; y <= H; y += 40) grid += `M0 ${y}H${W}`;
  let beat = `M0 ${y0}`;
  for (let x0 = 0; x0 < W; x0 += 400) {
    const p = (dx, y) => `L${x0 + dx} ${y}`;
    beat += p(70, y0) + `Q${x0 + 85} ${y0 - 16} ${x0 + 100} ${y0}` + p(140, y0) + p(150, y0 + 12) + p(164, y0 - 118)
      + p(178, y0 + 28) + p(188, y0) + p(225, y0) + `Q${x0 + 255} ${y0 - 32} ${x0 + 285} ${y0}` + p(400, y0);
  }
  const monitor = svg('sc-b ecg', `0 0 ${W} ${H}`, `<path class="grid" d="${grid}"/><path class="trace" d="${beat}"/>`
    + `<path class="pulse" pathLength="1000" d="${beat}"/>`);
  const r = seeded(13); let drips = '';
  let smear = 'M0 0H1600V10';
  for (let x = 1600; x > 0; x -= 40) smear += `Q${x - 20} ${f(10 + r() * 14)} ${x - 40} ${f(6 + r() * 8)}`;
  smear += 'V0Z';
  for (let i = 0; i < 22; i++) {
    const x = f(40 + r() * 1520); const w = f(1.5 + r() * 3.5); const len = f(20 + r() * r() * 190); const d = f(w * 1.7);
    drips += `<path d="M${f(x - w)} 0V${len}Q${f(x - d)} ${f(len + d * 2.2)} ${x} ${f(len + d * 2.2)}Q${f(+x + d)} ${f(len + d * 2.2)} ${f(+x + w)} ${len}V0Z"/>`;
  }
  return '<div class="sc-glow flash"></div>'
    + svg('sc-top drips', '0 0 1600 260', `<path d="${smear}"/>${drips}`, 'xMidYMin slice') + monitor;
}

const SCENES = { parchment, dark: dungeon, hoard, arcane, grove, frost, forge, tide, crypt, horror };
const cache = new Map();

// The scene markup for a theme ('' when it has none, like Clean Page).
export function sceneHtml(id) {
  if (!SCENES[id]) return '';
  if (!cache.has(id)) cache.set(id, SCENES[id]());
  return cache.get(id);
}

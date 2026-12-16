// Offline support: the app's own files are cached so it opens without a connection.
// Bump VERSION whenever files change; installed copies update on their next launch.
const VERSION = 'tt-v7';
const APP_FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css', 'css/themes.css', 'js/themes.js', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/db.js', 'js/ui.js', 'js/changes.js', 'js/audio/recorder.js', 'js/audio/live.js', 'js/ai/assemblyai.js', 'js/ai/claude.js', 'js/voice/speech.js',
  'js/views/campaigns.js', 'js/views/party.js', 'js/views/sheet.js', 'js/views/sessions.js', 'js/views/session.js',
  'js/views/mapping.js', 'js/views/record.js', 'js/views/recap.js', 'js/views/lore.js', 'js/views/settings.js',
  'js/rules.js', 'js/dice.js', 'js/views/dice-panel.js', 'js/views/combat.js', 'js/views/join.js',
  'js/table/peer.js', 'js/table/hub.js', 'js/table/client.js', 'js/table/levels.js',
];
// Fonts and the Claude SDK come from CDNs; cache them the first time they load.
const CDN = ['fonts.googleapis.com', 'fonts.gstatic.com', 'esm.sh'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return; // API calls go straight to the network
  if (url.origin === location.origin) {
    // App files: network first (so updates arrive), fall back to cache when offline.
    e.respondWith(fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
  } else if (CDN.includes(url.hostname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    })));
  }
});

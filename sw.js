// Bump CACHE when shipping; network-first below means a stale cache only serves when offline.
const CACHE = 'btbrd-editor-v2';
const FILES = [
  './editor.html', './css/style.css', './css/themes.css',
  './js/theme-boot.js', './js/themes.js', './js/climates.js', './js/appearance.js',
  './js/main-editor.js', './js/config.js', './js/hex.js', './js/mapeditor.js', './js/mapfile.js',
  './js/painttool.js', './js/render.js', './js/input.js', './js/storage.js', './js/state.js', './js/terrain.js',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request)));
});

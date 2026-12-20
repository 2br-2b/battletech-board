// Bump CACHE when the file list changes; network-first below means a stale cache only serves when offline.
const CACHE = 'btbrd-v8';
const FILES = [
  './', './index.html', './editor.html', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png',
  './css/style.css', './css/themes.css', './fonts/Oxanium-VF.ttf', './vendor/peerjs.min.js', './samples/sample-map.btmap.json',
  './js/theme-boot.js', './js/themes.js', './js/climates.js', './js/appearance.js', './js/config.js', './js/hex.js',
  './js/boardkeys.js', './js/dice.js', './js/dragghost.js', './js/fileautosave.js', './js/input.js', './js/lobby.js', './js/main-editor.js', './js/main-game.js', './js/mapeditor.js', './js/mapfile.js', './js/net.js',
  './js/painttool.js', './js/pieces.js', './js/render.js', './js/state.js', './js/shellcontrols.js', './js/storage.js', './js/terrain.js',
  './js/toolbar.js', './js/toolcontroller.js', './js/tools.js', './js/ui.js',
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
  }).catch(() => caches.match(event.request, { ignoreSearch: true })));
});

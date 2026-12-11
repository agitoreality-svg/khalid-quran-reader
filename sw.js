// Alif to Ayah — offline support.
// The whole app is one file (index.html), so the job here is small:
//   - keep a copy of the app so it opens with no signal,
//   - always try the network first so a new version arrives as soon as the device is online.
// Progress is NOT stored here. It lives in the browser's own storage and is untouched by this file.

const CACHE = 'alif-to-ayah-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      // the reading-aloud model keeps its own store ('alif-ear-…'): it is 23 MB and must not be fetched again
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && !k.startsWith('alif-ear-')).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // e.g. the Google voice re-record call: never intercepted

  // Network first, cache as the fallback. Each good response refreshes the cached copy.
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html')))
  );
});

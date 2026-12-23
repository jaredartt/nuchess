// Network first for the app so edits show up at once; cache first for heavy vendor files.
// Bump CACHE when anything in vendor/ changes.
const CACHE = 'nuchess-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const fresh = () => fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  });
  e.respondWith(url.pathname.includes('/vendor/')
    ? caches.match(e.request).then((hit) => hit || fresh())
    : fresh().catch(() => caches.match(e.request)));
});

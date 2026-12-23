// Network first for the app so edits show up at once; cache first for heavy vendor files.
// Bump CACHE when anything in vendor/ changes.
const CACHE = 'nuchess-v1';
// Saved on the first visit so the app opens offline straight away. Add new files here.
const APP = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'data/scotch.js', 'js/app.js', 'js/board.js', 'js/book.js', 'js/classify.js', 'js/coach.js', 'js/engine.js', 'js/icons.js', 'js/store.js', 'js/trainer.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon.svg'];
const VENDOR = ['vendor/chess/chess.js', 'vendor/chessground/anim.js', 'vendor/chessground/api.js', 'vendor/chessground/autoPieces.js', 'vendor/chessground/board.js', 'vendor/chessground/chessground.base.css', 'vendor/chessground/chessground.cburnett.css', 'vendor/chessground/chessground.js', 'vendor/chessground/config.js', 'vendor/chessground/drag.js', 'vendor/chessground/draw.js', 'vendor/chessground/drop.js', 'vendor/chessground/events.js', 'vendor/chessground/explosion.js', 'vendor/chessground/fen.js', 'vendor/chessground/premove.js', 'vendor/chessground/render.js', 'vendor/chessground/state.js', 'vendor/chessground/svg.js', 'vendor/chessground/sync.js', 'vendor/chessground/types.js', 'vendor/chessground/util.js', 'vendor/chessground/wrap.js', 'vendor/stockfish/stockfish-19-lite-single.js', 'vendor/stockfish/stockfish-19-lite-single.wasm'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE)
  .then((c) => c.addAll([...APP.map((u) => new Request(u, { cache: 'reload' })), ...VENDOR]))
  .then(() => self.skipWaiting())));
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

# Nuchess

Mobile-first chess opening trainer for two friends. The owner gives design guidance only,
usually from a phone: make the change, test it, commit and push to `main`, without asking
for technical approval.

## Hosting
- App: GitHub Pages, served straight from `main` (root). **No build step** — push and it is live
  at https://jaredartt.github.io/nuchess/ within a minute or two.
- API: Cloudflare Worker `nuchess-api` (https://nuchess-api.artistacademy.workers.dev), D1 database
  `nuchess` (id `1809e72c-af7a-464a-9a90-0a2409a1e118`). Source in `worker/`.
  Pushing to GitHub does **not** redeploy the Worker. After editing `worker/worker.js`, upload it with
  the Cloudflare connector (PUT /accounts/{account_id}/workers/scripts/nuchess-api, ES module,
  D1 binding `DB`), then check `/health`.

## Layout
- `js/app.js` screens and routing · `js/trainer.js` board screen · `js/board.js` chessground wrapper
- `js/classify.js` chess.com-style grading · `js/coach.js` explanations · `js/engine.js` Stockfish worker
- `js/store.js` settings, progress, account sync · `css/app.css` all styling (tokens at the top) · `js/icons.js` Tabler icons (copy new ones from tabler.io/icons)
- `data/scotch.js` generated repertoire: see `tools/README.md`
- `SOURCES.md` the source of every move

## Rules
- Every taught White move must be engine-verified (see `tools/`). Never add a move from memory.
  Cite its source in chat and in `SOURCES.md`.
- Look: black / white / one blue, rhombus motif, ease-out motion, no eye-straining pure black.
- Keep it fast and touch friendly. Test at 375px wide and on desktop, light and dark.
- If you change anything in `vendor/`, bump `CACHE` in `sw.js`.
- Local preview: `python3 -m http.server 8000`.

# Repertoire tools

Edit `lines.mjs` (variations), `meta.mjs` (names) or `notes.json` (reasons, keyed by move path), then:

    npm i && STOCKFISH=/path/to/stockfish node build.mjs && node gen.mjs ..

`build.mjs` picks every White move from Lichess cloud-eval / Stockfish and prints `AUDIT` lines for any White move that is not engine #1.

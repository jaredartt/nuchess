// Stockfish (WASM) in a Web Worker. One search at a time; newest request wins.
let worker, ready, current = null, queue = [];
const cache = new Map();

function boot() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    worker = new Worker(new URL('../vendor/stockfish/stockfish-19-lite-single.js', import.meta.url));
    worker.onerror = (e) => { reject(e); ready = null; };
    worker.onmessage = ({ data }) => {
      const line = String(data);
      if (line === 'uciok') { worker.postMessage('setoption name MultiPV value 3'); worker.postMessage('isready'); }
      else if (line === 'readyok') resolve();
      else onLine(line);
    };
    worker.postMessage('uci');
  });
  return ready;
}

function onLine(line) {
  if (!current) return;
  const m = line.match(/^info .*?depth (\d+) .*?multipv (\d+) .*?score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).*? pv (.+)/);
  if (m) {
    const [, depth, idx, kind, val, pv] = m;
    current.lines[idx - 1] = { [kind]: Number(val) * current.sign, pv: pv.split(' ') };
    if (idx === '1') { current.depth = Number(depth); current.onUpdate?.({ depth: current.depth, lines: current.lines.slice() }); }
  } else if (line.startsWith('bestmove')) {
    const done = current;
    current = null;
    const out = { depth: done.depth, lines: done.lines.filter(Boolean) };
    if (!done.stopped) cache.set(done.fen, out);
    done.resolve(out);
    next();
  }
}

function next() {
  if (current || !queue.length) return;
  current = queue.shift();
  worker.postMessage('position fen ' + current.fen);
  worker.postMessage(`go depth ${current.depth_} movetime ${current.time}`);
}

/** Resolve {depth, lines:[{cp|mate (White's view), pv}]} for a position. */
export async function analyse(fen, { depth = 18, time = 1200, onUpdate } = {}) {
  const hit = cache.get(fen);
  if (hit) return hit;
  await boot();
  return new Promise((resolve) => {
    queue.push({ fen, depth_: depth, time, onUpdate, resolve, depth: 0, lines: [], sign: fen.split(' ')[1] === 'w' ? 1 : -1 });
    next();
  });
}
export const warm = () => boot().catch(() => {});

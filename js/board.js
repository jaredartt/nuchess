import { Chessground } from '../vendor/chessground/chessground.js';
import { Chess } from '../vendor/chess/chess.js';
import { settings } from './store.js';

export function dests(chess) {
  const map = new Map();
  for (const m of chess.moves({ verbose: true })) (map.get(m.from) || map.set(m.from, []).get(m.from)).push(m.to);
  return map;
}

export function createBoard(el, onMove) {
  const ground = Chessground(el, {
    coordinates: true,
    animation: { enabled: true, duration: 240 },
    highlight: { lastMove: true, check: true },
    movable: { free: false, color: undefined, showDests: true, events: { after: (from, to) => onMove(from, to) } },
    premovable: { enabled: false },
    draggable: { showGhost: true },
    drawable: { enabled: false, visible: true, brushes: {
      blue: { key: 'b', color: '#2457e6', opacity: 0.85, lineWidth: 11 },
      grey: { key: 'g', color: '#6b7080', opacity: 0.8, lineWidth: 9 },
    } },
  });
  let badge;
  return {
    set(chess, { interactive = true, last } = {}) {
      const color = chess.turn() === 'w' ? 'white' : 'black';
      ground.set({
        fen: chess.fen(), turnColor: color, check: chess.inCheck(), lastMove: last ? [last.from, last.to] : undefined,
        movable: { color: interactive ? color : undefined, dests: interactive ? dests(chess) : new Map() },
      });
    },
    arrow(uci, brush = 'blue') { ground.setAutoShapes(uci ? [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }] : []); },
    badge(square, grade, mark) {
      badge?.remove();
      if (!square) return;
      const f = square.charCodeAt(0) - 97, r = Number(square[1]) - 1;
      badge = document.createElement('div');
      badge.className = `badge ${grade}`;
      badge.innerHTML = `<span>${mark}</span>`;
      badge.style.left = `${Math.min(97, (f + 0.9) * 12.5)}%`;
      badge.style.top = `${Math.max(3, (7 - r + 0.12) * 12.5)}%`;
      el.parentElement.append(badge);
    },
    destroy() { ground.destroy(); },
  };
}

let audio;
export function click(capture) {
  if (!settings.sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.type = 'triangle';
    o.frequency.setValueAtTime(capture ? 190 : 320, t);
    o.frequency.exponentialRampToValueAtTime(capture ? 70 : 130, t + 0.07);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.1);
  } catch { /* sound is optional */ }
}

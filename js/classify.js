// Move grading that follows chess.com's published "Expected Points Model":
// https://support.chess.com/en/articles/8572705
// chess.com does not publish its win-probability curve, so we use Lichess's
// open one: https://github.com/lichess-org/lila/pull/11148
import { Chess } from '../vendor/chess/chess.js';

export const GRADES = {
  brilliant: { label: 'Brilliant', mark: '!!' },
  great: { label: 'Great', mark: '!' },
  best: { label: 'Best', mark: '★' },
  excellent: { label: 'Excellent', mark: '✓' },
  good: { label: 'Good', mark: '·' },
  book: { label: 'Book', mark: '≡' },
  forced: { label: 'Forced', mark: '→' },
  inaccuracy: { label: 'Inaccuracy', mark: '?!' },
  miss: { label: 'Miss', mark: '×' },
  mistake: { label: 'Mistake', mark: '?' },
  blunder: { label: 'Blunder', mark: '??' },
};

/** score: {cp} or {mate}, from White's point of view → White's expected points 0..1 */
export function expected(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 1 : 0;
  const cp = Math.max(-1000, Math.min(1000, score.cp));
  return 1 / (1 + Math.exp(-0.00368208 * cp));
}

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Material the side to move can win by capturing on `square` (static exchange). */
export function see(chess, square) {
  const target = chess.get(square);
  if (!target) return 0;
  const moves = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured);
  if (!moves.length) return 0;
  moves.sort((a, b) => VAL[a.piece] - VAL[b.piece]);
  chess.move(moves[0]);
  const gain = VAL[target.type] - see(chess, square);
  chess.undo();
  return Math.max(0, gain);
}

/** Largest amount of material the side to move can win right now. */
export function hanging(chess) {
  let best = { gain: 0 };
  for (const m of chess.moves({ verbose: true })) {
    if (!m.captured) continue;
    const gain = see(chess, m.to);
    if (gain > best.gain) best = { gain, square: m.to, piece: chess.get(m.to).type, move: m };
  }
  return best;
}

/** True when the move leaves material on the table that was not paid for. */
export function isSacrifice(fenBefore, uci) {
  const c = new Chess(fenBefore);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const taken = m.captured ? VAL[m.captured] : 0;
  const h = hanging(c);
  return h.gain - taken >= 2 && h.piece !== 'p';
}

/**
 * ctx: { fen, uci, before: analysis, after: analysis, book, prevLoss }
 * analysis = { lines: [{ cp|mate, pv: [uci] }] } with scores from White's view.
 */
export function classify({ fen, uci, before, after, book, prevLoss = 0 }) {
  const c = new Chess(fen);
  const white = c.turn() === 'w';
  const mine = (s) => (white ? expected(s) : 1 - expected(s));
  const bestLine = before.lines[0];
  const isBest = bestLine.pv[0] === uci;
  const was = mine(bestLine);
  const now = mine(after.lines[0]);
  // Any mating move is as good as it gets, even if the engine listed another mate first.
  const played = new Chess(fen);
  played.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (played.isCheckmate()) return { grade: c.moves().length === 1 ? 'forced' : 'best', loss: 0 };
  const loss = isBest ? 0 : Math.max(0, was - now);
  const second = before.lines.find((l) => l.pv[0] !== uci);
  const alt = second ? mine(second) : null;

  let grade;
  if (loss <= 0.005) grade = isBest ? 'best' : 'excellent';
  else if (loss <= 0.02) grade = 'excellent';
  else if (loss <= 0.05) grade = 'good';
  else if (loss <= 0.1) grade = 'inaccuracy';
  else if (loss <= 0.2) grade = 'mistake';
  else grade = 'blunder';

  // Miss: the opponent just slipped and the chance to cash in was let go.
  if (prevLoss >= 0.1 && loss >= 0.1 && was >= 0.6 && now <= 0.6 && now >= 0.35) grade = 'miss';

  if (c.moves().length === 1) grade = 'forced';
  else if (book && loss <= 0.05) grade = 'book';
  else if (loss <= 0.02 && now >= 0.45 && (alt === null || alt < 0.9) && isSacrifice(fen, uci)) grade = 'brilliant';
  else if (loss <= 0.02 && alt !== null && !c.get(uci.slice(2, 4)) &&
    (now - alt >= 0.1 && ((was >= 0.6 && alt < 0.6) || (was >= 0.4 && alt < 0.4)))) grade = 'great';

  return { grade, loss };
}

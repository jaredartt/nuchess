// The "coach": turns engine output and board facts into short, concrete reasons.
import { Chess } from '../vendor/chess/chess.js';
import { hanging, VAL } from './classify.js';

const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const CENTRE = ['d4', 'd5', 'e4', 'e5'];
const HOME = { n: ['b1', 'g1', 'b8', 'g8'], b: ['c1', 'f1', 'c8', 'f8'] };

export const uciMove = (c, uci) => c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
export function sanOf(fen, uci) { try { return uciMove(new Chess(fen), uci).san; } catch { return uci; } }

const flip = (fen) => { const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; return p.join(' '); };

/** Short phrase saying what a move does. */
export function purpose(fen, uci) {
  const c = new Chess(fen);
  const m = uciMove(c, uci);
  if (c.isCheckmate()) return 'it is checkmate';
  const out = [];
  if (m.flags.includes('k') || m.flags.includes('q')) out.push('tucks the king away and connects the rooks');
  if (m.captured) out.push(VAL[m.captured] > VAL[m.piece] ? `wins the ${NAME[m.captured]} with a cheaper piece` : `takes the ${NAME[m.captured]} on ${m.to}`);
  if (c.inCheck()) out.push('gives check');
  // what does the moved piece now attack?
  try {
    const me = new Chess(flip(c.fen()));
    const hits = me.moves({ square: m.to, verbose: true }).filter((x) => x.captured && x.captured !== 'k' &&
      (VAL[x.captured] > VAL[m.piece] || !c.isAttacked(x.to, c.turn())));
    if (hits.length > 1) out.push(`forks the ${NAME[hits[0].captured]} and ${NAME[hits[1].captured]}`);
    else if (hits.length && !(hits[0].captured === 'p' && m.piece === 'q')) out.push(`attacks the ${NAME[hits[0].captured]} on ${hits[0].to}`);
  } catch { /* position with check cannot be flipped */ }
  if (HOME[m.piece]?.includes(m.from)) out.push(`develops the ${NAME[m.piece]}`);
  if (m.piece === 'p' && CENTRE.includes(m.to)) out.push('claims the centre');
  else if (CENTRE.includes(m.to) && m.piece !== 'k') out.push('centralises the piece');
  if (!out.length) out.push(m.piece === 'p' ? 'gains space and frees lines' : `improves the ${NAME[m.piece]}`);
  return out.slice(0, 2).join(' and ');
}

/** Explain a graded move. Returns an array of short paragraphs. */
export function explain({ fen, uci, grade, before, after }) {
  const c = new Chess(fen);
  const m = uciMove(c, uci);
  const best = before.lines[0];
  const bestSan = sanOf(fen, best.pv[0]);
  const reply = after.lines[0]?.pv?.[0];
  const out = [];
  if (c.isCheckmate()) return ['Checkmate. Nothing beats that.'];

  if (['best', 'excellent', 'great', 'brilliant', 'forced', 'book'].includes(grade)) {
    if (grade === 'forced') out.push('The only legal move.');
    else if (grade === 'brilliant') out.push(`A real sacrifice: you give up material, and the engine says you stay fine or better. It ${purpose(fen, uci)}.`);
    else if (grade === 'great') out.push(`The key move: the alternatives are clearly worse. It ${purpose(fen, uci)}.`);
    else out.push(`Good because it ${purpose(fen, uci)}.`);
    if (grade === 'excellent' && best.pv[0] !== uci) out.push(`${bestSan} is a hair stronger.`);
    return out;
  }

  // Something went wrong: say what, then what was better.
  const mate = after.lines[0]?.mate;
  const mover = m.color === 'w' ? 1 : -1;
  const taken = m.captured ? VAL[m.captured] : 0;
  const h = hanging(c);
  if (mate !== undefined && mate * mover < 0) out.push(`This allows mate in ${Math.abs(mate)}.`);
  else if (h.gain - taken >= 1) out.push(`It leaves your ${NAME[h.piece]} on ${h.square} loose: ${h.move.san} wins material.`);
  else if (best.mate !== undefined && best.mate * mover > 0) out.push(`You had a forced mate in ${Math.abs(best.mate)}.`);
  else if (reply) out.push(`${m.color === 'w' ? 'Black' : 'White'} answers ${sanOf(c.fen(), reply)}, which ${purpose(c.fen(), reply)}.`);
  if (m.piece === 'p' && /[ah]/.test(m.from[0]) && !m.captured) out.unshift('A flank pawn move: it neither develops a piece nor fights for the centre.');
  else if (m.piece === 'q' && !m.captured && c.moveNumber() <= 6) out.unshift('An early queen move invites Black to develop while chasing it.');
  if (best.pv[0] !== uci) out.push(`Better was ${bestSan}: it ${purpose(fen, best.pv[0])}.`);
  return out;
}

// One screen, three modes: learn (guided), practice (from memory), analyse (free).
import { Chess } from '../vendor/chess/chess.js';
import { createBoard, click } from './board.js';
import { classify, GRADES } from './classify.js';
import { explain, sanOf, uciMove } from './coach.js';
import { analyse, warm } from './engine.js';
import { LINES, ROOT, nodeAfter } from './book.js';
import { settings, lineState, recordRun } from './store.js';
import { icon } from './icons.js';

const $ = (el, q) => el.querySelector(q);
const bookScore = (node) => (node.mate !== undefined ? { mate: node.mate } : { cp: node.cp });

export function trainer(view, { mode, lineId }) {
  const chess = new Chess();
  let line = lineId ? LINES.find((l) => l.id === lineId) : null;
  if (mode === 'practice' && !line) line = pickLine();
  let history = []; // {uci, san, from, to, captured, node, grade, loss}
  let clean = true, finished = false, pending = null, hinted = false, token = 0, alive = true;
  let viewing = null, liveCoach = null; // viewing = number of moves shown while looking back

  const title = mode === 'analyse' ? 'Analyse' : line.name;
  view.innerHTML = `
    <div class="trainer">
      <div class="trainhead"><a class="back" href="${mode === 'analyse' ? '#/' : '#/scotch'}" aria-label="Back">${icon('chevron-left')}</a>
        <div class="grow"><div class="title">${title}</div><div class="small muted sub"></div></div></div>
      <div class="boardrow">
        <div class="evalbar" role="img"><div class="fill"></div><div class="mid"></div><div class="num"></div></div>
        <div class="boardwrap"><div class="cg"></div></div>
      </div>
      <div class="movesbar">
        <button class="step prev" aria-label="Previous move">${icon('chevron-left')}</button>
        <div class="moveslist" aria-label="Moves"></div>
        <button class="step next" aria-label="Next move">${icon('chevron-right')}</button>
      </div>
      <div class="coach" aria-live="polite"><i class="dia"></i><div class="body"></div></div>
      <div class="row controls"></div>
    </div>`;
  $(view, '.sub').textContent = { learn: 'Learn · follow the arrow', practice: 'Practice · from memory', analyse: 'Play any move for either side' }[mode];
  const board = createBoard($(view, '.cg'), onMove);
  warm();

  const node = () => nodeAfter(history.map((h) => h.san));
  const last = () => history.at(-1);
  const myTurn = () => chess.turn() === 'w';

  function say(head, paras = [], grade) {
    const body = document.createElement('div');
    body.className = 'body';
    const h = document.createElement('div');
    h.className = 'head';
    if (grade) {
      const t = document.createElement('span');
      t.className = `tag ${grade}`;
      t.textContent = GRADES[grade].label;
      h.append(t);
    }
    h.append(head);
    body.append(h, ...paras.map((p) => Object.assign(document.createElement('p'), { textContent: p })));
    $(view, '.body').replaceWith(body);
  }
  const think = (on) => $(view, '.coach').classList.toggle('think', on);

  function showEval(score) {
    const bar = $(view, '.evalbar'), num = $(view, '.num');
    let p = 0.5, text = '0.0', whiteAhead = true;
    if (score.over) {
      whiteAhead = score.over > 0;
      p = whiteAhead ? 1 : 0;
      text = '#';
    } else if (score.mate !== undefined) {
      whiteAhead = score.mate > 0;
      p = whiteAhead ? 1 : 0;
      text = 'M' + Math.abs(score.mate);
    } else {
      whiteAhead = score.cp >= 0;
      p = Math.max(0.04, Math.min(0.96, 1 / (1 + Math.exp(-0.00368208 * score.cp))));
      text = Math.abs(score.cp / 100).toFixed(1);
    }
    $(view, '.fill').style.transform = `scaleY(${p})`;
    num.textContent = text;
    num.classList.toggle('top', !whiteAhead);
    bar.setAttribute('aria-label', `${whiteAhead ? 'White' : 'Black'} is ahead by ${text}`);
  }

  async function evaluate(fen) {
    const c = new Chess(fen);
    if (c.isCheckmate()) return { lines: [{ mate: 0, pv: [] }], over: c.turn() === 'w' ? -1 : 1 };
    if (c.isGameOver()) return { lines: [{ cp: 0, pv: [] }] };
    return analyse(fen);
  }
  const barFor = (a) => showEval(a.over ? { over: a.over } : a.lines[0]);

  async function refreshBar() {
    const t = ++token;
    const n = node();
    if (n) return showEval(bookScore(n));
    const a = await evaluate(chess.fen());
    if (alive && t === token) barFor(a);
  }

  function paintMoves() {
    const list = $(view, '.moveslist');
    const shown = viewing ?? history.length;
    list.innerHTML = history.map((h, i) => `${i % 2 ? '' : `<span>${i / 2 + 1}.</span>`}<b${i === shown - 1 ? ' class="on"' : ''}>${h.san}</b>`).join('');
    const on = list.querySelector('.on');
    list.scrollLeft = on ? on.offsetLeft - list.offsetLeft - list.clientWidth / 2 : 0;
  }
  function paint(interactive = true) {
    board.set(chess, { interactive, last: last() });
    paintMoves();
  }

  /* ---------- stepping back and forth ---------- */
  function positionAt(k) {
    const c = new Chess();
    for (const h of history.slice(0, k)) uciMove(c, h.uci);
    return c;
  }

  async function step(d) {
    const from = viewing ?? history.length;
    const k = Math.max(0, Math.min(history.length, from + d));
    if (k === from) return;
    if (viewing === null) liveCoach = $(view, '.body');
    const t = ++token;
    think(false);
    board.badge(null);
    board.arrow(null);
    const live = k === history.length;
    viewing = live ? null : k;
    const c = live ? chess : positionAt(k);
    const h = history[k - 1];
    const grade = h && (h.grade || h.node?.grade);
    board.set(c, { interactive: mode === 'analyse' || (live && !finished && !pending), last: h });
    if (grade) board.badge(h.to, grade, GRADES[grade].mark);
    paintMoves();
    if (live) {
      $(view, '.body').replaceWith(liveCoach);
      if (!finished && !pending && myTurn()) prompt_();
    } else if (h) say(h.san, h.node ? [h.node.note] : [], grade);
    else say('Start', ['Use the arrows to step through the moves.']);
    controls();
    const n = nodeAfter(history.slice(0, k).map((x) => x.san));
    if (n) return showEval(n === ROOT ? { cp: ROOT.cp ?? 30 } : bookScore(n));
    const a = await evaluate(c.fen());
    if (alive && t === token) barFor(a);
  }

  $(view, '.prev').onclick = () => step(-1);
  $(view, '.next').onclick = () => step(1);

  function push(uci, extra = {}) {
    const m = uciMove(chess, uci);
    history.push({ uci, san: m.san, from: m.from, to: m.to, captured: m.captured, ...extra });
    click(!!m.captured);
    return m;
  }

  /* ---------- user moves ---------- */
  async function onMove(from, to) {
    if (viewing !== null) { // free board: playing from an earlier position replaces what came after
      while (history.length > viewing) { chess.undo(); history.pop(); }
      viewing = null;
    }
    const fen = chess.fen();
    const piece = chess.get(from);
    const promo = piece.type === 'p' && /[18]$/.test(to) ? 'q' : '';
    const uci = from + to + promo;
    const parent = node();
    board.arrow(null);
    board.badge(null);

    if (mode !== 'analyse') {
      const expected = line.nodes[history.length];
      if (expected && uci === expected.uci) {
        push(uci, { node: expected });
        hinted = false;
        paint(false);
        showEval(bookScore(expected));
        const g = expected.grade;
        board.badge(to, g, GRADES[g].mark);
        say(expected.san, [expected.note], g);
        return afterGood();
      }
    }
    // Off the line (or analysing): grade it with the engine, chess.com style.
    const prevLoss = last()?.loss || 0;
    push(uci);
    paint(false);
    think(true);
    say('Checking ' + last().san + '…');
    pending = 'check'; // no hints until the grade is in
    controls();
    const t = ++token;
    const bookChild = parent?.children.find((c) => c.uci === uci);
    const [before, after] = await Promise.all([evaluate(fen), evaluate(chess.fen())]);
    if (!alive || t !== token) return;
    think(false);
    pending = null;
    const c = classify({ fen, uci, before, after, book: !!bookChild, prevLoss });
    let grade = c.grade;
    if (bookChild) grade = bookChild.grade;
    Object.assign(last(), { grade, loss: c.loss });
    board.badge(to, grade, GRADES[grade].mark);
    bookChild ? showEval(bookScore(bookChild)) : barFor(after);
    const paras = bookChild ? [bookChild.note] : explain({ fen, uci, grade, before, after });

    if (mode === 'analyse') {
      say(last().san, paras, grade);
      paint(true);
      if (!chess.isGameOver() && after.lines[0]?.pv?.[0]) board.arrow(after.lines[0].pv[0], 'grey');
      return controls();
    }
    clean = false;
    const want = line.nodes[history.length - 1];
    say(`${last().san} — not this line`, [...paras, `The line plays ${want.san}. ${want.note}`], grade);
    pending = 'retry';
    controls();
  }

  function afterGood() {
    if (history.length >= line.nodes.length) return finish();
    pending = 'reply';
    controls();
    const t = ++token;
    setTimeout(() => alive && t === token && reply(), mode === 'learn' ? 900 : 550);
  }

  function reply() {
    const n = line.nodes[history.length];
    push(n.uci, { node: n });
    pending = null;
    paint(true);
    showEval(bookScore(n));
    board.badge(n.to || n.uci.slice(2, 4), n.grade, GRADES[n.grade].mark);
    const branches = nodeAfter(history.slice(0, -1).map((h) => h.san))?.children.length || 1;
    say(`Black plays ${n.san}`, [n.note, ...(branches > 1 && mode === 'learn' ? [`Black has ${branches} options here; this line studies ${n.san}.`] : [])], n.grade);
    if (history.length >= line.nodes.length) return finish();
    prompt_();
    controls();
  }

  function prompt_() {
    if (mode !== 'learn') return;
    const n = line.nodes[history.length];
    if (settings.arrows) board.arrow(n.uci);
  }

  function finish() {
    finished = true;
    pending = null;
    paint(false);
    recordRun(line.id, clean);
    const msg = clean ? 'Flawless. This line comes back later for review.' : 'Line complete. Replay it cleanly to master it.';
    $(view, '.body').append(Object.assign(document.createElement('p'), { textContent: `${line.end} ${msg}` }));
    controls();
  }

  /* ---------- controls ---------- */
  function retry() {
    viewing = null;
    chess.undo();
    history.pop();
    pending = null;
    token++;
    think(false);
    board.badge(null);
    paint(true);
    refreshBar();
    say('Try again', [myTurnHint()]);
    prompt_();
    controls();
  }
  const myTurnHint = () => (mode === 'learn' ? line.nodes[history.length].note : 'Think about the plan, then move. Hint shows the move.');

  async function hint() {
    if (mode === 'analyse') {
      think(true);
      const fen = chess.fen();
      const a = await evaluate(fen);
      think(false);
      if (!alive || viewing !== null || fen !== chess.fen() || !a.lines[0].pv[0]) return;
      const uci = a.lines[0].pv[0];
      board.arrow(uci);
      const n = node()?.children.find((c) => c.uci === uci);
      say(`Best: ${sanOf(fen, uci)}`, n ? [n.note] : explain({ fen, uci, grade: 'best', before: a, after: a }));
      return;
    }
    const n = line.nodes[history.length];
    board.arrow(n.uci);
    if (!hinted) { hinted = true; clean = false; }
    say(n.san, [n.note], n.grade);
  }

  function undo() {
    if (!history.length) return;
    token++;
    think(false);
    pending = null;
    chess.undo();
    history.pop();
    board.badge(null);
    board.arrow(null);
    paint(true);
    refreshBar();
    say('Took it back', ['Try something else.']);
    controls();
  }

  function restart() {
    token++;
    chess.reset();
    history = [];
    viewing = null;
    clean = true; finished = false; pending = null; hinted = false;
    board.badge(null);
    board.arrow(null);
    think(false);
    start();
  }

  const ICONS = { Undo: 'arrow-back-up', Reset: 'refresh', Restart: 'refresh', Again: 'rotate-2', 'Try again': 'rotate-2',
    Hint: 'bulb', 'Best move': 'sparkles', Analyse: 'zoom-question', 'Next line': 'chevron-right' };
  function btn(label, fn, primary, disabled) {
    const b = document.createElement('button');
    b.className = 'btn' + (primary ? ' primary' : '');
    b.innerHTML = icon(ICONS[label]) + `<span>${label}</span>`;
    b.disabled = !!disabled;
    b.onclick = fn;
    return b;
  }
  function controls() {
    const el = $(view, '.controls');
    let list;
    if (mode === 'analyse') list = [btn('Undo', undo, false, !history.length || viewing !== null), btn('Reset', restart), btn('Best move', hint, true, pending === 'check' || viewing !== null || chess.isGameOver())];
    else if (finished) {
      list = [btn('Again', restart), btn('Analyse', () => {
        sessionStorage.setItem('nu.from', JSON.stringify(history.map((h) => h.uci)));
        location.hash = '#/explore';
      }), btn('Next line', () => {
        const i = LINES.indexOf(line);
        const next = mode === 'practice' ? pickLine(line) : LINES[(i + 1) % LINES.length];
        location.hash = `#/train/${mode}/${next.id}`;
      }, true)];
    } else if (pending === 'retry') list = [btn('Try again', retry, true)];
    else list = [btn('Restart', restart, false, !history.length), btn('Hint', hint, true, !!pending || viewing !== null || !myTurn())];
    el.replaceChildren(...list);
    const busy = pending === 'reply' || pending === 'check';
    $(view, '.prev').disabled = busy || (viewing ?? history.length) === 0;
    $(view, '.next').disabled = busy || viewing === null;
  }

  function start() {
    paint(true);
    showEval(ROOT.cp !== undefined ? bookScore(ROOT) : { cp: 30 });
    if (mode === 'analyse') say('Free board', ['Move for either side. I grade every move and say why.']);
    else if (mode === 'learn') { say(line.name, [line.idea, `Your move: ${line.nodes[0].san}. ${line.nodes[0].note}`]); prompt_(); }
    else say('Your move', ['Play the Scotch from memory. Black chooses the variation.']);
    controls();
  }

  start();
  const from = sessionStorage.getItem('nu.from');
  if (mode === 'analyse' && from) {
    sessionStorage.removeItem('nu.from');
    for (const uci of JSON.parse(from)) push(uci);
    paint(true);
    refreshBar();
    controls();
  }

  return () => { alive = false; board.destroy(); };
}

/** Practice picker: overdue and unseen lines first, with some randomness. */
export function pickLine(avoid) {
  const now = Date.now();
  const pool = LINES.filter((l) => l !== avoid);
  const weight = (l) => { const s = lineState(l.id); return !s.runs ? 3 : s.due <= now ? 4 : 0.3; };
  let r = Math.random() * pool.reduce((a, l) => a + weight(l), 0);
  return pool.find((l) => (r -= weight(l)) <= 0) || pool[0];
}

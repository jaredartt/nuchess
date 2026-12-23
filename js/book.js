// The repertoire tree (generated into data/scotch.js) viewed as learnable lines.
import { TREE, META } from '../data/scotch.js';

export const ROOT = { cp: META.startCp, children: [TREE] };

/** Book node reached after this list of SAN moves, or undefined when off book. */
export function nodeAfter(sans) {
  let n = ROOT;
  for (const san of sans) {
    n = n.children.find((c) => c.san === san);
    if (!n) return undefined;
  }
  return n;
}

export const LINES = META.lines.map((l) => {
  const sans = l.moves.split(' ');
  const nodes = sans.map((_, i) => nodeAfter(sans.slice(0, i + 1)));
  // Show each line from where it starts to differ from its neighbours.
  const from = sans[5] === 'exd4' ? 7 : 5;
  const preview = sans.slice(from).map((san, i) => {
    const ply = i + from, n = Math.floor(ply / 2) + 1;
    return ply % 2 === 0 ? `${n}.${san}` : i === 0 ? `${n}…${san}` : san;
  }).join(' ');
  return { ...l, sans, nodes, preview };
});

export const GROUPS = [...new Set(LINES.map((l) => l.group))];

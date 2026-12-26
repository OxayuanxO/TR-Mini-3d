// Which part of a run TRA's page of one train takes off, and what runs there instead. It is the only source that says from where to where.
import { readTrainNote } from '../notice.ts';

export interface Parts {
  /** Calls it does not make. */ off: number[];
  /** The first call it makes; more than 0 when the beginning is off. */ from: number;
  /** The first call it no longer makes; 0: it does not run at all; -1: it runs to its end. */ cut: number;
  /** Stretches in the middle where nothing runs: the last call before and the first one after. */ gaps: [
    number,
    number,
  ][];
  /** Another kind of train from one call to another. */ instead: { from: number; to: number; by: string }[];
}
const norm = (s: string) => s.replace(/台/g, '臺').replace(/\s/g, '').replace(/站$/, '');
/** `calls` with their names; `pass`: it does not stop there. null when the page says nothing of the kind. */
export function partsOf(calls: { n: string; pass?: unknown }[], page: { off: string[]; note: string }): Parts | null {
  const names = calls.map((c) => norm(c.n)),
    stops = calls.flatMap((c, i) => (c.pass ? [] : [i])),
    last = stops.at(-1)!,
    marked = new Set(page.off.map(norm)),
    off = new Set(stops.filter((i) => marked.has(names[i]))),
    note = readTrainNote(page.note),
    span = (a: string, b: string): [number, number] | null => {
      const i = names.indexOf(norm(a)),
        j = names.indexOf(norm(b));
      return i < 0 || j < 0 || i === j ? null : [Math.min(i, j), Math.max(i, j)];
    },
    ranges = note.off.flatMap(([a, b]) => {
      const s = span(a, b);
      return s ? [s] : [];
    });
  // "臺南-彰化間停駛": it still comes to 臺南, and something runs on from 彰化; at an end of the run there is nothing beyond
  for (const [i, j] of ranges)
    for (const k of stops) if ((k > i && k < j) || (k === i && i === stops[0]) || (k === j && j === last)) off.add(k);
  const instead = note.instead.flatMap(({ a, b, by }) => {
    const s = span(a, b);
    return s ? [{ from: s[0], to: s[1], by }] : [];
  });
  if (!off.size && !ranges.length && !instead.length) return null;
  const run = stops.filter((i) => !off.has(i)),
    from = run.length ? (run[0] === stops[0] ? 0 : run[0]) : 0,
    end = run.at(-1),
    cut = run.length ? (stops.find((i) => i > end!) ?? -1) : 0,
    gaps: [number, number][] = [];
  run.slice(1).forEach((j, k) => {
    const i = run[k];
    if (stops.some((x) => x > i && x < j) || ranges.some(([a, b]) => a <= i && b >= j)) gaps.push([i, j]);
  });
  return { off: [...off].sort((a, b) => a - b), from, cut, gaps: run.length ? gaps : [], instead };
}

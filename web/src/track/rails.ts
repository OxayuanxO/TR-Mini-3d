// Rails, sleepers and turnouts, to scale: 1067 mm between the running edges, 50 kg rails 153 mm high, flangeways of 46 mm at the frog and 41 mm at
// the check rails (TRA allows 1020 to 1032 mm from check rail to frog). Turnouts follow photographs of TRA's: moving tongues on slide plates,
// tie bars between them, a frog with wing rails, check rails, and timbers that get longer as the tracks part.
import type { Builder } from '../builder.ts';
import type { Zone } from '../zone.ts';
import { Mids, off, on, part, type Mid, type P3 } from './mid.ts';
import { GAUGE, type Turnout } from './turnout.ts';

const HALF = GAUGE / 2, HEAD = 0.065, FOOT = 0.127, TOP = 0.3, BASE = 0.147, WING = 0.046, CHECK = 0.041, THROW = 0.115;
export const STEEL = { top: '#b4bcc0', worn: '#8f8a84', side: '#6f5648', web: '#5c4437', dull: '#77604f', plate: '#54433a', black: '#2b2f31', timber: '#6a5444', machine: '#8b9396', lid: '#a3abae' };
/** A place on a rail: its running edge at the height of the track, the way to its outer side, the width of its head there, and how far it lies lower than usual. */
export interface Spot { p: P3; d: [number, number]; w: number; low?: number }
export interface Rail { spots: Spot[]; /** Shiny from wheels, or not. */ run: boolean }
/** A tongue: a rail, and for every place how far it lies aside when the switch is set for the first leg and when it is set for the last. */
export interface Tongue { rail: Rail; aside: [number, number][] }
export interface Timber { p: P3; n: [number, number]; len: number }
export interface Points { t: Turnout; rails: Rail[]; tongues: Tongue[]; /** Tie bars: from, to, across the track; they move with the tongues. */ bars: { a: P3; b: P3; n: [number, number] }[]; plates: Timber[]; timbers: Timber[]; stand: { p: P3; n: [number, number]; side: 1 | -1; hand: boolean } | null; /** Metres past the parting point where plain track takes over. */ end: number; frog: number }

const edge = (q: Mid, y: number, side: 1 | -1, w = HEAD, low = 0): Spot => ({ p: off(q, y), d: [q.n[0] * side, q.n[1] * side], w, low });
/** Both rails of plain track. */
export const plain = (m: Mid[]): Rail[] => ([1, -1] as const).map((k) => ({ run: true, spots: m.map((q) => edge(q, HALF * k, k)) }));

/** Works out every piece of a turnout, and notes in `m.cuts` which part of its tracks it covers. */
export function points(z: Zone, m: Mids, t: Turnout): Points {
  const legs = t.legs.map((l) => { const id = l.state >> 1, len = z.edges.get(id)!.len, far = l.state ^ 1, next = z.turnouts.find((x) => x !== t && (x.stem === far || x.legs.some((q) => q.state === far))); return { len, room: !next ? len : next.stem === far ? len - next.reach : len / 2 }; });
  const last = t.legs.length - 1, most = Math.min(...legs.map((l) => l.room)), at = (k: number, s: number) => m.leg(t, k, s), R = t.reach;
  /** Metres between the middles of two legs. */
  const apart = (a: number, b: number, s: number) => { const p = at(a, s), q = at(b, s); return (p.p[0] - q.p[0]) * q.n[0] + (p.p[1] - q.p[1]) * q.n[1]; };
  /** Metres the left rail of leg `b` still has to go until it meets the right rail of leg `a`, square to the tracks; below 0 past the frog. */
  const gap = (a: number, b: number, s: number) => { const e = off(at(b, s), HALF); let v = s, q = at(a, v); for (let i = 0; i < 2; i++) { v = Math.max(-R, Math.min(legs[a].len, v + (e[0] - q.p[0]) * q.n[1] - (e[1] - q.p[1]) * q.n[0])); q = at(a, v); } const x = (e[0] - q.p[0]) * q.n[0] + (e[1] - q.p[1]) * q.n[1] + HALF, g = off(at(a, s), -HALF); v = s; q = at(b, v); for (let i = 0; i < 2; i++) { v = Math.max(-R, Math.min(legs[b].len, v + (g[0] - q.p[0]) * q.n[1] - (g[1] - q.p[1]) * q.n[0])); q = at(b, v); } return Math.min(x, HALF - (g[0] - q.p[0]) * q.n[0] - (g[1] - q.p[1]) * q.n[1]); };
  const meet = (a: number, b: number, d: number) => { let s = -R; while (s < most && gap(a, b, s) > d) s += 0.05; return s; };
  const where = (a: number, b: number, d: number) => { let s = -R; while (s < most && apart(a, b, s) < d) s += 0.1; return s; };
  const end = Math.max(0.1, Math.min(most, where(0, last, 2.35))), rails: Rail[] = [], tongues: Tongue[] = [], bars: Points['bars'] = [], plates: Timber[] = []; let frog = end;
  const steps = (from: number, to: number, d = 0.5) => { const n = Math.max(1, Math.ceil((to - from) / d)); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); }, line = (k: number, side: 1 | -1, from: number, to: number, w: (s: number) => number = () => HEAD, shift: (s: number) => number = () => 0): Rail => ({ run: true, spots: steps(from, to).map((s) => edge(at(k, s), HALF * side + shift(s), side, w(s))) });
  rails.push(line(0, 1, -R, end), line(last, -1, -R, end)); // the stock rails run through
  for (let a = 0; a < last; a++) {
    const b = a + 1, F = meet(a, b, 0), has = F + 0.4 < end, throat = Math.min(end, Math.max(-R, meet(a, b, WING) - 0.05)), heel = Math.min(where(a, b, 0.17), has ? throat - 1 : end); if (has) frog = Math.min(frog, F);
    if (heel - -R > 0.8) for (const [k, side, set] of [[a, -1, 1], [b, 1, 0]] as const) { // the right rail of the left leg and the left rail of the right one
      const spots = steps(-R, heel, 0.4), lies = (s: number) => THROW * Math.max(0, (heel - s) / (heel + R)) ** 1.6;
      tongues.push({ rail: { run: true, spots: spots.map((s) => edge(at(k, s), HALF * side, side, Math.max(0.008, Math.min(HEAD, apart(a, b, s) + 0.004)), Math.max(0, 0.014 * (1 - (s + R) / 1.2)))) }, aside: spots.map((s) => { const v = lies(s) * -side; return set ? [0, v] : [v, 0]; }) }); // aside is metres to the left
    }
    const from = heel - -R > 0.8 ? heel : -R;
    if (!has) { if (from < throat - 0.3) rails.push(line(a, -1, from, throat), line(b, 1, from, throat)); continue; }
    const on_ = Math.min(end, F + 2.1), flare = (s: number) => Math.max(0, s - on_ + 0.5) * 0.16;
    rails.push(line(a, -1, from, throat), line(b, 1, from, throat));
    rails.push({ run: false, spots: steps(throat, on_, 0.25).map((s) => edge(at(a, s), -HALF + WING + flare(s), 1)) }, { run: false, spots: steps(throat, on_, 0.25).map((s) => edge(at(b, s), HALF - WING - flare(s), -1)) }); // wings
    const nose = (s: number) => Math.max(0.006, Math.min(HEAD, -gap(a, b, s) / 2 + 0.003)); rails.push(line(a, -1, F + 0.12, end, nose), line(b, 1, F + 0.12, end, nose));
    const c0 = Math.max(heel, F - 1.9), c1 = Math.min(end, F + 1.5), open = (s: number) => CHECK + Math.max(0, c0 + 0.4 - s, s - c1 + 0.4) * 0.13; if (c1 - c0 > 1.2) rails.push({ run: false, spots: steps(c0, c1, 0.4).map((s) => edge(at(a, s), HALF - open(s), -1, HEAD * 0.8)) }, { run: false, spots: steps(c0, c1, 0.4).map((s) => edge(at(b, s), -HALF + open(s), 1, HEAD * 0.8)) });
    if (a === 0) for (const s of [-R + 0.35, -R + 1.9]) if (s < heel - 0.5) { const q = at(a, s), r = at(b, s); bars.push({ a: off(q, -HALF + 0.03, BASE + 0.05), b: off(r, HALF - 0.03, BASE + 0.05), n: q.n }); }
    for (let s = -R; s < heel; s += 0.6) for (const [k, y] of [[a, 1], [b, -1]] as const) plates.push({ p: off(at(k, s), HALF * y - y * 0.02, BASE - 0.012), n: at(k, s).n, len: 0.46 });
    for (let s = F - 1.2; s < Math.min(end, F + 1.9); s += 0.6) { const q = at(a, s), r = at(b, s); plates.push({ p: [(off(q, -HALF)[0] + off(r, HALF)[0]) / 2, (off(q, -HALF)[1] + off(r, HALF)[1]) / 2, q.p[2] + BASE - 0.012], n: q.n, len: 0.62 }); }
  }
  const timbers: Timber[] = []; for (let s = -R; s < end; s += 0.6) {
    const q = at(0, s), r = at(last, s), l = off(q, HALF), g = off(r, -HALF), x = l[0] - g[0], y = l[1] - g[1], d = Math.hypot(x, y); timbers.push({ p: [(l[0] + g[0]) / 2, (l[1] + g[1]) / 2, (l[2] + g[2]) / 2], n: [x / d, y / d], len: d + 1.02 });
  }
  // what moves the tongues stands beside their tips, on the side with more room
  const q = at(0, -R + 0.35), sides = ([1, -1] as const).map((k) => ({ k, room: Math.min(9, ...m.beside(q, 9, t.stem >> 1).filter((h) => h.y * k > 1).map((h) => h.y * k)) })).sort((a, b) => b.room - a.room)[0], hand = t.legs.every((l) => 'yp'.includes(z.f.edges[l.state >> 1].c));
  const stand: Points['stand'] = sides.room < 3.3 ? null : { p: q.p, n: q.n, side: sides.k, hand }; if (stand) for (const i of [0, 1]) if (timbers[i]) { const T = timbers[i], add = 1.15; T.p = [T.p[0] + T.n[0] * sides.k * add / 2, T.p[1] + T.n[1] * sides.k * add / 2, T.p[2]]; T.len += add; }
  const cut = (id: number, e: 0 | 1, v: number) => { const c = m.cuts.get(id) ?? m.cuts.set(id, [0, 0]).get(id)!; c[e] = Math.max(c[e], v); }; cut(t.stem >> 1, (t.stem & 1) as 0 | 1, R); for (const l of t.legs) cut(l.state >> 1, (l.state & 1) as 0 | 1, end);
  return { t, rails, tongues, bars, plates, timbers, stand, end, frog };
}

/** The rail as steel: head, web and foot, with the top shiny where wheels run. */
export function forge(b: Builder, r: Rail, yard = false) {
  const { spots } = r; if (spots.length < 2) return; const top = !r.run ? STEEL.dull : yard ? STEEL.worn : STEEL.top;
  // across, from the running edge outwards, and up: pairs that make one long face each
  const faces: [number, number, number, number, string][] = [[0, 0.262, 0, TOP, r.run ? STEEL.worn : STEEL.side], [0, TOP, 1, TOP, top], [1, TOP, 1, 0.262, STEEL.side], [1, 0.262, 0.62, 0.25, STEEL.web], [0.62, 0.25, 0.62, 0.172, STEEL.web], [0.38, 0.172, 0.38, 0.25, STEEL.web], [0.38, 0.25, 0, 0.262, STEEL.web], [9, 0.158, 0.38, 0.172, STEEL.side], [0.62, 0.172, 8, 0.158, STEEL.side]];
  const put = (q: Spot, x: number, h: number): number[] => { const v = x === 9 ? q.w / 2 - (FOOT / 2) * Math.min(1, q.w / HEAD) : x === 8 ? q.w / 2 + FOOT / 2 : x * q.w; return [q.p[0] + q.d[0] * v, q.p[1] + q.d[1] * v, q.p[2] + h - (q.low ?? 0)]; };
  for (let i = 1; i < spots.length; i++) for (const [x0, h0, x1, h1, hex] of faces) { const a = spots[i - 1], c = spots[i]; b.quad(put(a, x0, h0), put(c, x0, h0), put(c, x1, h1), put(a, x1, h1), hex); }
}
/** From further off: a flat band where the rail lies. */
export function streak(b: Builder, r: Rail, hex: string, h = 0.14) {
  for (let i = 1; i < r.spots.length; i++) { const a = r.spots[i - 1], c = r.spots[i], p = (q: Spot, x: number) => [q.p[0] + q.d[0] * x, q.p[1] + q.d[1] * x, q.p[2] + h]; b.quad(p(a, -0.028), p(c, -0.028), p(c, 0.092), p(a, 0.092), hex); }
}
/** A block lying across the track, `along` metres wide. */
export function beam(b: Builder, t: Timber, along: number, h0: number, h1: number, top: string, side: string) {
  const [x, y, z] = t.p, [nx, ny] = t.n, q = (u: number, v: number, h: number) => [x + nx * v + ny * u, y + ny * v - nx * u, z + h], l = t.len / 2, w = along / 2;
  b.quad(q(-w, -l, h1), q(w, -l, h1), q(w, l, h1), q(-w, l, h1), top); b.quad(q(-w, -l, h0), q(w, -l, h0), q(w, -l, h1), q(-w, -l, h1), side); b.quad(q(w, l, h0), q(-w, l, h0), q(-w, l, h1), q(w, l, h1), side); b.quad(q(w, -l, h0), q(w, l, h0), q(w, l, h1), q(w, -l, h1), side); b.quad(q(-w, l, h0), q(-w, -l, h0), q(-w, -l, h1), q(-w, l, h1), side);
}
export { on, part };

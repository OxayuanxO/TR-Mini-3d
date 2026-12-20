// Gives every train a track at every station for a whole day, so that no two trains hold the same track at once.
import type { Train } from './engine.ts';

/** [class, platform refs…]; `*` = made-up platform, `?` = OSM platform without a number. */
export type YardTrack = [string, ...string[]];
type Table = Record<string, Record<string, [number, number]>>; // neighbour → track → [running direction, extra cost]
export interface Yard { t: YardTrack[]; in: Table; out: Table; x?: [number, number][]; /** Stop point of each track, lon/lat. */ p: [number, number][]; /** Tracks whose platform was set by hand. */ manual?: number[]; rules?: Rule[] }
/** Hand corrections for one station. Tracks are recognised by position, so they survive a rebuild of the rail data. */
export interface Override { code: string; tracks: { at: [number, number]; platform?: string; use?: 'all' | 'pass' | 'none' }[]; rules: { at: [number, number]; no?: string; dir?: 1 | 2; cls?: string }[]; note?: string }
export interface Rule { track: number; no?: string; dir?: number; cls?: string }
export const trackAt = (y: Yard, [lon, lat]: [number, number]) => { let best = -1, d = 3; y.p.forEach(([a, b], i) => { const v = Math.hypot((a - lon) * 102000, (b - lat) * 110800); if (v < d) { d = v; best = i; } }); return best; };
export function applyOverride(y: Yard, o: Override | undefined): Yard {
  if (!o) return y;
  const out: Yard = { ...y, t: y.t.map((t) => [...t] as YardTrack), in: structuredClone(y.in), out: structuredClone(y.out), manual: [], rules: [] };
  for (const t of o.tracks) {
    const k = trackAt(y, t.at);
    if (k < 0) continue;
    if (t.platform !== undefined && t.platform !== '') { out.t[k] = [out.t[k][0], ...t.platform.split(/[,、・\s]+/).filter(Boolean)]; out.manual!.push(k); }
    if (t.use === 'pass') out.t[k] = [out.t[k][0]];
    if (t.use === 'none') for (const tab of [...Object.values(out.in), ...Object.values(out.out)]) if (Object.keys(tab).length > 1) delete tab[k];
  }
  for (const { at, ...r } of o.rules) { const track = trackAt(y, at); if (track >= 0) out.rules!.push({ ...r, track }); }
  return out;
}
/** Manual rules for a train at a station, most specific first. */
export const ruleFor = (y: Yard | undefined, t: Train): number | null => { const r = y?.rules?.filter((x) => (!x.no || x.no === t.no) && (!x.dir || x.dir === t.dir) && (!x.cls || x.cls === t.cls)).sort((a, b) => Number(!!b.no) - Number(!!a.no) || Number(!!b.cls) - Number(!!a.cls))[0]; return r ? r.track : null; };
export type Source = 'manual' | 'live' | 'history' | 'estimate';
export interface Hint { tracks: number[]; src: Source; weight: number }
/** Track per call (-1 = none usable) and where the choice came from. */
export interface Assigned { k: Int8Array; src: Source[] }
export type Hinter = (t: Train, i: number) => Hint | null;

interface Event { t: number; i: number; a: number; b: number; stop: boolean; w: number; opts: { k: number; c: number }[]; hint: Hint | null }
interface State { free: number[]; cost: number; from: State | null; pick: number }
/** How much a train's straight run matters: limited expresses before 區間快, 區間快 before locals. */
const rank = (cls: string) => (/^11[01]/.test(cls) ? 1.5 : cls === '1132' ? 1.25 : 1);
const BARE = 9000; // calling at a track without a platform is the last resort, whoever has to wait
const SIDING = 900; // a track the map calls a siding is not the main line, however straight it looks

export function candidates(y: Yard, from: string | null, to: string | null, stop: boolean): { k: number; c: number }[] {
  const A = from === null ? null : y.in[from] ?? {}, B = to === null ? null : y.out[to] ?? {}, through: { k: number; c: number }[] = [], back: { k: number; c: number }[] = [];
  y.t.forEach((t, k) => {
    const a = A?.[k], b = B?.[k];
    if ((A && !a) || (B && !b)) return;
    const c = (a?.[1] ?? 0) + (b?.[1] ?? 0) + (stop && t.length < 2 ? BARE : 0) + (A && B && t[0] !== 'm' ? SIDING : 0);
    (a && b && a[0] !== b[0] ? back : through).push({ k, c });
  });
  // Changing direction is only possible for a train that stops, and only when no straight way exists.
  return through.length ? through : stop ? back.map((o) => ({ k: o.k, c: o.c + 2000 })) : [];
}

const BEAM = 20;
export function assign(yards: Record<string, Yard>, trains: Train[], hinter?: Hinter): Assigned[] {
  const out = trains.map((t) => ({ k: new Int8Array(t.calls.length).fill(-1), src: new Array<Source>(t.calls.length).fill('estimate') })), at = new Map<string, Event[]>(), memo = new Map<string, { k: number; c: number }[]>();
  trains.forEach((t, ti) => t.calls.forEach((c, i) => {
    const y = yards[c.c];
    if (!y) return;
    const last = i === t.calls.length - 1, stop = !c.pass || !!c.hold, from = i ? t.calls[i - 1].c + (c.alt ? '~' : '') : null, to = last ? null : t.calls[i + 1].c + (t.calls[i + 1].alt ? '~' : ''), key = `${c.c}|${from}|${to}|${c.pass}`;
    let opts = memo.get(key);
    if (!opts) memo.set(key, opts = candidates(y, from, to, !c.pass));
    const list = at.get(c.c) ?? at.set(c.c, []).get(c.c)!;
    list.push({ t: ti, i, a: i === 0 ? Math.min(c.arr, c.dep) - 60 : c.arr - (stop ? 20 : 12), b: last ? Math.max(c.arr, c.dep) + 60 : c.dep + (stop ? 15 : 12), stop, w: !stop ? 3 : rank(t.cls), opts, hint: hinter?.(t, i) ?? null });
  }));
  for (const [code, events] of at) {
    const y = yards[code], n = y.t.length, twin: number[][] = Array.from({ length: n }, () => []);
    for (const [p, q] of y.x ?? []) { twin[p].push(q); twin[q].push(p); }
    events.sort((p, q) => p.a - q.a || p.b - q.b);
    // A train that stands while another comes and goes, or runs through, makes way: the main line belongs to the one that does not wait.
    const times = (e: Event) => trains[e.t].calls[e.i];
    events.forEach((p, x) => { const a = times(p); if (!p.stop) return; for (let y = x + 1; y < events.length && events[y].a < p.b; y++) { const q = events[y], b = times(q); if (b.arr >= a.arr && b.dep <= a.dep && b.dep - b.arr < a.dep - a.arr) { p.w = Math.min(p.w, 0.5); if (q.stop) q.w = Math.max(q.w, 2); } } });
    let beam: State[] = [{ free: new Array(n).fill(-1e9), cost: 0, from: null, pick: -1 }];
    for (const e of events) {
      const next: State[] = [];
      for (const s of beam) {
        if (!e.opts.length) { next.push({ free: s.free, cost: s.cost, from: s, pick: -1 }); continue; }
        for (const { k, c } of e.opts) {
          let busy = s.free[k];
          for (const q of twin[k]) busy = Math.max(busy, s.free[q]);
          const over = busy - e.a, cost = s.cost + (c >= BARE ? BARE + (c - BARE) * e.w : c * e.w) + (over > 0 ? 40000 + over * 20 : over > -60 ? (over + 60) * 3 : 0) + (e.hint && !e.hint.tracks.includes(k) ? e.hint.weight : 0), free = s.free.slice();
          free[k] = Math.max(free[k], e.b);
          next.push({ free, cost, from: s, pick: k });
        }
      }
      next.sort((p, q) => p.cost - q.cost);
      const seen = new Set<string>(); beam = [];
      for (const s of next) { const sig = s.free.map((f) => (f > e.a - 60 ? Math.round(f) : 0)).join(); if (seen.has(sig)) continue; seen.add(sig); beam.push(s); if (beam.length >= BEAM) break; }
    }
    let s: State | null = beam[0];
    for (let i = events.length - 1; i >= 0 && s; i--) { const e = events[i]; out[e.t].k[e.i] = s.pick; if (e.hint && e.hint.tracks.includes(s.pick)) out[e.t].src[e.i] = e.hint.src; s = s.from; }
  }
  return out;
}
/** Platform labels of a track: numbers known from OSM or corrections, or null when unknown. */
export const platformOf = (t: YardTrack | undefined): string | null => { const r = t?.slice(1).filter((x) => x !== '*' && x !== '?'); return r?.length ? [...new Set(r)].sort().join('・') : null; };

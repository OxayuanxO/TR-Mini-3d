// Sudden disruptions: which stretch of line a notice closes, which trains will run into it, and where to show them meanwhile.
// Everything here is inferred from the notice's own sections and stations plus the timetable, and is labelled as an estimate.
import type { App } from './app.ts';
import { dateOf, msOf, shift } from './clock.ts';
import type { Run } from './data.ts';
import type { Alert } from '../../shared/tdx.ts';

/** A stretch of line a current notice is about. */
export interface Stretch { alert: Alert; stations: string[]; set: Set<string>; since: number; blocked: boolean }
/** How a train meets a stretch: the first and last of its calls inside it, and when it is due there (seconds of its own day). */
export interface Meet { s: Stretch; i0: number; i1: number; due: number }

export class Incidents {
  private app: App; private key = ''; private list: Stretch[] = []; private memo = new Map<string, Meet | null>();
  constructor(app: App) { this.app = app; }
  /** Stations along a network line from a to b, both included. */
  path(a: string, b: string): string[] {
    for (const l of this.app.data.net.data.lines) {
      const i = l.stops.findIndex(([c]) => c === a), j = l.stops.findIndex(([c]) => c === b);
      if (i >= 0 && j >= 0) return l.stops.slice(Math.min(i, j), Math.max(i, j) + 1).map(([c]) => c);
    }
    return [a, b].filter(Boolean);
  }
  /** When a notice comes without a scope, the stretch in its words: 「隆田=善化間」「花蓮-臺東間」「A站至B站間」「A <--> B」. */
  fromText(text: string): string[][] {
    const byName = new Map<string, string>(), norm = (n: string) => n.replace(/台/g, '臺').replace(/站$/, '');
    for (const st of this.app.data.net.stations.values()) byName.set(norm(st.n), st.c);
    const out: string[][] = [];
    for (const m of text.matchAll(/([一-鿿]{1,8})站?\s*(?:<?-+>?|[=＝－—–~～至到])\s*([一-鿿]{1,6}?)站?\s*(?:間|區間|路段|之間|[:：])/g)) {
      // the words before the separator may carry more than the name ("受隆田"): try the end of them, longest first
      const tail = (w: string) => { for (let k = 0; k < w.length; k++) { const c = byName.get(norm(w.slice(k))); if (c) return c; } return undefined; };
      const head = (w: string) => { for (let k = w.length; k > 0; k--) { const c = byName.get(norm(w.slice(0, k))); if (c) return c; } return undefined; };
      const a = tail(m[1]), b = head(m[2]);
      if (a && b && a !== b && !out.some((p) => p.includes(a) && p.includes(b))) out.push(this.path(a, b));
    }
    return out;
  }
  /** Current stretches, worked out again only when the notices change. */
  stretches(): Stretch[] {
    const c = this.app.control, key = c.noticesOn() ? `${c.notices!.got}` : '';
    if (key === this.key) return this.list;
    this.key = key; this.memo.clear();
    this.list = c.current().flatMap((a) => {
      if (a.impact === 'restored' || (a.start !== null && a.start > Date.now())) return [];
      const words = `${a.title}。${a.text}`;
      const parts = a.sections.length ? a.sections.map((s) => this.path(s.a, s.b)) : a.stations.length >= 2 ? [a.stations] : this.fromText(words);
      // "全線停駛" with no section given: the whole of each line it names (typhoons, earthquakes)
      if (!parts.length && /全線/.test(words) && a.impact === 'blocked') parts.push(...this.app.data.net.data.lines.filter((l) => a.lines.some((n) => l.name === n || l.name.startsWith(n) || n.startsWith(l.name.replace(/\s.*$/, '')))).map((l) => l.stops.map(([c]) => c)));
      return parts.filter((p) => p.length >= 2).map((stations) => ({ alert: a, stations, set: new Set(stations), since: a.since ?? a.start ?? a.published ?? Date.now(), blocked: a.impact === 'blocked' || a.status === 0 }));
    });
    return this.list;
  }
  private secOf(ms: number, r: Run) { return (ms - msOf(r.date, 0)) / 1000; }
  /** The live board's record for this run: by train number, so only for the run of that number on the line about now. */
  private live(r: Run) {
    return this.app.control.owns(r) ? this.app.liveState!.trains[r.train.no] : undefined;
  }
  /** Index of the call the live board last put this run at, -1 if none. */
  seen(r: Run) { const x = this.live(r); return x ? r.train.calls.findIndex((c) => c.c === x.station) : -1; }
  /**
   * Whether this run is due on a stretch after the trouble began (ten minutes' grace, or later if the board shows it late), within
   * the next four hours, and has not been reported through it.
   */
  meet(r: Run): Meet | null {
    const now = Date.now();
    if (!this.app.control.today(r)) return null;
    const list = this.stretches(); // first: it forgets what was worked out before the newest notices came
    const live = this.live(r), key = `${r.key}|${live?.station ?? ''}|${live?.status ?? ''}`;
    if (this.memo.has(key)) return this.memo.get(key)!;
    let found: Meet | null = null;
    for (const s of list) {
      const idx = r.train.calls.flatMap((c, i) => (s.set.has(c.c) ? [i] : []));
      if (idx.length < 2) continue;
      const i0 = idx[0], i1 = idx.at(-1)!, seen = this.seen(r), late = (live?.delay ?? 0) * 60;
      const through = seen > i1 || (seen === i1 && live!.status !== 0); // at or past the far end: it got through
      const before = msOf(r.date, r.train.calls[i1].arr + late) < s.since - 600e3 && seen < 0; // by the timetable, through before it began
      const far = msOf(r.date, r.train.calls[i0].dep) > now + 4 * 3600e3;
      if (through || before || far) continue;
      if (!found || (s.blocked && !found.s.blocked)) found = { s, i0, i1, due: r.train.calls[i0].dep };
    }
    this.memo.set(key, found);
    return found;
  }
  /**
   * Seconds to add so a train does not run through a closed stretch: it waits at the station before it, or inside it if the live
   * board already has it there. Zero when the line is open or the train is not due there yet.
   */
  hold(r: Run, sec: number, delay: number): number {
    const m = this.meet(r);
    if (!m || !m.s.blocked || Date.now() < m.s.since) return 0;
    // before the stretch: at the station where it starts. Inside: at the last station reported, or a minute out of it if it had left.
    const { calls } = r.train, seen = this.seen(r), live = this.live(r);
    const limit = seen < m.i0 ? calls[m.i0].dep : live!.status === 2 ? Math.min(calls[seen].dep + 60, calls[seen + 1].arr - 30) : calls[seen].dep;
    return Math.max(0, sec - delay - limit);
  }
  /** A ride from call i to call j that goes through a closed or disrupted stretch, for the trip planner. */
  crossing(r: Run, i: number, j: number): Stretch | null {
    if (!this.app.control.today(r)) return null;
    const on = new Set(r.train.calls.slice(i, j + 1).map((c) => c.c));
    return this.stretches().filter((s) => s.stations.filter((c) => on.has(c)).length >= 2).sort((a, b) => Number(b.blocked) - Number(a.blocked))[0] ?? null;
  }
  /** Trains due on a stretch from when the trouble began to the next four hours, for the notice panel: due is seconds of the clock day. */
  trains(a: Alert): { run: Run; due: number }[] {
    const out: { run: Run; due: number; at: number }[] = [], today = dateOf(Date.now());
    for (const d of [shift(today, -1), today]) for (const r of this.app.data.day(d)) {
      const m = this.meet(r);
      if (m && m.s.alert.id === a.id) out.push({ run: r, due: m.due % 86400, at: msOf(r.date, m.due) });
    }
    return out.sort((x, y) => x.at - y.at);
  }
  /** Lines for the map: each stretch's track, coloured by how bad it is. */
  features(colors: { blocked: string; other: string }) {
    const net = this.app.data.net.data, byPair = new Map(net.sections.map((s) => [`${s.a}|${s.b}`, s.p] as const));
    return { type: 'FeatureCollection' as const, features: this.stretches().flatMap((s) => s.stations.slice(1).flatMap((b, k) => {
      const a = s.stations[k], p = byPair.get(`${a}|${b}`) ?? byPair.get(`${b}|${a}`);
      return p ? [{ type: 'Feature' as const, properties: { color: s.blocked ? colors.blocked : colors.other, id: s.alert.id }, geometry: { type: 'LineString' as const, coordinates: p } }] : [];
    })) };
  }
}

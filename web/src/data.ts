import { Net, makeTrain, locate, type Network, type Pattern, type Train, type Where } from '../../shared/engine.ts';
import { applyPlan, type Plan } from '../../shared/dispatch.ts';
import { events, type Event } from '../../shared/events.ts';
import { applyOverride, assign, platformOf, ruleFor, type Assigned, type Hinter, type Override, type Yard } from '../../shared/yard.ts';
import { dateOf, shift } from './clock.ts';
import { getJson } from './http.ts';
import { Rolling } from './rolling.ts';

export type Kind = 'emu3000' | 'tilting' | 'tzechiang' | 'chukuang' | 'fastlocal' | 'local' | 'other';
/** `color` follows the light or dark theme (theme.ts); `paint` is the fixed colour of the 3D cars. */
export const KINDS: { id: Kind; name: string; color: string; paint: string; rank: number }[] = [
  { id: 'emu3000', name: '新自強', color: '#b4122f', paint: '#b4122f', rank: 6 },
  { id: 'tilting', name: '太魯閣／普悠瑪', color: '#8a35a3', paint: '#8a35a3', rank: 7 },
  { id: 'tzechiang', name: '自強', color: '#dd6a00', paint: '#dd6a00', rank: 5 },
  { id: 'chukuang', name: '莒光', color: '#775a00', paint: '#775a00', rank: 4 },
  { id: 'fastlocal', name: '區間快', color: '#0c8861', paint: '#0c8861', rank: 3 },
  { id: 'local', name: '區間車', color: '#1c63ad', paint: '#1c63ad', rank: 2 },
  { id: 'other', name: '其他', color: '#4e5d66', paint: '#4e5d66', rank: 1 },
];
export const kindInfo = new Map(KINDS.map((k) => [k.id, k]));
export interface DayVersion { seen: string; updated: string; trains: number[]; notes: Record<string, string>; plan?: Plan }
export interface Status { lastFetch: string; published: string; from: string; to: string; patterns: number }
export interface Run { key: string; date: string; train: Train; kind: Kind; note?: string }
export interface Active { run: Run; where: Where; t: number; delay: number; /** Position is a guess: drawn faint. */ dim?: boolean; /** Below 1 while it fades out of one place and into another. */ solid?: number }

export { getJson };

export class Data {
  net!: Net;
  status!: Status;
  versions!: Record<string, DayVersion[]>;
  patterns!: Record<string, Pattern>;
  types!: Record<string, { code: string; name: string; icon: Kind }>;
  dates: string[] = [];
  /** Which train set every run is drawn with. */
  rolling!: Rolling;
  /** Tracks and platforms of every station, as mapped and after hand corrections. */
  rawYards!: Record<string, Yard>;
  yards!: Record<string, Yard>;
  shipped: Record<string, Override> = {};
  local: Record<string, Override> = {};
  /** Extra knowledge about tracks (live board, history); set by the live module. */
  hinter: Hinter | null = null;
  /** Live platform of a call, when the board has one. */
  livePlatform: (run: Run, i: number) => string | null = () => null;
  /** Delay per train for choosing tracks; `liveOn` says whether the clock shows the present. */
  liveShift: ((r: Run) => number) | null = null;
  liveOn = false;
  /** Trains a current notice says do not run: left off the map, the 3D view and the counts. */
  skip: ((r: Run) => boolean) | null = null;
  /** Trains whose drawn position is only a guess right now (held back from a closed line). */
  dim: ((r: Run) => boolean) | null = null;
  /** How fast a train is drawn against its timetable, and how solid. */
  rate: ((r: Run) => number) | null = null; solid: ((r: Run) => number) | null = null;
  private liveTracks: Map<string, Assigned> | null = null;
  private assigned = new Map<string, Map<string, Assigned>>();
  private trains = new Map<number, Train | null>();
  private days = new Map<string, Run[]>();
  async load() {
    const [yards, shipped, net, tt, types, forms] = await Promise.all([getJson<Record<string, Yard>>('yard.json'), getJson<Record<string, Override>>('overrides.json'), getJson<Network>('network.json'), getJson<{ status: Status; patterns: Record<string, Pattern>; days: Record<string, DayVersion[]> }>('timetable.json'), getJson<{ types: Data['types'] }>('train-types.json'), getJson<ConstructorParameters<typeof Rolling>[1]>('formations.json')]);
    this.net = new Net(net); this.status = tt.status; this.patterns = tt.patterns; this.versions = tt.days; this.types = types.types;
    this.dates = Object.keys(tt.days).sort();
    this.rolling = new Rolling(this, forms);
    this.rawYards = yards; this.shipped = shipped;
    try { this.local = JSON.parse(localStorage.getItem('tra-overrides') ?? '{}'); } catch { this.local = {}; }
    this.correct();
  }
  /** Hand corrections: those made in this browser win over those shipped with the site. */
  correct() { this.yards = Object.fromEntries(Object.entries(this.rawYards).map(([c, y]) => [c, applyOverride(y, this.local[c] ?? this.shipped[c])])); this.assigned.clear(); }
  saveLocal(c: string, o: Override | null) { if (o) this.local[c] = o; else delete this.local[c]; localStorage.setItem('tra-overrides', JSON.stringify(this.local)); this.correct(); }
  forget() { this.assigned.clear(); this.liveTracks = null; }
  private hint: Hinter = (t, i) => { const c = t.calls[i].c, k = ruleFor(this.yards[c], t); return k !== null ? { tracks: [k], src: 'manual', weight: 60000 } : this.hinter?.(t, i) ?? null; };
  /** Re-plans today's tracks around late trains, changing as little as possible. */
  refreshLive() {
    const today = dateOf(Date.now()), shiftOf = this.liveShift;
    if (!shiftOf || !this.has(today)) { this.liveTracks = null; return; }
    const runs = this.day(today), was = this.liveTracks, late = runs.map((r) => { const d = shiftOf(r); return d ? { ...r.train, calls: r.train.calls.map((c) => ({ ...c, arr: c.arr + d, dep: c.dep + d })) } : r.train; }), index = new Map(late.map((t, i) => [t, i]));
    const got = assign(this.yards, late, (t, i) => { const r = runs[index.get(t)!], k = (was?.get(r.key) ?? this.tracks(r, true)).k[i]; return this.hint(t, i) ?? (k >= 0 ? { tracks: [k], src: 'estimate', weight: 1500 } : null); });
    this.liveTracks = new Map(runs.map((r, i) => [r.key, got[i]]));
  }
  /** Track of every call of a train, solved for the whole day so that no two trains share one. */
  tracks(run: Run, planned = false): Assigned {
    if (!planned && this.liveOn && this.liveTracks?.has(run.key)) return this.liveTracks.get(run.key)!;
    const day = run.key.slice(0, run.key.indexOf('/'));
    let m = this.assigned.get(day);
    if (!m) {
      const [date, version] = day.split('#'), runs = this.day(date, version === undefined ? undefined : +version);
      const got = assign(this.yards, runs.map((r) => r.train), this.hint);
      m = new Map(runs.map((r, i) => [r.key, got[i]]));
      if (this.assigned.size > 4) this.assigned.delete(this.assigned.keys().next().value!);
      this.assigned.set(day, m);
    }
    return m.get(run.key)!;
  }
  platform(run: Run, i: number): { text: string; src: 'official' | 'estimate' | 'manual' } | null {
    const seen = this.livePlatform(run, i);
    if (seen) return { text: /^\d+\w?$/.test(seen) ? `${seen}月台` : seen, src: 'official' };
    const a = this.tracks(run), k = a?.k[i] ?? -1, y = this.yards[run.train.calls[i].c];
    if (k < 0 || !y) return null;
    const ref = platformOf(y.t[k]);
    return { text: ref ? `${ref}月台` : `股道${k + 1}`, src: a.src[i] === 'manual' || y.manual?.includes(k) ? 'manual' : a.src[i] === 'live' ? 'official' : 'estimate' };
  }
  kind(cls: string): Kind { return this.types[cls]?.icon ?? 'other'; }
  typeName(cls: string) { return this.types[cls]?.name ?? `車種代碼 ${cls}`; }
  train(id: number): Train | null {
    if (!this.trains.has(id)) this.trains.set(id, makeTrain(this.net, id, this.patterns[id]));
    return this.trains.get(id)!;
  }
  has(date: string) { return !!this.versions[date]; }
  /** Trains that start on this service date, from the newest version of its timetable (or the given version). */
  day(date: string, version?: number): Run[] {
    const key = version === undefined ? date : `${date}#${version}`, hit = this.days.get(key);
    if (hit) return hit;
    const list = this.versions[date], v = list?.[version ?? list.length - 1];
    const ids = (v?.trains ?? []).filter((id) => this.train(id)), trains = applyPlan(ids.map((id) => this.train(id)!), v?.plan);
    const runs = trains.map((train, i): Run => ({ key: `${key}/${train.no}`, date, train, kind: this.kind(train.cls), note: v!.notes[ids[i]] }));
    if (this.days.size > 8) this.days.delete(this.days.keys().next().value!);
    this.days.set(key, runs);
    return runs;
  }
  private waits = new Map<string, { runs: Run[]; list: Event[]; of: Map<string, Event[]> }>();
  /** Overtakes and meets of a day by the timetable (delays not included); indexes point into `runs`. */
  events(date: string) {
    let e = this.waits.get(date);
    if (!e) {
      const runs = this.day(date), list = events(this.net, runs.map((r) => r.train)), of = new Map<string, Event[]>();
      for (const x of list) for (const i of [x.wait, x.go]) (of.get(runs[i].train.no) ?? of.set(runs[i].train.no, []).get(runs[i].train.no)!).push(x);
      e = { runs, list, of };
      if (this.waits.size > 3) this.waits.delete(this.waits.keys().next().value!);
      this.waits.set(date, e);
    }
    return e;
  }
  /** Which of these runs are moving or standing at a station at this second of their day. */
  moving(runs: Run[], sec: number): Active[] { return runs.flatMap((run) => { if (sec < run.train.start - 60 || sec > run.train.end + 60) return []; const where = locate(run.train, sec); return where ? [{ run, where, t: sec, delay: 0 }] : []; }); }
  find(date: string, no: string) { return this.day(date).find((r) => r.train.no === no); }
  /** The run of this number to show at this moment: last night's while it is still out (late trains run on past midnight), else today's. */
  pick(date: string, sec: number, no: string, delayOf: (r: Run) => number) { const y = this.find(shift(date, -1), no); if (y && sec + 86400 - delayOf(y) <= y.train.end + 60) return y; return this.find(date, no) ?? y; }
  /** Everything on the line at this moment, including trains that left before midnight. */
  active(date: string, sec: number, delayOf: (r: Run) => number): Active[] {
    const out: Active[] = [];
    for (const [d, add] of [[date, 0], [shift(date, -1), 86400]] as const) for (const run of this.day(d)) {
      if (this.skip?.(run)) continue;
      const delay = delayOf(run), t = sec + add - delay;
      if (t < run.train.start - 60 || t > run.train.end + 60) continue;
      const where = locate(run.train, t);
      if (!where) continue;
      if (where.kind === 'run') where.speed *= this.rate?.(run) ?? 1; // as fast as it is drawn
      out.push({ run, where, t, delay, dim: this.dim?.(run) || undefined, solid: this.solid?.(run) });
    }
    return out;
  }
}

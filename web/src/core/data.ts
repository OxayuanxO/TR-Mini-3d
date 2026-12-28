import { nowMs } from './now.ts';
import {
  Net,
  makeTrain,
  locate,
  type Network,
  type Pattern,
  type Train,
  type Where,
} from '../../../shared/model/engine.ts';
import { applyPlan } from '../../../shared/model/dispatch.ts';
import type { Habits } from '../../../shared/model/hold.ts';
import type { Floors } from '../../../shared/model/slack.ts';
import { unpack, type Version } from '../../../shared/ttpack.ts';
import { events, type Event } from '../../../shared/model/events.ts';
import { listed, turns, type Turns } from '../../../shared/model/turns.ts';
import {
  applyOverride,
  assign,
  platformOf,
  ruleFor,
  tracksFrom,
  type Assigned,
  type Hinter,
  type Override,
  type Yard,
} from '../../../shared/model/yard.ts';
import { dateOf, msOf, secOf, shift } from './clock.ts';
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
export type DayVersion = Version;
export interface Status {
  lastFetch: string;
  published: string;
  from: string;
  to: string;
  patterns: number;
}
export interface Run {
  key: string;
  date: string;
  train: Train;
  kind: Kind;
  note?: string;
}
export interface Active {
  run: Run;
  where: Where;
  t: number;
  delay: number;
  /** Position is a guess: drawn faint. */ dim?: boolean;
  /** Below 1 while it fades out of one place and into another. */ solid?: number;
}

/** Times that differ from the timetable: `key` changes with them, `sec` is the second of that day the page shows. */
export interface Went {
  key: string;
  sec: number;
  /** From this second on it is only likely; before it, it is known. */ from: number;
  /** Seconds late when it comes to call `i`, or leaves it. */ late(r: Run, i: number, leaving: boolean): number;
  gone(r: Run): boolean;
}
/** An overtake or a meet as it happens; `was`: where the timetable has the two do this, if that is another station; `guess`: still to come, and not at this station by the timetable. */
export interface Real extends Event {
  was?: string;
  guess?: boolean;
}
interface Waits {
  key: string;
  runs: Run[];
  list: Real[];
  of: Map<string, Real[]>;
  /** The same by the timetable alone. */ plan: Event[];
}
export { getJson };

export class Data {
  net!: Net;
  status!: Status;
  versions!: Record<string, DayVersion[]>;
  patterns!: Record<string, Pattern>;
  types!: Record<string, { code: string; name: string; icon: Kind }>;
  dates: string[] = [];
  /** Dates past the end of the timetable, and the day of the same weekday whose trains stand in for them. Only when the site has not been updated for two months. */
  lent = new Map<string, string>();
  /** Which train set every run is drawn with. */
  rolling!: Rolling;
  /** The quickest timetabled runs and shortest stands of each kind of train: what a late one can win back. */ floors!: Floors;
  /** Where trains are held sooner, or later, than elsewhere. */ habits!: Habits;
  /** Tracks and platforms of every station, as mapped and after hand corrections. */
  rawYards!: Record<string, Yard>;
  yards!: Record<string, Yard>;
  shipped: Record<string, Override> = {};
  local: Record<string, Override> = {};
  /** Extra knowledge about tracks (live board, history); set by the live module. */
  hinter: Hinter | null = null;
  /** Whether platforms seen on earlier days are known: then tracks are worked out here instead of taken from the timetable file. */
  learned: () => boolean = () => false;
  /** Live platform of a call, when the board has one. */
  livePlatform: (run: Run, i: number) => string | null = () => null;
  /** Seconds late of a train when it gets to call `i` or leaves it, for choosing tracks; `liveOn` says whether the clock shows the present. */
  liveShift: ((r: Run, i: number, leaving: boolean) => number) | null = null;
  /** How the trains of a day really ran, or are likely to: null where only the timetable is known. */
  went: ((date: string) => Went | null) | null = null;
  liveOn = false;
  /** Trains a current notice says do not run: left off the map, the 3D view and the counts. */
  skip: ((r: Run) => boolean) | null = null;
  /** Trains whose drawn position is only a guess right now (held back from a closed line). */
  dim: ((r: Run) => boolean) | null = null;
  /** Where trains run on the other direction's track, and which trains do not (see Zones.turned). */ turned:
    (() => Set<string>) | null = null;
  keeps: ((c: Run['train']['calls']) => boolean) | null = null;
  /** m/s a train is drawn at, where that is not what its timetable makes it; and how solid it is drawn. */
  speed: ((r: Run) => number | undefined) | null = null;
  solid: ((r: Run) => number) | null = null;
  /** Whether something keeps a train where it stands. */ kept: ((r: Run) => boolean) | null = null;
  private liveTracks: Map<string, Assigned> | null = null;
  private assigned = new Map<string, Map<string, Assigned>>();
  private trains = new Map<number, Train | null>();
  private days = new Map<string, Run[]>();
  async load() {
    const [yards, shipped, net, tt, types, forms, floors, habits] = await Promise.all([
      getJson<Record<string, Yard>>('yard.json'),
      getJson<Record<string, Override>>('overrides.json'),
      getJson<Network>('network.json'),
      getJson<Parameters<typeof unpack<Status>>[0]>('timetable.json').then(unpack),
      getJson<{ types: Data['types'] }>('train-types.json'),
      getJson<ConstructorParameters<typeof Rolling>[1]>('formations.json'),
      getJson<Floors>('floors.json'),
      getJson<Habits>('habits.json'),
    ]);
    this.net = new Net(net);
    this.floors = floors;
    this.habits = habits;
    this.status = tt.status;
    this.patterns = tt.patterns;
    this.versions = tt.days;
    this.types = types.types;
    this.dates = Object.keys(tt.days).sort();
    this.lend(dateOf(nowMs()));
    this.rolling = new Rolling(this, forms);
    this.duty = [forms.tones, forms.duties];
    this.rawYards = yards;
    this.shipped = shipped;
    try {
      this.local = JSON.parse(localStorage.getItem('tra-overrides') ?? '{}');
    } catch {
      this.local = {};
    }
    this.correct();
  }
  /** An old copy of the site goes on with the last week it knows, weekday by weekday, instead of showing nothing. */
  private lend(today: string) {
    const last = this.dates.at(-1)!;
    if (today <= last) return;
    const week = this.dates.slice(-7),
      day = (d: string) => new Date(msOf(d, 43200)).getUTCDay();
    for (let d = shift(today, -1), n = 0; n < 9; n++, d = shift(d, 1)) {
      const from = d > last && week.find((x) => day(x) === day(d));
      if (!from) continue;
      this.versions[d] = this.versions[from].slice(-1);
      this.lent.set(d, from);
    }
    this.dates = Object.keys(this.versions).sort();
  }
  /** Hand corrections: those made in this browser win over those shipped with the site. */
  correct() {
    this.yards = Object.fromEntries(
      Object.entries(this.rawYards).map(([c, y]) => [c, applyOverride(y, this.local[c] ?? this.shipped[c])]),
    );
    this.corrected = Object.keys(this.local).length > 0;
    this.assigned.clear();
  }
  /** Whether this browser has corrections of its own. */ private corrected = false;
  saveLocal(c: string, o: Override | null) {
    if (o) this.local[c] = o;
    else delete this.local[c];
    localStorage.setItem('tra-overrides', JSON.stringify(this.local));
    this.correct();
  }
  forget() {
    this.assigned.clear();
    this.replays.clear();
    this.liveTracks = null;
  }
  private hint: Hinter = (t, i) => {
    const c = t.calls[i].c,
      k = ruleFor(this.yards[c], t);
    return k !== null ? { tracks: [k], src: 'manual', weight: 60000 } : (this.hinter?.(t, i) ?? null);
  };
  private duty: Parameters<typeof listed>[0] = [];
  private linked = new Map<string, Turns & { prev: Int32Array; at: Map<string, number> }>();
  /** Which train goes on with whose cars on a day. */
  turns(day: string) {
    let t = this.linked.get(day);
    if (!t) {
      const runs = this.day(...this.split(day)),
        got = turns(
          this.net,
          runs.map((r) => r.train),
          listed(this.duty, runs[0]?.date ?? ''),
        ),
        prev = new Int32Array(runs.length).fill(-1);
      got.next.forEach((j, i) => {
        if (j >= 0) prev[j] = i;
      });
      this.linked.set(day, (t = { ...got, prev, at: new Map(runs.map((r, i) => [r.key, i])) }));
      if (this.linked.size > 4) this.linked.delete(this.linked.keys().next().value!);
    }
    return t;
  }
  /** The train the same cars run next (1) or ran before (-1); `sure` when the duties say so. */
  mate(run: Run, way: 1 | -1): { run: Run; sure: boolean } | null {
    if (!run.key) return null;
    const day = run.key.slice(0, run.key.indexOf('/')),
      t = this.turns(day),
      i = t.at.get(run.key) ?? -1,
      j = i < 0 ? -1 : way > 0 ? t.next[i] : t.prev[i];
    return j < 0 ? null : { run: this.day(...this.split(day))[j], sure: !!t.sure[way > 0 ? i : j] };
  }
  private split(day: string): [string, number | undefined] {
    const [date, version] = day.split('#');
    return [date, version === undefined ? undefined : +version];
  }
  /** Re-plans today's tracks around late trains, changing as little as possible: from a quarter of an hour ago to an hour and a half from now, further ahead the timetable is as good a guess. */
  refreshLive() {
    const today = dateOf(nowMs()),
      shiftOf = this.liveShift;
    if (!shiftOf || !this.has(today)) {
      this.liveTracks = null;
      return;
    }
    const runs = this.day(today),
      was = this.liveTracks,
      late = runs.map((r) => {
        const calls = r.train.calls,
          d = calls.map((_, i) => [shiftOf(r, i, false), shiftOf(r, i, true)]);
        return d.some(([a, b]) => a || b)
          ? { ...r.train, calls: calls.map((c, i) => ({ ...c, arr: c.arr + d[i][0], dep: c.dep + d[i][1] })) }
          : r.train;
      }),
      index = new Map(late.map((t, i) => [t, i]));
    const now = secOf(nowMs()),
      plan = runs.map((r) => this.tracks(r, true));
    const got = assign(
      this.yards,
      late,
      (t, i) => {
        const n = index.get(t)!,
          k = (was?.get(runs[n].key) ?? plan[n]).k[i];
        return this.hint(t, i) ?? (k >= 0 ? { tracks: [k], src: 'estimate', weight: 1500 } : null);
      },
      this.turns(today).next,
      [now - 900, now + 5400],
    );
    this.liveTracks = new Map(
      runs.map((r, n) => {
        const { k, src } = got[n],
          p = was?.get(r.key) ?? plan[n];
        k.forEach((x, i) => {
          if (x < 0) {
            k[i] = p.k[i];
            src[i] = p.src[i];
          }
        });
        return [r.key, got[n]];
      }),
    );
  }
  /** Track of every call of a train, solved for the whole day so that no two trains share one. */
  tracks(run: Run, planned = false): Assigned {
    if (!planned && this.liveOn && this.liveTracks?.has(run.key)) return this.liveTracks.get(run.key)!;
    const real = planned || this.liveOn ? undefined : this.replayed(run);
    if (real) return real;
    const day = run.key.slice(0, run.key.indexOf('/'));
    let m = this.assigned.get(day);
    if (!m) {
      const [date, version] = this.split(day),
        runs = this.day(date, version),
        ready = this.versions[date]?.at(version ?? -1)?.tracks?.filter((x) => x);
      const got =
        ready?.length === runs.length && !this.corrected && !this.learned()
          ? ready.map(tracksFrom)
          : assign(
              this.yards,
              runs.map((r) => r.train),
              this.hint,
              this.turns(day).next,
            );
      m = new Map(runs.map((r, i) => [r.key, got[i]]));
      if (this.assigned.size > 4) this.assigned.delete(this.assigned.keys().next().value!);
      this.assigned.set(day, m);
    }
    return m.get(run.key)!;
  }
  private replays = new Map<string, { key: string; hour: number; of: Map<string, Assigned> }>();
  /** Tracks for a time that is not now, by when the trains came and went: an hour at a time, changing as little as possible. */
  private replayed(run: Run): Assigned | undefined {
    if (run.key.includes('#')) return undefined;
    const w = this.went?.(run.date);
    if (!w || w.sec < 0 || w.sec > 108000) return undefined;
    const hour = Math.floor(w.sec / 3600),
      had = this.replays.get(run.date);
    if (had?.key === w.key && had.hour === hour) return had.of.get(run.key);
    const runs = this.day(run.date),
      moved = this.moved(runs, w),
      plan = runs.map((r) => (had?.key === w.key && had.of.get(r.key)) || this.tracks(r, true)),
      index = new Map(moved.map((t, i) => [t, i])),
      got = assign(
        this.yards,
        moved,
        (t, i) => {
          const k = plan[index.get(t)!].k[i];
          return k >= 0 ? { tracks: [k], src: 'estimate', weight: 1500 } : this.hint(t, i);
        },
        this.turns(run.date).next,
        [hour * 3600 - 1800, hour * 3600 + 7200],
      ),
      of = new Map(
        runs.map((r, n) => {
          const { k, src } = got[n];
          k.forEach((x, i) => {
            if (x < 0) [k[i], src[i]] = [plan[n].k[i], plan[n].src[i]];
          });
          return [r.key, got[n]];
        }),
      );
    if (this.replays.size > 3) this.replays.delete(this.replays.keys().next().value!);
    this.replays.set(run.date, { key: w.key, hour, of });
    return of.get(run.key);
  }
  /** The trains of a day by the times at which they really came and went, or are likely to; one that did not run keeps its timetable. null: nothing but the timetable is known. */
  asRun(date: string): Train[] | null {
    const w = this.went?.(date);
    if (!w) return null;
    const runs = this.day(date);
    return this.moved(runs, w).map((t, i) => (w.gone(runs[i]) ? runs[i].train : t));
  }
  /** The trains with the times at which they really come and go. */
  private moved(runs: Run[], w: Went): Train[] {
    return runs.map((r) => {
      if (w.gone(r)) return { ...r.train, calls: r.train.calls.map((c) => ({ ...c, arr: -1e6, dep: -1e6 })) };
      let was = -Infinity; // rounded and worked out from different things: never out of order
      return {
        ...r.train,
        calls: r.train.calls.map((c, i) => {
          const arr = Math.max(was, c.arr + w.late(r, i, false)),
            dep = Math.max(arr, c.dep + w.late(r, i, true));
          was = dep;
          return { ...c, arr, dep };
        }),
      };
    });
  }
  platform(run: Run, i: number): { text: string; src: 'official' | 'estimate' | 'manual' } | null {
    const seen = this.livePlatform(run, i);
    if (seen) return { text: /^\d+\w?$/.test(seen) ? `${seen}月台` : seen, src: 'official' };
    const a = this.tracks(run),
      k = a?.k[i] ?? -1,
      y = this.yards[run.train.calls[i].c];
    if (k < 0 || !y) return null;
    const ref = platformOf(y.t[k]);
    return {
      text: ref ? `${ref}月台` : `股道${k + 1}`,
      src: a.src[i] === 'manual' || y.manual?.includes(k) ? 'manual' : a.src[i] === 'live' ? 'official' : 'estimate',
    };
  }
  /** A class TRA has added since is treated as the plain one of its family (110x 自強, 111x 莒光, 113x 區間車): the table of classes is only as new as the site. */
  known(cls: string): string {
    if (this.types[cls]) return cls;
    let k = this.kin.get(cls);
    if (k === undefined)
      this.kin.set(
        cls,
        (k =
          Object.keys(this.types)
            .sort()
            .find((c) => c.slice(0, 3) === cls.slice(0, 3) && !/專開|郵輪|觀光/.test(this.types[c].name)) ?? cls),
      );
    return k;
  }
  private kin = new Map<string, string>();
  kind(cls: string): Kind {
    return this.types[this.known(cls)]?.icon ?? 'other';
  }
  typeName(cls: string) {
    const k = this.known(cls);
    return k === cls
      ? (this.types[cls]?.name ?? `車種代碼 ${cls}`)
      : `${this.types[k].name.replace(/\(.*/, '')}(新車種，代碼 ${cls})`;
  }
  train(id: number): Train | null {
    if (!this.trains.has(id)) this.trains.set(id, makeTrain(this.net, id, this.patterns[id]));
    return this.trains.get(id)!;
  }
  has(date: string) {
    return !!this.versions[date];
  }
  /** Trains that start on this service date, from the newest version of its timetable (or the given version). */
  day(date: string, version?: number): Run[] {
    const key = version === undefined ? date : `${date}#${version}`,
      hit = this.days.get(key);
    if (hit) return hit;
    const list = this.versions[date],
      v = list?.[version ?? list.length - 1];
    const ids = (v?.trains ?? []).filter((id) => this.train(id)),
      trains = applyPlan(
        ids.map((id) => this.train(id)!),
        v?.plan,
      );
    const runs = trains.map((train, i): Run => ({
      key: `${key}/${train.no}`,
      date,
      train,
      kind: this.kind(train.cls),
      note: v!.notes[ids[i]],
    }));
    if (this.days.size > 8) this.days.delete(this.days.keys().next().value!);
    this.days.set(key, runs);
    return runs;
  }
  private waits = new Map<string, Waits>();
  /** Overtakes and meets of a day by the timetable alone; indexes point into the day's runs. */
  planned(date: string): Event[] {
    const had = this.waits.get(date);
    return (
      had?.plan ??
      events(
        this.net,
        this.day(date).map((r) => r.train),
      )
    );
  }
  /** The same as they really happen: with the delays of today, what has been and what is likely, or by the record of a past day. By the timetable where nothing else is known. */
  events(date: string): Waits {
    const w = this.went?.(date) ?? null,
      key = w?.key ?? '',
      had = this.waits.get(date);
    if (had?.key === key) return had;
    const runs = this.day(date),
      plan = this.planned(date);
    let list: Real[] = plan;
    if (w) {
      const at = new Map(plan.map((e) => [`${e.kind}${e.wait}/${e.go}`, e])),
        moved = this.moved(runs, w);
      list = events(this.net, moved)
        .filter((e) => !w.gone(runs[e.wait]) && !w.gone(runs[e.go]))
        .map((e) => {
          const p = at.get(`${e.kind}${e.wait}/${e.go}`);
          if (p?.c === e.c && Math.abs(p.t - e.t) < 60 && Math.abs(p.secs - e.secs) < 60) return p;
          const moved = p?.c !== e.c;
          return { ...e, sure: false, ...(p && moved && { was: p.c }), ...(moved && e.t > w.from && { guess: true }) };
        });
    }
    const of = new Map<string, Real[]>();
    for (const x of list)
      for (const i of [x.wait, x.go])
        (of.get(runs[i].train.no) ?? of.set(runs[i].train.no, []).get(runs[i].train.no)!).push(x);
    const e = { key, runs, list, of, plan };
    if (this.waits.size > 3) this.waits.delete(this.waits.keys().next().value!);
    this.waits.delete(date);
    this.waits.set(date, e);
    return e;
  }
  /** Which of these runs are moving or standing at a station at this second of their day. */
  moving(runs: Run[], sec: number): Active[] {
    return runs.flatMap((run) => {
      if (sec < run.train.start - 60 || sec > run.train.end + 60) return [];
      const where = locate(run.train, sec);
      return where ? [{ run, where, t: sec, delay: 0 }] : [];
    });
  }
  find(date: string, no: string) {
    return this.day(date).find((r) => r.train.no === no);
  }
  /** The run of this number to show at this moment: last night's while it is still out (late trains run on past midnight), else today's. */
  pick(date: string, sec: number, no: string, delayOf: (r: Run) => number) {
    const y = this.find(shift(date, -1), no);
    if (y && sec + 86400 - delayOf(y) <= y.train.end + 60) return y;
    return this.find(date, no) ?? y;
  }
  /** Everything on the line at this moment, including trains that left before midnight. */
  active(date: string, sec: number, delayOf: (r: Run) => number): Active[] {
    const out: Active[] = [];
    for (const [d, add] of [
      [date, 0],
      [shift(date, -1), 86400],
    ] as const)
      for (const run of this.day(d)) {
        if (sec + add < run.train.start - 1800) continue; // not out yet, however early it may be
        if (this.skip?.(run)) continue;
        const delay = delayOf(run),
          t = sec + add - delay;
        if (t < run.train.start - 60 || t > run.train.end + 60) continue;
        const where = locate(run.train, t);
        if (!where) continue;
        if (where.kind === 'run') where.speed = this.speed?.(run) ?? where.speed; // as fast as it is drawn
        out.push({ run, where, t, delay, dim: this.dim?.(run) || undefined, solid: this.solid?.(run) });
      }
    return out;
  }
}

// What a display on a platform shows: the two trains that use its track next, by the timetable and by what the railway reports of them now.
import kinds from '../../../data/train-types.json' with { type: 'json' };
import { hms } from '../../../shared/model/engine.ts';
import { platformOf } from '../../../shared/model/yard.ts';
import type { App } from './app.ts';
import { shift } from './clock.ts';
import type { Run } from './data.ts';
import type { Board, Row, Sort } from '../scene/station/words.ts';

/** TRA's own words for the running text of a display: whole sentences, as many as fit. The title alone ("外物入侵") says neither where nor what it means. */
export const tickerOf = (text: string, room = 130) => {
  let out = '';
  for (const s of text.replace(/\s+/g, '').match(/[^。；！!]+[。；！!]*/g) ?? []) {
    if (out && out.length + s.length > room) break;
    out += s;
  }
  return out.slice(0, room);
};

interface Due {
  run: Run;
  i: number;
  /** Second of its day at which it leaves, or arrives where it ends. */ t: number;
}
/** 竹南 and 彰化, where the lines through the hills and along the coast part and meet. */
const FORK = ['1250', '3360'],
  LATEST = 6 * 3600,
  /** How far ahead a train is shown: not the first one of tomorrow all afternoon. */ AHEAD = 5 * 3600,
  /** Seconds before it arrives, and before a train that starts here leaves, from which it is announced. */ NEAR = 90,
  FIRST = 300,
  /** How long a cancelled train stays on, and one that ended here. */ GONE = 120,
  STAYS = 30;
const SORT: Partial<Record<Run['kind'], Sort>> = {
  emu3000: 'emu3000',
  tzechiang: 'tzechiang',
  chukuang: 'chukuang',
  fastlocal: 'fast',
  local: 'local',
  other: 'plain',
};
export class Departures {
  private app: App;
  private days = new Map<string, Due[]>();
  private seen = new Map<
    string,
    { at: number; next: Map<number, { d: Due; now: number; t: number }[]>; b: Map<number, Board> }
  >();
  constructor(app: App) {
    this.app = app;
  }
  /** All stops of a day at a station, in order of time. */
  private of(date: string, code: string): Due[] {
    const { data } = this.app,
      key = `${date}|${data.versions[date]?.length ?? 0}|${code}`,
      hit = this.days.get(key);
    if (hit) return hit;
    const l: Due[] = [];
    for (const run of data.day(date)) {
      const all = run.train.calls;
      for (let i = 0; i < all.length; i++) {
        const c = all[i];
        if (c.c === code && !c.pass && !c.hold) l.push({ run, i, t: i === all.length - 1 ? c.arr : c.dep });
      }
    }
    l.sort((a, b) => a.t - b.t);
    if (this.days.size > 24) this.days.delete(this.days.keys().next().value!);
    this.days.set(key, l);
    return l;
  }
  private row({ run, i }: Due, now: number): Row {
    const { control, data } = this.app,
      { calls, line, cls, no } = run.train,
      end = i === calls.length - 1,
      last = calls[end ? i : calls.length - 1],
      who = (c: string) => {
        const { n, en } = data.net.stations.get(c)!;
        return { n, en: en.replace(/_.*/, '') };
      },
      late = this.app.delayOf(run),
      arr = calls[i].arr + late,
      told = control.reported(run),
      min = told ? control.lateMinutes(run) : 0;
    const off = control.cancelled(run) || control.offAt(run).includes(calls[i].c) || i < control.fromAt(run),
      open = off ? '' : control.doubts(run).includes(i) ? '可能停駛' : control.openAt(run, i, i < calls.length - 1),
      a = calls.findIndex((c) => c.c === FORK[0]),
      b = calls.findIndex((c) => c.c === FORK[1]),
      set = data.rolling.sets[data.rolling.of(run).id],
      cars = set ? set.cars.filter((c) => !/^!?(van-|(e|r|ct|ck)\d+(-|$))/.test(c)).length : 0;
    return {
      no,
      time: hms(end ? calls[i].arr : calls[i].dep).slice(0, 5),
      to: who(last.c).n,
      toEn: who(last.c).en,
      end,
      kind:
        run.kind === 'tilting'
          ? /普悠瑪/.test((kinds.types as Record<string, { name: string }>)[data.known(cls)]?.name ?? '')
            ? 'puyuma'
            : 'taroko'
          : (SORT[run.kind] ?? 'plain'),
      stops: calls
        .slice(i + 1)
        .filter((c) => !c.pass && !c.hold)
        .map((c) => who(c.c).n),
      stopsEn: calls
        .slice(i + 1)
        .filter((c) => !c.pass && !c.hold)
        .map((c) => who(c.c).en),
      via: a >= i && b >= i ? (line === 1 ? '山線' : line === 2 ? '海線' : '') : '',
      cars,
      state: off ? 'cancel' : open ? 'unsure' : told ? (min > 0 ? 'late' : 'ok') : 'none',
      late: min,
      near: !off && !open && now > arr - (i ? NEAR : FIRST),
    };
  }
  /** Per track of a station: what leaves next, by where it stands now. Looked up once a second for all its displays. */
  private next(code: string) {
    const { clock, data, control, delayOf } = this.app,
      now = Math.floor(clock.ms / 1000),
      hit = this.seen.get(code);
    if (hit?.at === now) return hit;
    const next = new Map<number, { d: Due; now: number; t: number }[]>();
    for (const [date, add] of [
      [clock.date, 0],
      [shift(clock.date, -1), 86400],
      [shift(clock.date, 1), -86400],
    ] as const) {
      const sec = clock.sec + add,
        found = new Map<number, number>();
      for (const d of this.of(date, code)) {
        // sorted by the timetable: a late train stands before its time, so go back as far as trains are ever late
        if (d.t < sec - LATEST) continue;
        if (d.t > sec + AHEAD) break;
        const track = data.tracks(d.run)?.k[d.i] ?? -1,
          l = next.get(track),
          n = found.get(track) ?? 0;
        if (n >= 5 && d.t > sec + 1800) continue;
        const off = control.cancelled(d.run) || control.offAt(d.run).includes(code) || d.i < control.fromAt(d.run),
          t = d.t + (off ? 0 : delayOf(d.run)) + (off ? GONE : d.i === d.run.train.calls.length - 1 ? STAYS : 4);
        if (t < sec || t > sec + AHEAD || (!off && control.ended(d.run))) continue;
        found.set(track, n + 1);
        if (l) l.push({ d, now: sec, t: t - sec });
        else next.set(track, [{ d, now: sec, t: t - sec }]);
      }
    }
    for (const l of next.values()) l.sort((a, b) => a.t - b.t);
    const out = { at: now, next, b: new Map<number, Board>() };
    if (this.seen.size > 40) this.seen.clear();
    this.seen.set(code, out);
    return out;
  }
  /** The trains a track gets next, as a list of up to `most`. */
  coming(code: string, track: number, most: number): { run: Run; i: number; row: Row }[] {
    return (this.next(code).next.get(track) ?? [])
      .slice(0, most)
      .map(({ d, now }) => ({ run: d.run, i: d.i, row: this.row(d, now) }));
  }
  /** The display of a track; the same answer until the next second. */
  at(code: string, track: number): Board {
    const { clock, data, control } = this.app,
      all = this.next(code),
      hit = all.b.get(track);
    if (hit) return hit;
    const refs = (platformOf(data.yards[code]?.t[track]) ?? '').split('・'),
      b: Board = {
        ref: refs[0] || String(track + 1),
        rows: (all.next.get(track) ?? []).slice(0, 2).map((x) => this.row(x.d, x.now)),
        alerts: control
          .forStation(code)
          .slice(0, 2)
          .map((a) => tickerOf(a.text) || a.title),
        clock: hms(clock.sec).slice(0, 5),
      };
    all.b.set(track, b);
    return b;
  }
}

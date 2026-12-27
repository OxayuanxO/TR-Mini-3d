// The way a selected train goes: from where it is now to its last stop, on the national map and, close in, on the exact tracks.
import { put } from './map.ts';
import type { App } from '../core/app.ts';
import type { Active, Run } from '../core/data.ts';
import { scene } from '../core/theme.ts';
import { cutLine } from './place.ts';
import { shift } from '../core/clock.ts';
import { lastStop } from '../../../shared/model/cancel.ts';
import { hms } from '../../../shared/model/engine.ts';

type P = [number, number];
export interface Course {
  run: Run;
  /** Leg the train is on (or the call it stands at) and how far along it, 0 to 1. */
  at: number;
  frac: number;
  /** The last call it still makes. Beyond it, up to the end of the timetable, the run is cancelled. */
  last: number;
  /** The first call it makes; before it the run is cancelled. Usually 0. */
  first: number;
}
/** What the map writes beside a stop of the selected train. */
export interface StopMark {
  text: string;
  end: boolean;
  off: boolean;
  /** Where it stops next. */ next: boolean;
}

export function courseOf(app: App, run: Run, a: Active | undefined): Course {
  const n = run.train.calls.length - 1,
    cut = app.control.cancelled(run) ? 0 : app.control.cutAt(run),
    last = cut < 0 ? n : cut === 0 ? 0 : lastStop(run.train.calls, cut),
    first = app.control.fromAt(run);
  if (a)
    return {
      run,
      at: a.where.kind === 'run' ? a.where.from : a.where.at,
      frac: a.where.kind === 'run' ? a.where.frac : 0,
      last,
      first,
    };
  // not on the line right now: all of it lies ahead, or all of it is done
  const sec =
    app.clock.sec +
    (run.date === app.clock.date
      ? 0
      : run.date === shift(app.clock.date, -1)
        ? 86400
        : run.date < app.clock.date
          ? Infinity
          : -Infinity);
  return { run, at: cut !== 0 && sec > run.train.end ? last : first, frac: 0, last, first };
}
/** The national line between two points of a run, each given as a call and how far it is past it. */
export function way(app: App, run: Run, a: [number, number], b: [number, number]): P[][] {
  const { calls } = run.train,
    out: P[][] = [];
  for (let i = a[0]; i <= b[0] && i < calls.length - 1; i++) {
    const f = i === a[0] ? a[1] : 0,
      g = i === b[0] ? b[1] : 1;
    if (g <= f) continue;
    const { s, rev } = app.data.net.section.get(`${calls[i].c}>${calls[i + 1].c}`)!;
    out.push(rev ? cutLine(s.p, 1 - g, 1 - f) : cutLine(s.p, f, g));
  }
  return out;
}

export class CourseLine {
  now: Course | null = null;
  /** Stops the map should name, with when the train is expected there. */
  marks: Map<string, StopMark> | null = null;
  /** Stations on its way that it does not stop at, or no longer does. */ passes = new Set<string>();
  private app: App;
  private key = '';
  private marked = '';
  constructor(app: App) {
    this.app = app;
  }
  /** Called with every new picture. The map's line is only sent again once the train has moved by something one can see. */
  update(trains: Active[]) {
    const { app } = this,
      key = app.selected,
      run = key ? this.find(key, trains) : undefined;
    if (!run) {
      if (this.now || this.key) {
        this.now = this.marks = null;
        this.key = this.marked = '';
        this.send([]);
      }
      return;
    }
    const c = (this.now = courseOf(
        app,
        run,
        trains.find((x) => x.run.key === key),
      )),
      { calls } = run.train,
      zoom = app.map.getZoom();
    const late = `${app.control.lateMinutes(run)}/${app.control.lateAt(run, calls.length - 1)}`,
      then = !app.clock.live, // of a past day each stop has its own record, or none
      wait = then ? '' : app.control.openAt(run, calls.length - 1),
      open = !wait ? Infinity : wait === '前方不通' ? app.control.incidents.meet(run)!.i0 : c.at;
    // the stop it has just left is done with; standing at one, the next is the one after
    const more = c.at < c.last,
      left = more && c.frac > 0 ? c.at + 1 : c.at,
      coming = more && trains.some((x) => x.run.key === key) ? c.at + 1 : c.at,
      mk = `${key}|${left}|${coming}|${c.first}|${c.last}|${late}|${open}|${then ? app.control.past.version(run.date) : ''}`;
    if (mk !== this.marked) {
      this.marked = mk;
      this.marks = new Map();
      this.passes = new Set(calls.map((s) => s.c));
      const next = calls.findIndex((s, i) => !s.pass && i >= Math.max(coming, c.first) && i <= c.last);
      calls.forEach((s, i) => {
        if (s.pass || (i < left && i <= c.last && i >= c.first)) return;
        const off = i > c.last || i < c.first || (c.last === 0 && i === 0),
          first = i === c.first;
        this.marks!.set(s.c, {
          text: off
            ? '停駛'
            : then && app.control.openAt(run, i)
              ? '無紀錄'
              : i <= open
                ? hms((first ? s.dep : s.arr) + app.control.lateAt(run, i))
                : '時間未定',
          end: i === c.last && !off,
          off,
          next: i === next && !off,
        });
        this.passes.delete(s.c);
      });
    }
    const step = Math.max(40, 400 / 2 ** Math.max(0, zoom - 8)),
      color = scene.kinds[run.kind],
      k = `${key}|${color}|${c.at}|${c.first}|${c.last}|${zoom > 16 ? '' : Math.round(c.frac * step)}`;
    if (k === this.key) return;
    const part = (kind: string, a: [number, number], b: [number, number]) => {
      const coordinates = way(app, run, a, b);
      return coordinates.length
        ? [
            {
              type: 'Feature' as const,
              properties: { kind, color },
              geometry: { type: 'MultiLineString' as const, coordinates },
            },
          ]
        : [];
    };
    const here: [number, number] = [Math.min(c.at, c.last), c.at < c.last ? c.frac : 0],
      end: [number, number] = [calls.length - 1, 0];
    if (
      this.send([
        ...part('off', [0, 0], [c.first, 0]),
        ...part('done', [c.first, 0], here),
        ...part('ahead', here, [c.last, 0]),
        ...part('off', [c.last, 0], end),
      ])
    )
      this.key = k;
  }
  private find(key: string, trains: Active[]): Run | undefined {
    const a = trains.find((x) => x.run.key === key);
    if (a) return a.run;
    if (this.now?.run.key === key) return this.now.run;
    const [day, no] = key.split('/');
    return day.includes('#') || !this.app.data.has(day) ? undefined : this.app.data.find(day, no);
  }
  private send(features: object[]): boolean {
    return put(this.app.map, 'course', features);
  }
  /** Every point of the way still to go; the whole of it once the train has arrived. */
  points(): P[] {
    const c = this.now;
    return c
      ? way(this.app, c.run, c.at < c.last ? [c.at, c.frac] : [0, 0], [c.run.train.calls.length - 1, 0]).flat()
      : [];
  }
}

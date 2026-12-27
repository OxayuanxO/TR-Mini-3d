// What TRA's board reported in the course of a day: every train, where it was and how late, each time that changed. The service keeps it hour by
// hour as short text; the page puts it together again, to show a past moment as it was and to see how long trains have been standing.
import type { Board } from './tdx.ts';

/** One report: seconds of the day, station, 0 coming in, 1 standing, 2 gone, minutes late. */
export interface Report {
  t: number;
  station: string;
  status: number;
  delay: number;
}
/** An hour of a day: train → its reports, nine letters each. Under "" the times of the boards read in it, three letters each. */
export type Hour = Record<string, string>;
/** A day as the service hands it out. `off`: trains the station boards cancelled, with the stations. */
export interface Ran {
  v: number;
  /** YYYYMMDD. */ day: string;
  /** Minute by minute from midnight to midnight, not only while somebody looked. */ full?: boolean;
  hours: Record<string, Hour>;
  off: Record<string, string[]>;
}
/** A report may be older than the hour it is kept in, and then of the day before. */
const EARLY = 3600,
  SIZE = 9,
  put = (n: number, w: number) => Math.max(0, Math.round(n)).toString(36).padStart(w, '0').slice(-w),
  time = (t: number) => put((t + EARLY) / 2, 3),
  get = (s: string, a: number, b: number) => parseInt(s.slice(a, b), 36);
/** `t`: seconds of the day; false if nothing about the train is new. Of the same word said again and again the first time is kept and the last: when it came, and when it went. */
export function note(h: Hour, no: string, x: Report): boolean {
  if (!/^\d{4}$/.test(x.station)) return false;
  const what = put(+x.station, 3) + put(x.status, 1) + put(Math.min(1295, x.delay), 2),
    when = time(x.t),
    was = h[no] ?? '',
    same = (back: number) => was.slice(was.length - SIZE * back + 3, was.length - SIZE * (back - 1)) === what;
  if (was && same(1)) {
    if (was.slice(-SIZE, 3 - SIZE) >= when) return false;
    h[no] = (was.length >= SIZE * 2 && same(2) ? was.slice(0, -SIZE) : was) + when + what;
  } else h[no] = was + when + what;
  return true;
}
/** Takes down a board; `midnight` in ms, the start of the day the hour belongs to. */
export function noteBoard(h: Hour, b: Board, midnight: number) {
  const at = time((b.at - midnight) / 1000);
  if (h['']?.endsWith(at)) return;
  h[''] = (h[''] ?? '') + at;
  // The board goes on showing trains that arrived hours ago.
  for (const [no, x] of Object.entries(b.trains))
    if (b.at - (x.seen ?? b.at) < EARLY * 1000) note(h, no, { ...x, t: ((x.seen ?? b.at) - midnight) / 1000 });
}
export function* reports(s: string): Generator<Report> {
  for (let i = 0; i + SIZE <= s.length; i += SIZE)
    yield {
      t: get(s, i, i + 3) * 2 - EARLY,
      station: String(get(s, i + 3, i + 6)).padStart(4, '0'),
      status: get(s, i + 6, i + 7),
      delay: get(s, i + 7, i + 9),
    };
}
export function boards(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 3 <= s.length; i += 3) out.push(get(s, i, i + 3) * 2 - EARLY);
  return out;
}

/** Of each stay at a station the first word and the last: in between the delay grows by itself. */
export const thin = (l: Report[]): Report[] =>
  l.filter((x, i) => {
    const a = l[i - 1],
      b = l[i + 1],
      same = (o?: Report) => o?.station === x.station && o.status === x.status;
    if (!same(a) || !same(b)) return true;
    // a delay that jumps on the way is worth a word
    const even = a.delay + ((b.delay - a.delay) * (x.t - a.t)) / Math.max(1, b.t - a.t);
    return Math.abs(x.delay - even) >= 2;
  });
/** The reports of some hours or days, put together; times in seconds of whatever clock they are given in. */
export class Log {
  readonly by = new Map<string, Report[]>();
  /** When a board was read, in order. */ readonly at: number[] = [];
  /** `add`: seconds from the clock used here to midnight of the day the hours are of. */
  hours(list: Record<string, Hour>, add = 0) {
    for (const k of Object.keys(list).sort())
      for (const [no, s] of Object.entries(list[k]))
        if (no) for (const x of reports(s)) this.add(no, { ...x, t: x.t + add });
        else for (const t of boards(s)) this.board(t + add);
  }
  board(t: number) {
    const last = this.at.at(-1);
    if (last === undefined || t > last) this.at.push(t);
    else if (!this.at.includes(t))
      this.at.splice(
        this.at.findIndex((x) => x > t),
        0,
        t,
      );
  }
  add(no: string, x: Report) {
    const l = this.by.get(no) ?? this.by.set(no, []).get(no)!,
      last = l.at(-1);
    if (last && x.t < last.t) return;
    if (last && x.t === last.t) l.pop();
    l.push(x);
  }
  /** Puts a record of earlier hours before what is here. */
  before(old: Log) {
    for (const [no, l] of this.by) for (const x of l) old.add(no, x);
    for (const t of this.at) old.board(t);
    this.by.clear();
    for (const [no, l] of old.by) this.by.set(no, l);
    this.at.splice(0, Infinity, ...old.at);
  }
  /** Forgets what is older than `t`. */
  since(t: number) {
    for (const [no, l] of this.by) {
      const i = l.findLastIndex((x) => x.t < t);
      if (i > 0) l.splice(0, i);
      if (l.at(-1)!.t < t - 7200) this.by.delete(no);
    }
    this.at.splice(
      0,
      Math.max(
        0,
        this.at.findIndex((x) => x >= t),
      ),
    );
  }
}

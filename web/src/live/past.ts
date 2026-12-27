// Another time than now, as it really was: where every train was by TRA's own record, minute by minute. Past days come with the site, today's
// and those of the last week from the service, which takes down what its boards say while somebody looks. Where there is no record the timetable
// is shown, and the page says so. A time of today that is still to come is shown as late as the trains are now.
import type { App } from '../core/app.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import { getJson } from '../core/http.ts';
import { nowMs } from '../core/now.ts';
import { HUB } from '../../../shared/config.ts';
import { REPORTING } from '../../../shared/model/board.ts';
import { hms, spot } from '../../../shared/model/engine.ts';
import { lastCall, wasAt, wasLate, wayOf, type Way } from '../../../shared/model/past.ts';
import { Log, type Ran, type Report } from '../../../shared/ran.ts';
import type { LiveControl } from './control.ts';
import { askDay, type LiveState } from './live.ts';

const DAY = 86400,
  /** Until this second of a day last night's trains may still be out, and from this one a train may run on into the next. */ NIGHT =
    4 * 3600,
  LATE = 20 * 3600,
  /** Seconds without a board from which there is no record of that time. */ GAP = 1200,
  /** Reports that end with so many reporting stations still ahead, while those of others go on: it ran no further, or nobody was told. */ LEFT = 3,
  ON = 1800,
  /** So long after its last report it is still shown. */ STAYS = 600,
  /** Reporting stations on the way of a train that is not in the record of a whole day. */ NEVER = 5;
interface Day {
  log: Log;
  full: boolean;
  /** When it was asked for last, ms; whether that is still going on, and how often it has failed. */
  asked: number;
  busy: boolean;
  fails: number;
  /** From which hour on it is here; 24: not at all. */ from: number;
  off: Record<string, string[]>;
  /** Counts what is added, so that what was worked out from it is worked out again. */ n: number;
}
interface Told {
  key: string;
  way: Way | null;
  list: Report[];
  /** It did not run at all; or the second after which nothing is known of it. */ gone: boolean;
  until: number;
}
/** real: by the record. ahead: a time still to come, by the delays of now. asking: the record is on its way. none: there is none. plan: a day to come. */
export type Moment = 'real' | 'ahead' | 'asking' | 'none' | 'plan';

export class Past {
  private c: LiveControl;
  private app: App;
  private days = new Map<string, Day>();
  private told = new Map<string, Told>();
  /** The days that come with the site. */ private shipped: Set<string> | null = null;
  constructor(c: LiveControl) {
    this.c = c;
    this.app = c.app;
  }
  private day(date: string): Day {
    let d = this.days.get(date);
    if (!d)
      this.days.set(
        date,
        (d = { log: new Log(), full: false, asked: 0, busy: false, fails: 0, from: 24, off: {}, n: 0 }),
      );
    return d;
  }
  /** A new board: it is part of today's record. */
  heard(s: LiveState) {
    const put = (ms: number) => {
      const date = dateOf(ms);
      return { d: this.day(date), t: (ms - msOf(date, 0)) / 1000 };
    };
    const b = put(s.at);
    b.d.log.board(b.t);
    b.d.n++;
    for (const [no, x] of Object.entries(s.trains)) {
      const { d, t } = put(x.seen ?? s.at);
      if (s.at - (x.seen ?? s.at) < 3600e3) d.log.add(no, { t, station: x.station, status: x.status, delay: x.delay });
    }
  }
  private take(date: string, ran: Ran, from: number) {
    const d = this.day(date),
      old = new Log();
    old.hours(ran.hours);
    d.log.before(old);
    d.full ||= !!ran.full;
    d.off = ran.off;
    d.from = Math.min(d.from, from);
    d.n++;
  }
  /** Brings the record of a day here, unless it is here or has just been tried. Today's grows: it is asked for again when a time after the last answer is shown. */
  private async bring(date: string): Promise<void> {
    const d = this.day(date),
      now = nowMs(),
      today = dateOf(now),
      wait = d.from > 0 ? (d.fails ? 60_000 : 0) : date === today && this.app.clock.ms > d.asked ? 120_000 : Infinity;
    if (d.busy || d.full || (d.asked && now - d.asked < wait)) return;
    d.busy = true;
    d.asked = now;
    this.c.onchange();
    try {
      if (!this.shipped) this.shipped = new Set((await getJson<{ days: string[] }>('ran/index.json')).days);
    } catch {
      this.shipped ??= new Set();
    }
    try {
      if (this.shipped.has(date)) this.take(date, await getJson<Ran>(`ran/${date}.json`), 0);
      else if (date <= today && date > shift(today, -HUB.record)) this.take(date, await askDay(date), 0);
      else d.from = 0;
      d.fails = 0;
    } catch {
      d.fails++; // tried again in a while; until then the timetable
    }
    d.busy = false;
    this.app.data.forget();
    this.c.onchange();
  }
  /** The last two hours, once, when the page has its first board: how long trains have been standing, and how fast they are let through. */
  async open(): Promise<Ran | null> {
    const now = nowMs(),
      date = dateOf(now),
      d = this.day(date);
    if (d.asked) return null;
    d.asked = now;
    const from = Math.max(0, new Date(now + 288e5).getUTCHours() - 2);
    try {
      const ran = await askDay(date, from);
      this.take(date, ran, from);
      return ran;
    } catch {
      return null;
    }
  }
  /** Once a second while another time than now is shown: is everything here that this takes? */
  need() {
    const { date, sec } = this.app.clock,
      today = dateOf(nowMs());
    if (date > today || (date === today && this.ahead())) return;
    void this.bring(date);
    if (sec < NIGHT) void this.bring(shift(date, -1));
    if (sec > LATE && date < today) void this.bring(shift(date, 1));
  }
  /** Later than the newest board, and today: nobody can know, but how late the trains are now says something. */
  ahead(): boolean {
    const { clock, liveState: s } = this.app;
    return !!s && !clock.live && clock.ms > s.at && msOf(dateOf(s.at), 0) + (DAY + NIGHT) * 1000 > clock.ms;
  }
  moment(): Moment {
    const { date, sec, ms } = this.app.clock;
    if (this.ahead()) return 'ahead';
    if (ms > nowMs()) return 'plan';
    if (this.covers(date, sec)) return 'real';
    const d = this.days.get(date);
    return !d?.asked || d.busy ? 'asking' : 'none';
  }
  private near = { key: '', yes: false };
  /** Whether a board was read around that time. The seconds may run on into the next day. */
  private covers(date: string, sec: number): boolean {
    if (sec >= DAY) return this.covers(shift(date, 1), sec - DAY);
    const d = this.days.get(date);
    if (!d || d.full) return !!d;
    const key = `${date}|${d.n}|${Math.floor(sec / 30)}`;
    if (this.near.key !== key) this.near = { key, yes: d.log.at.some((t) => Math.abs(t - sec) < GAP) };
    return this.near.yes;
  }
  /** Changes whenever more is known of a day. */
  version(date: string): string {
    return `${this.days.get(date)?.n ?? 0}.${this.days.get(shift(date, 1))?.n ?? 0}`;
  }
  /** Whether the record is of the whole day. */
  whole(date: string): boolean {
    return !!this.days.get(date)?.full;
  }
  /** Whether anything at all is known of that day. */
  has(date: string): boolean {
    const d = this.days.get(date);
    return !!d && d.log.by.size > 0;
  }
  private of(r: Run): Told {
    const key = this.version(r.date),
      had = this.told.get(r.key);
    if (had?.key === key) return had;
    const { no, start, calls } = r.train,
      d = this.days.get(r.date),
      next = this.days.get(shift(r.date, 1)),
      // the same number runs again the next day: what comes before that is still this one's
      list = [
        ...(d?.log.by.get(no) ?? []).filter((x) => x.t >= start - 1800),
        ...(next?.log.by.get(no) ?? [])
          .filter((x) => x.t < Math.min(NIGHT, start - 1800))
          .map((x) => ({ ...x, t: x.t + DAY })),
      ],
      way = list.length ? wayOf(r.train, list) : null,
      reporting = (from: number, to = calls.length - 1) =>
        calls.filter((c, i) => i > from && i < to && REPORTING.has(c.c)).length;
    let gone = false,
      until = Infinity;
    if (d && way) {
      const { seen } = way.last,
        goes = d.full ? seen < DAY - ON : d.log.at.some((t) => t > seen + ON);
      if (goes && reporting(lastCall(r.train, way)) >= LEFT) until = seen;
    } else if (d) gone = d.full ? calls.at(-1)!.arr < DAY - ON && reporting(-1) >= NEVER : !!d.off[no] && !list.length;
    const x = { key, way, list, gone, until };
    if (this.told.size > 4000) this.told.clear();
    this.told.set(r.key, x);
    return x;
  }
  way(r: Run): Way | null {
    return this.days.size && !r.key.includes('#') ? this.of(r).way : null;
  }
  /** The second of its timetable it is at when its day is `sec` old. */
  private at(r: Run, sec: number): number {
    if (this.ahead() && this.c.today(r)) return this.c.goal(r, sec);
    const w = this.covers(r.date, sec) ? this.way(r) : null;
    return w ? wasAt(w, this.c.gain(r), sec) : sec;
  }
  delayOf(r: Run): number {
    const sec = this.c.secOf(r);
    return sec - this.at(r, sec);
  }
  /** m/s, from where it was a moment before and is a moment later. */
  speedOf(r: Run): number {
    const sec = this.c.secOf(r);
    return Math.max(0, (spot(r.train, this.at(r, sec + 4)).m - spot(r.train, this.at(r, sec - 4)).m) / 8);
  }
  /** Seconds late when it came to call `i`, or left it; null if there is no record of it. */
  lateAt(r: Run, i: number, leaving: boolean): number | null {
    const w = this.way(r),
      c = r.train.calls[i],
      t = leaving ? c.dep : c.arr,
      late = w && wasLate(w, this.c.gain(r), t, leaving);
    return late !== null && this.covers(r.date, t + late) ? late : null;
  }
  /** The same where the record does not reach any more, from its last word; 0 at a time of which nothing is known. */
  guess(r: Run, i: number, leaving: boolean): number {
    const w = this.covers(r.date, this.c.secOf(r)) ? this.way(r) : null,
      c = r.train.calls[i];
    return w ? wasLate(w, this.c.gain(r), leaving ? c.dep : c.arr, leaving) : 0;
  }
  /** Minutes late by the last report before the time shown; null before the first. */
  minutes(r: Run): number | null {
    const sec = this.c.secOf(r);
    if (!this.covers(r.date, sec) || !this.way(r)) return null;
    return this.of(r).list.findLast((x) => x.t <= sec)?.delay ?? null;
  }
  station(r: Run): string | null {
    const sec = this.c.secOf(r);
    if (!this.covers(r.date, sec) || !this.way(r)) return null;
    return this.of(r).list.findLast((x) => x.t <= sec)?.station ?? null;
  }
  /** It did not run that day, as far as the record goes. */
  gone(r: Run): boolean {
    return this.days.size > 0 && !this.ahead() && this.of(r).gone;
  }
  /** Its reports end on the way and the time shown is well past that: off the map. */
  lost(r: Run): boolean {
    return this.days.size > 0 && !this.ahead() && this.c.secOf(r) > this.of(r).until + STAYS;
  }
  /** The call it was last heard at, once it is lost; -1 otherwise. */
  lostAt(r: Run): number {
    return this.lost(r) ? lastCall(r.train, this.of(r).way!) : -1;
  }
  /** Whether the record breaks off before call `i`. */
  breaks(r: Run, i: number): boolean {
    if (!this.days.size || this.ahead()) return false;
    const { until, way } = this.of(r);
    return until < Infinity && r.train.calls[i].arr > way!.last.t + 60;
  }
  /** What the record has to say of a train beyond its times, or ''. */
  note(r: Run): string {
    if (this.app.clock.live || !this.days.size || this.ahead()) return '';
    const { gone, until } = this.of(r);
    if (gone)
      return this.days.get(r.date)!.off[r.train.no]
        ? '臺鐵車站看板當天顯示這班車停駛。'
        : '臺鐵當天的紀錄裡沒有這班車，應該沒有行駛。';
    return until < Infinity && this.c.secOf(r) > until
      ? `臺鐵的紀錄到 ${hms(until).slice(0, 5)} 為止，之後沒有這班車的回報。`
      : '';
  }
}

// Trains TRA's station boards cancel: all of a run, its end or its beginning, and where such a train stops being drawn.
import { nowMs } from '../core/now.ts';
import type { App } from '../core/app.ts';
import { dateOf, msOf } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import { LIVE } from '../../../shared/config.ts';
import { dayNow } from '../../../shared/tdx.ts';
import type { Alert } from '../../../shared/notice.ts';
import { cutFrom, doubtful, lastStop, startFrom } from '../../../shared/model/cancel.ts';
import { partsOf, type Parts } from '../../../shared/model/partial.ts';
import type { Page } from '../../../shared/live.ts';
import type { Notices } from './live.ts';
import type { LiveControl } from './control.ts';

/** Notices name trains by number, which repeat daily: a notice speaks for the service dates it covers, today if it gives none. */
export const covers = (a: Alert, date: string) => {
  const from = a.start === null ? dayNow(nowMs()) : dayNow(a.start),
    to = a.end === null ? (a.start === null ? dayNow(nowMs()) : from) : dayNow(a.end);
  const d = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
  return d >= from && d <= to;
};
/** Minutes a train cancelled on the way stays drawn where TRA last saw it: an accident looks the same until a notice comes. */
const LEAVE = 30;

export class Marks {
  private c: LiveControl;
  private app: App;
  constructor(c: LiveControl) {
    this.c = c;
    this.app = c.app;
  }
  /** When this page first saw marks for a train, by date and number. */
  private first = new Map<string, number>();
  /** The boards take a cancelled train's marks down one by one once it was due there. While the page is open they are kept, so the train does not come back as a lost one. */
  keepMarks(n: Notices) {
    const { app } = this;
    if (!n.cancels) return;
    let old = this.c.notices?.cancels;
    const today = dateOf(nowMs());
    if (!old)
      try {
        const had = JSON.parse(localStorage.getItem('tra-marks') ?? 'null') as {
          at: number;
          cancels: Record<string, string[]>;
          first: [string, number][];
        } | null;
        if (had && nowMs() - had.at < 600_000) {
          old = had.cancels;
          this.first = new Map(had.first);
        }
      } catch {
        /* nothing usable */
      } // the page was loaded again a moment ago
    for (const [no, at] of Object.entries(old ?? {})) {
      const r = app.data.pick(today, app.clock.sec, no, () => 0),
        gone = at.filter(
          (c) => !n.cancels![no]?.includes(c) && r?.train.calls.some((k) => k.c === c && msOf(r.date, k.arr) < nowMs()),
        );
      if (gone.length) n.cancels[no] = [...gone, ...(n.cancels[no] ?? [])];
    }
    for (const no of Object.keys(n.cancels)) {
      const key = `${app.data.pick(today, app.clock.sec, no, () => 0)?.date ?? today}/${no}`;
      if (!this.first.has(key)) this.first.set(key, nowMs());
    }
    try {
      if (Object.keys(n.cancels).length)
        localStorage.setItem(
          'tra-marks',
          JSON.stringify({ at: nowMs(), cancels: n.cancels, first: [...this.first].slice(-60) }),
        );
      else localStorage.removeItem('tra-marks');
    } catch {
      /* private mode */
    }
  }
  /** TRA's page of a train, asked for because somebody looks at it, by date and number. */
  private asked = new Map<string, Page>();
  /** TRA's page of this train, if the service or this page has read it. */
  page(r: Run): Page | null {
    if (!this.c.today(r)) return null;
    const a = this.c.noticesOn() ? this.c.notices!.pages[r.train.no] : undefined,
      b = this.asked.get(`${r.date}/${r.train.no}`),
      x = a && a.date === r.date && a.at >= (b?.at ?? 0) ? a : b;
    return x && nowMs() - x.at * 1000 < LIVE.noticesHeld ? x : null;
  }
  read(r: Run, x: Page) {
    this.asked.set(`${r.date}/${r.train.no}`, x);
  }
  /** The evening before, a notice may take trains off by name, day and both ends of the stretch, written here the way that page would. */
  private announced(r: Run): { at: number; off: string[]; note: string } | null {
    if (!this.c.noticesOn()) return null;
    const names = r.train.calls.map((c) => this.app.name(c.c));
    for (const a of this.c.notices!.list)
      for (const x of a.off ?? []) {
        const from = x.no === r.train.no && x.date === r.date && names.find((n) => x.from.endsWith(n));
        if (from) return { at: a.published ?? 0, off: [], note: `${from}-${x.to}間停駛` };
      }
    return null;
  }
  private cut = new Map<string, { note: string; at: number; parts: Parts | null }>();
  /** What that page, or a notice of the day before, takes off the run. Only these say from where to where, so they come before the boards' marks. */
  parts(r: Run): Parts | null {
    const page = this.page(r),
      x = page ?? this.announced(r);
    if (!x) return null;
    let had = this.cut.get(r.key);
    if (had?.at !== x.at || had.note !== x.note) {
      had = {
        at: x.at,
        note: x.note,
        parts: partsOf(
          r.train.calls.map((c) => ({ n: this.app.name(c.c), pass: c.pass })),
          x,
        ),
      };
      this.cut.set(r.key, had);
    }
    // on the live board after all: what was announced has been changed
    return !page && had.parts?.cut === 0 && this.c.reported(r) ? null : had.parts;
  }
  /** Who says that this train, or part of it, does not run. */
  source(r: Run): string {
    return this.page(r) && this.parts(r) ? '臺鐵單一車次頁' : this.parts(r) ? '臺鐵公告' : '臺鐵車站看板';
  }
  /** In the middle of its run, between where it stops short and where another set takes over: nothing runs there. */
  gapNow(r: Run): boolean {
    const p = this.parts(r);
    if (!p?.gaps.length) return false;
    const t = this.c.secOf(r) - (this.c.reported(r) ? this.c.target(r) : 0),
      { calls } = r.train;
    return p.gaps.some(([i, j]) => t > calls[i].dep + 60 && t < calls[j].arr);
  }
  /** What runs in its place now, in TRA's words, and from where to where. */
  insteadNow(r: Run): { by: string; a: string; b: string } | null {
    const p = this.parts(r);
    if (!p?.instead.length) return null;
    const t = this.c.secOf(r) - (this.c.reported(r) ? this.c.target(r) : 0),
      { calls } = r.train,
      x = p.instead.find(({ from, to }) => t >= calls[from].arr - 600 && t <= calls[to].dep + 3600);
    return x ? { by: x.by, a: this.app.name(calls[x.from].c), b: this.app.name(calls[x.to].c) } : null;
  }
  /** Stations where TRA's own boards, or its page of this train, show it as cancelled. */
  offAt(r: Run): string[] {
    const p = this.parts(r);
    if (p) return p.off.map((i) => r.train.calls[i].c);
    return this.c.noticesOn() && this.c.today(r) ? (this.c.notices!.cancels?.[r.train.no] ?? []) : [];
  }
  /** The board's last word on this run, for reading its marks. */
  private word(r: Run) {
    const s = this.c.active() ? this.app.liveState! : null,
      x = s && this.c.owns(r) ? s.trains[r.train.no] : null;
    return x ? { station: x.station, status: x.status, quiet: x.seen ? (s!.at - x.seen) / 60_000 : 0 } : null;
  }
  /** Not running at all on the boards' word: cancelled where it starts, or not on the live board and cancelled at its next stop. */
  private boardOff(r: Run) {
    return this.cutAt(r) === 0;
  }
  /** Index of the first call TRA's boards take off the end of this run: 0 all of it, -1 none. */
  cutAt(r: Run): number {
    const p = this.parts(r);
    if (p) return p.cut;
    const marks = this.offAt(r);
    if (!marks.length || this.fromAt(r) > 0) return -1;
    return cutFrom(r.train.calls, marks, this.word(r), this.c.active() ? this.c.secOf(r) : null);
  }
  /** Index of the first call this run makes: more than 0 when TRA's boards take off only its beginning. */
  fromAt(r: Run): number {
    const p = this.parts(r);
    if (p) return p.cut === 0 ? 0 : p.from;
    const marks = this.offAt(r);
    return marks.length ? startFrom(r.train.calls, marks, this.word(r), this.c.active() ? this.c.secOf(r) : null) : 0;
  }
  /** It begins later along its way than usual and is not there yet: nothing to draw. */
  early(r: Run): boolean {
    const k = this.fromAt(r);
    return k > 0 && this.c.secOf(r) - (this.c.reported(r) ? this.c.target(r) : 0) < r.train.calls[k].arr;
  }
  /** Stops before the first mark that may be off as well: their marks may be gone already, as their time has passed. */
  doubts(r: Run): number[] {
    const k = this.cutAt(r);
    if (k <= 0 || this.parts(r)) return [];
    const first = this.first.get(`${r.date}/${r.train.no}`);
    return doubtful(
      r.train.calls,
      k,
      this.word(r),
      this.c.secOf(r),
      first === undefined ? null : this.c.secOf(r) - (nowMs() - first) / 1000,
    );
  }
  /** Whether the board has already reported this train away from call `i`. */
  leftBehind(r: Run, i: number): boolean {
    const x = this.word(r),
      pos = x ? r.train.calls.findIndex((c) => c.c === x.station) : -1;
    return pos > i || (pos === i && x!.status === 2);
  }
  /** Changes when a train is cancelled, cut short or let run again, or a line closes or opens: lists of suggested trains are then out of date. */
  stopsKey(): string {
    if (!this.c.noticesOn()) return '';
    const today = dateOf(nowMs());
    return [
      ...this.c.notices!.list.map(
        (a) =>
          `${a.id}${a.impact}${a.status}${a.cancelled.join()}${(a.off ?? []).map((x) => x.no).join()}${a.sections.map((s) => s.a + s.b).join()}`,
      ),
      ...Object.keys(this.c.notices!.cancels ?? {}).map((no) => {
        const r = this.app.data.find(today, no);
        return `${no}:${r ? `${this.fromAt(r)}-${this.cutAt(r)}` : ''}`;
      }),
      ...Object.values(this.c.notices!.pages).map((x) => x.note + x.off.length),
    ].join('|');
  }
  /** Cancelled on the way and not part of a notice's closed stretch, which has its own place to wait: the call it ends before, or -1. */
  cutShort(r: Run) {
    const k = this.cutAt(r);
    return k > 0 && !(this.c.reported(r) && this.c.incidents.meet(r)) ? k : -1;
  }
  /** Second of its run a train cancelled from call k gets to: its last stop, or a minute out of the station it was last seen leaving. It does not go on to a stop that may be off as well: 1237 ended at 竹南 while the only mark left was the one at 苗栗. */
  cutLimit(r: Run, k: number) {
    const { calls } = r.train,
      x = this.c.reported(r) ? this.app.liveState!.trains[r.train.no] : null,
      p = lastStop(calls, (x && this.doubts(r)[0]) || k),
      pos = x ? calls.findIndex((c) => c.c === x.station) : -1;
    return x?.status === 2 && pos >= p && calls[pos + 1]
      ? Math.min(calls[pos].dep + 60, calls[pos + 1].arr - 30)
      : calls[p].dep;
  }
  /** Why a train that is cancelled further on waits where it is; '' if that is not what holds it. */
  endText(r: Run): string {
    const k = this.cutShort(r);
    return k < 0 || !this.c.held(r)
      ? ''
      : this.doubts(r).length
        ? '後面的站可能停駛，先停在臺鐵最後回報的地方，等看板更新'
        : `只開到${this.app.name(r.train.calls[lastStop(r.train.calls, k)].c)}，後面停駛`;
  }
  /** Cancelled on the way and done: off the map. A train TRA saw less than half an hour ago stays where it was seen. */
  ended(r: Run): boolean {
    const k = this.cutShort(r);
    if (k < 0) return false;
    const x = this.c.reported(r) ? this.app.liveState!.trains[r.train.no] : null;
    if (this.c.secOf(r) - (x ? this.c.target(r) : 0) <= this.cutLimit(r, k)) return false;
    return !x || !x.seen || this.app.liveState!.at - x.seen >= LEAVE * 60_000;
  }
  /** A train that a current notice says does not run today. */
  cancelled(r: Run) {
    const p = this.parts(r);
    if (p) return p.cut === 0;
    return (
      this.c.noticesOn() &&
      this.c.today(r) &&
      (this.c.notices!.list.some(
        (a) => a.cancelled.includes(r.train.no) && (covers(a, r.date) || covers(a, dateOf(nowMs()))),
      ) ||
        this.boardOff(r))
    );
  }
  partly(r: Run) {
    if (this.parts(r)) return !this.cancelled(r);
    return (
      this.c.noticesOn() &&
      this.c.today(r) &&
      this.c.notices!.list.some((a) => a.partial.includes(r.train.no) && covers(a, dateOf(nowMs())))
    );
  }
}

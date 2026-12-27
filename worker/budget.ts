// How often TDX may be asked so that the month's points last the month. First the board gets slower, then the cancelled trains and
// TDX's notices, then there is a fixed amount for each day. TRA's own pages cost nothing and are not touched by this.
import { HUB } from '../shared/config.ts';

/** Points one call costs: TDX counts 1,500 calls or 150 MB as one. */
export const COST = { board: 1 / 1500 + 53e3 / 150e6, small: 1 / 1500 + 2e3 / 150e6 };
const SLOT = 2; // minutes in which somebody looked at the site count together

export interface Watched {
  day: string;
  /** Slots of today in which somebody looked. */ slots: number;
  last: number;
  /** The same of the days before, newest first. */ past: number[];
}
/** Notes that somebody is looking. */
export function seen(w: Watched | undefined, day: string, now: number): Watched {
  const slot = Math.floor(now / (SLOT * 60_000)),
    cur = w ?? { day, slots: 0, last: 0, past: [] };
  if (cur.day !== day) {
    const gap = Math.round((Date.parse(day) - Date.parse(cur.day)) / 864e5);
    return {
      day,
      slots: 1,
      last: slot,
      past: [...Array<number>(Math.min(6, Math.max(0, gap - 1))).fill(0), cur.slots, ...cur.past].slice(0, 7),
    };
  }
  return cur.last === slot ? cur : { ...cur, slots: cur.slots + 1, last: slot };
}
/** Minutes somebody is likely to look at the site in what is left of today. Without any experience: six hours. */
export function ahead(w: Watched): number {
  const today = w.slots * SLOT,
    usual = w.past.length ? (w.past.reduce((a, b) => a + b, 0) / w.past.length) * SLOT : 360;
  return Math.max(60, usual * 1.2 - today, w.past.length ? 0 : 360 - today, Math.min(360, today * 0.3));
}

export interface Purse {
  /** Points of the month, and spent so far. */ of: number;
  used: number;
  /** Spent today on an ordinary footing. */ today: number;
  /** Days left of the month, today included. */ days: number;
}
export interface Pace {
  /** Milliseconds between two calls; null: not today any more. */
  board: number | null;
  cancels: number | null;
  alerts: number | null;
  /** TDX's copy of the news, while TRA's page cannot be read. */ copy: number | null;
  /** Slower than it would be with points to spare. */ slow: boolean;
}
const daysOf = (day: string) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate();
export const daysLeft = (day: string) => daysOf(day) - +day.slice(8, 10) + 1;

/** `alone`: TRA's own pages cannot be read, so TDX is asked for the notices more often, and for the news. */
export function pace(mode: 'calm' | 'trouble', p: Purse, minutes: number, alone = false): Pace {
  const most = p.of * HUB.brake.most,
    left = most - p.used,
    want = { board: HUB.board[mode], cancels: HUB.cancels[mode], alerts: alone ? HUB.alerts.alone : HUB.alerts[mode] };
  if (left < COST.board) return { board: null, cancels: null, alerts: null, copy: null, slow: true };
  const perMin = (ms: number, cost: number) => cost / (ms / 60_000),
    rest =
      perMin(want.cancels, COST.small) + perMin(want.alerts, COST.small) + (alone ? perMin(HUB.copy, COST.small) : 0);
  if (mode === 'trouble') {
    // trouble may take half of what is left; the high-speed line is asked for as well
    const rate = perMin(want.board, COST.board) + rest + perMin(HUB.highSpeed, COST.small),
      f = Math.min(
        HUB.board.slowestTrouble / HUB.board.trouble,
        Math.max(1, (rate * Math.max(60, Math.min(minutes, HUB.brake.hours * 60))) / (left * HUB.brake.trouble)),
      );
    return {
      board: want.board * f,
      cancels: want.cancels * f,
      alerts: want.alerts * f,
      copy: HUB.copy * f,
      slow: f > 1.05,
    };
  }
  const keep = Math.min(HUB.brake.keep * left, HUB.brake.aDay * most * p.days),
    room = (left + p.today - keep) / p.days - p.today;
  if (room <= 0)
    return { board: null, cancels: null, alerts: alone ? HUB.alerts.slowest : null, copy: null, slow: true };
  // the board takes what the others leave; once it is as slow as it may get, the others give way
  const rate = room / minutes,
    spare = (taken: number) => Math.max(1e-9, rate - taken),
    board = Math.min(HUB.board.slowest, Math.max(want.board, (COST.board / spare(rest)) * 60_000)),
    f = Math.max(1, rest / spare(perMin(board, COST.board)));
  return {
    board,
    cancels: Math.min(HUB.cancels.slowest, want.cancels * f),
    alerts: Math.min(alone ? HUB.board.slowest : HUB.alerts.slowest, want.alerts * f),
    copy: Math.min(HUB.board.slowest * 2, HUB.copy * f),
    slow: board > want.board * 1.05,
  };
}

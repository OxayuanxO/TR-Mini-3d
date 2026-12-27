// What /api answers. The service (worker/) writes it, the page reads it; a page that finds another version goes on by the timetable.
import type { Board } from './tdx.ts';
import type { LineItem, NewsItem } from './notice.ts';
import type { Slip } from './slips.ts';

export const VERSION = 1;
/** Train, station, status (0 approaching, 1 at the station, 2 departed), minutes late, time of the report "20:30:12". */
export type Row = [no: string, station: string, status: number, delay: number, seen: string];
/** One source as last read: `at` when that was (seconds, 0 never), `ok` whether the newest attempt succeeded. */
export interface Read<T> {
  at: number;
  ok: boolean;
  list: T[];
}
/** Warnings of all authorities: hints only, they never stop a train. */
export interface Hint {
  from: 'warning';
  kind: string;
  text: string;
  at: number;
  until?: number;
}
/** What TRA's page of one train says beyond its timetable. Stations by name. */
export interface Page {
  at: number;
  /** YYYYMMDD of the day it runs. */ date: string;
  note: string;
  off: string[];
  /** Station and minutes late, where the page gives them. */ late: [string, number][];
}
export type Mode = 'calm' | 'trouble' | 'night';
/** live: as new as it should be. held: TDX did not answer, the last board. budget: asked for less often to save points. off: no board to be had. */
export type State = 'live' | 'held' | 'budget' | 'off';
export interface Answer {
  v: typeof VERSION;
  /** The service's own clock. All times in seconds. */ now: number;
  /** Seconds until it is worth asking again. */ next: number;
  state: State;
  mode: Mode;
  /** The board's own time, 0 without one; when it was fetched; seconds between two boards at present. */
  at: number;
  got: number;
  every: number;
  /** null: the page has this board already. */ trains: Row[] | null;
  /** With a board: which trains fell further behind in the twenty minutes before it, and where. */ slips?: Slip[];
  /** Trains the station boards cancel: train → stations. null: never read. */ cancels: Record<string, string[]> | null;
  lines: Read<LineItem>;
  news: Read<NewsItem>;
  /** TDX's notices as they come (see parseAlerts); `gone` where one is no longer listed. */ alerts: Read<
    Record<string, unknown>
  >;
  hints: Hint[];
  /** The high-speed line, asked for only while there is trouble. */ highSpeed: {
    at: number;
    ok: boolean;
    text: string;
  } | null;
  pages: Record<string, Page>;
}

const DAY = 86400,
  taipei = (s: number) => s + 28800;
/** "20:30:12" of the board's day as seconds; a time after the board's own is of the day before. */
export function seenAt(clock: string, at: number): number {
  const [h, m, s] = clock.split(':').map(Number),
    t = Math.floor(taipei(at) / DAY) * DAY - 28800 + h * 3600 + m * 60 + s;
  return t > at + 3600 ? t - DAY : t;
}
export const clockOf = (ms: number) => new Date(ms + 288e5).toISOString().slice(11, 19);
export const toRows = (b: Board): Row[] =>
  Object.entries(b.trains).map(([no, t]) => [no, t.station, t.status, t.delay, clockOf(t.seen ?? b.at)]);
export function toBoard(rows: Row[], at: number): Board {
  const trains: Board['trains'] = {};
  for (const [no, station, status, delay, seen] of rows)
    trains[no] = { station, status, delay, seen: seenAt(seen, at) * 1000 };
  return { at: at * 1000, trains, platforms: {} };
}
/** Whether an answer is one this page can use. */
export const isAnswer = (x: unknown): x is Answer => {
  const a = x as Answer | null;
  return (
    !!a &&
    typeof a === 'object' &&
    a.v === VERSION &&
    typeof a.now === 'number' &&
    typeof a.next === 'number' &&
    typeof a.at === 'number' &&
    (a.trains === null || Array.isArray(a.trains)) &&
    [a.lines, a.news, a.alerts].every((s) => s && Array.isArray(s.list)) &&
    Array.isArray(a.hints)
  );
};

// Ordinary day or trouble? Decided from the notices, the delays and where the stations are; no line, train or incident is named here.
import { HUB } from '../shared/config.ts';
import { impactOf } from '../shared/words.ts';
import { mayMatter, type LineItem, type NewsItem } from '../shared/notice.ts';
import type { Board } from '../shared/tdx.ts';

const T = HUB.trouble;
/** From the build (data/hub.json): where the stations are, and when no train runs. */
export interface Places {
  /** Station → [longitude, latitude]. */ at: Record<string, [number, number]>;
  /** YYYYMMDD → stretches of that day without any train, in minutes. */ quiet: Record<string, [number, number][]>;
  /** Points of this month that went into the record of past days (pipeline/src/fetch-ran.ts): they are gone for the live data. */
  spent?: { month: string; points: number };
}
const km = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * 101.5, (a[1] - b[1]) * 111);

/** A notice of a closed, single or slow line, published lately and not taken back. */
export function told(lines: LineItem[], news: NewsItem[], alerts: Record<string, unknown>[], now: number): boolean {
  const lately = (at: number) => now - at * 1000 < T.notice,
    bad = (text: string) => ['blocked', 'single', 'slow'].includes(impactOf(text)),
    time = (s: unknown) => Date.parse(String(s ?? '')) / 1000;
  return (
    lines.some((x) => !x.gone && lately(x.at) && !/恢復正常/.test(x.level) && (bad(x.text) || !!x.level)) ||
    news.some((x) => lately(x.at) && mayMatter(x.title) && bad(`${x.title}。${x.text}`)) ||
    alerts.some((a) => !a.gone && lately(time(a.PublishTime)) && bad(`${a.Title}。${a.Description}`))
  );
}
/** What the board alone says: several very late trains in one place, or many trains late everywhere. */
export function crowded(b: Board, places: Places | null): boolean {
  const now = Object.values(b.trains).filter((t) => b.at - (t.seen ?? b.at) < T.heard),
    late = now.filter((t) => t.delay >= T.some);
  if (now.length >= T.least && late.length >= T.share * now.length) return true;
  if (!places) return false;
  const very = late.flatMap((t) => (t.delay >= T.late && places.at[t.station] ? [places.at[t.station]] : []));
  return very.some((a) => very.filter((c) => km(a, c) <= T.km).length >= T.near);
}
/** By the timetable no train is under way, and none is reported running late either. */
export function asleep(places: Places | null, board: Board | null, now: number): boolean {
  if (!places) return false;
  const d = new Date(now + 288e5),
    day = d.toISOString().slice(0, 10).replaceAll('-', ''),
    min = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (!places.quiet[day]?.some(([a, b]) => min >= a && min < b)) return false;
  // one that ended its run in time is reported a while longer, standing at its last station
  return !Object.values(board?.trains ?? {}).some(
    (t) => now - (t.seen ?? 0) < 15 * 60_000 && (t.status !== 1 || t.delay >= T.some),
  );
}

export interface Mood {
  mode: 'calm' | 'trouble';
  /** Last sign of trouble, and boards without one since. */ sign: number;
  clear: number;
}
export function mood(was: Mood | undefined, sign: boolean, newBoard: boolean, now: number): Mood {
  const w = was ?? { mode: 'calm', sign: 0, clear: 0 };
  if (sign) return { mode: 'trouble', sign: now, clear: 0 };
  if (w.mode === 'calm') return w;
  const clear = w.clear + (newBoard ? 1 : 0);
  return clear >= HUB.calm.boards && now - w.sign >= HUB.calm.after
    ? { mode: 'calm', sign: w.sign, clear }
    : { ...w, clear };
}

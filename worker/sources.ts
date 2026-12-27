// One function for each source: asks it, reads the answer, and gives back what is kept. Whatever cannot be read throws.
import { HUB, URLS } from '../shared/config.ts';
import type { Hint } from '../shared/live.ts';
import { mayMatter, newsItems, parseCancels, type LineItem, type NewsItem } from '../shared/notice.ts';
import { keepNewer, PATHS, readBoard, type Board } from '../shared/tdx.ts';
import { warnings } from './hints.ts';
import type { Keys, Outside } from './keys.ts';
import { lineList, newsList, newsText, Unreadable } from './pages.ts';

/** A plain name: these sites get to know nothing about the visitors or about this project. */
export const AGENT = { 'user-agent': 'tw-rail-map/2.0', accept: '*/*', 'accept-language': 'zh-TW' };
export async function page(out: Outside, url: string): Promise<string> {
  const r = await out.fetch(url, { headers: AGENT, signal: AbortSignal.timeout(HUB.timeout) });
  if (!r.ok) {
    await r.body?.cancel();
    throw new Error(`HTTP ${r.status}`);
  }
  return r.text();
}
const json = async (out: Outside, url: string): Promise<unknown> => JSON.parse(await page(out, url));

export async function board(keys: Keys, was: Board | undefined): Promise<Board> {
  const j = await keys.get(PATHS.board);
  if (!Array.isArray((j as { TrainLiveBoards?: unknown } | null)?.TrainLiveBoards)) throw new Unreadable('board');
  const b = readBoard(j);
  if (Object.entries(b.trains).some(([no, t]) => !no || typeof t.station !== 'string' || typeof t.delay !== 'number'))
    throw new Unreadable('board: fields');
  return keepNewer(was, b);
}
export async function cancels(keys: Keys): Promise<Record<string, string[]>> {
  const j = await keys.get(PATHS.cancels);
  if (!Array.isArray((j as { StationLiveBoards?: unknown } | null)?.StationLiveBoards)) throw new Unreadable('cancels');
  return parseCancels(j);
}
type Raw = Record<string, unknown>;
const FIELDS =
  'AlertID Title Description Status Scope Direction Level Effect Reason AlertURL StartTime EndTime PublishTime UpdateTime'.split(
    ' ',
  );
export async function alerts(keys: Keys): Promise<Raw[]> {
  const j = (await keys.get(PATHS.alerts)) as { Alerts?: unknown; UpdateTime?: unknown } | null;
  // on a quiet day there may be no list at all
  if (!j || (!Array.isArray(j.Alerts) && !j.UpdateTime)) throw new Unreadable('alerts');
  return ((j.Alerts ?? []) as Raw[]).map((a) => Object.fromEntries(FIELDS.flatMap((k) => (k in a ? [[k, a[k]]] : []))));
}
export async function newsCopy(keys: Keys, now: number): Promise<NewsItem[]> {
  const j = await keys.get(PATHS.news(now));
  if (!Array.isArray((j as { Newses?: unknown } | null)?.Newses)) throw new Unreadable('news copy');
  return newsItems(j);
}
/** Whether the high-speed line runs: '' when all is well. */
export async function highSpeed(keys: Keys): Promise<string> {
  const j = await keys.get(PATHS.highSpeed);
  if (!Array.isArray(j)) throw new Unreadable('high speed');
  return (j as Raw[])
    .filter((a) => String(a.Status ?? '').trim() && !/正常/.test(String(a.Title ?? '')))
    .map((a) =>
      [a.Title, a.Description]
        .map((s) => String(s ?? '').trim())
        .filter(Boolean)
        .join('：'),
    )
    .join('；')
    .slice(0, 400);
}
export const lines = async (out: Outside): Promise<LineItem[]> =>
  lineList(await page(out, `${URLS.railway}/tip/tip007/tip711/blockList`));
/** A piece of news with when its text was last read (milliseconds). */
export type Told = NewsItem & { read?: number };
/** The list of titles, and the text of those that may be about trouble: again every ten minutes while they are new, since TRA goes on writing in them. */
export async function news(out: Outside, was: Told[], now: number): Promise<Told[]> {
  const list = newsList(await page(out, `${URLS.railway}/tip/tip009/tip911/newsList`)),
    had = new Map(was.map((x) => [x.id, x])),
    s = now / 1000;
  let texts = 0;
  const fresh: Told[] = [];
  for (const x of list) {
    if (s - x.at > 2 * 86400 || !mayMatter(x.title)) continue;
    const old = had.get(x.id),
      due = !old?.read || old.title !== x.title || (s - old.at < 6 * 3600 && now - old.read > 10 * 60_000);
    let item: Told = { ...x, ...(old ? { at: old.at, text: old.text, updated: old.updated, read: old.read } : {}) };
    item.title = x.title;
    if (due && texts++ < 3)
      try {
        const t = newsText(await page(out, x.url));
        item = {
          ...item,
          ...t,
          read: now,
          ...(old?.read && (old.text !== t.text || old.title !== x.title) ? { updated: Math.round(s) } : {}),
        };
      } catch {
        /* its title says enough for now; the text comes with one of the next rounds */
      }
    fresh.push(item);
  }
  return together(was, fresh, s);
}
/** Only the ten newest are on the list: what drops off it has not been taken back. */
export function together(was: Told[], fresh: Told[], s: number): Told[] {
  const ids = new Set(fresh.map((x) => x.id));
  return [...fresh, ...was.filter((x) => !ids.has(x.id))].filter((x) => s - x.at < 86400).sort((a, b) => b.at - a.at);
}
export const weather = async (out: Outside, now: number): Promise<Hint[]> =>
  warnings(await json(out, URLS.warnings), now / 1000);

/**
 * What was listed before and is not any more stays for a while, marked: on 2026-12-26 TDX dropped the notice of a derailment when another train
 * broke down elsewhere, with one track still closed. A newer notice about the same place takes its place, and keeps the time of the first one.
 */
export function keepGone<T extends { gone?: number; first?: number }>(
  was: T[],
  now: T[],
  id: (x: T) => string,
  place: (x: T) => string,
  s: number,
  at: (x: T) => number | null,
): T[] {
  const ids = new Set(now.map(id)),
    places = new Set(now.map(place).filter(Boolean)),
    // the notice of an hour ago on this place, not that of another trouble there in the morning
    first = (x: T) => {
      const old = was.filter((o) => id(o) === id(x) || (!o.gone && place(x) && place(o) === place(x))),
        all = [x, ...old].flatMap((o) => o.first ?? at(o) ?? []);
      return all.length ? Math.min(...all) : undefined;
    };
  return [
    ...now.map((x) => {
      const t = first(x);
      return t !== undefined && t < (at(x) ?? 0) ? { ...x, first: t } : x;
    }),
    ...was
      .filter((x) => !ids.has(id(x)) && !places.has(place(x)))
      .map((x) => ({ ...x, gone: x.gone ?? Math.round(s) }))
      .filter((x) => s - x.gone < HUB.after / 1000),
  ];
}

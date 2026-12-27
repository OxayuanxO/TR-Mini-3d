// One entry for one event: TRA's page of closed lines, its news and TDX tell of the same thing, each in its own words and at its own time.
import type { Alert, Origin } from '../../../shared/notice.ts';

const HOUR = 3600e3,
  /** Which source's words are shown when they all say the same. */ RANK: Record<Origin, number> = {
    lines: 0,
    tdx: 1,
    news: 2,
  };
/** What one source says of an event. */
export interface Said {
  id: string;
  from: Origin;
  title: string;
  text: string;
  url: string;
  at: number;
  updated: number | null;
  /** When it expected the line back. */ expect: number | null;
  gone?: number;
}
export interface Event extends Alert {
  /** The sources, the newest first. */ said: Said[];
  /** Its notice was taken down without a word, and trains have been running through since: that it is over is what the board shows, TRA has not said so. */ passed?: boolean;
}
const from = (a: Alert): Origin => a.from ?? (a.news ? 'news' : 'tdx'),
  told = (a: Alert) => Math.max(a.updated ?? 0, a.published ?? 0),
  began = (a: Alert) => a.since ?? a.start ?? a.published ?? 0,
  uniq = <T>(l: T[]) => [...new Set(l)];
/** Whether two notices speak of one event: the same stretch at about the same time, and not of two different trains. */
export function same(a: Alert, b: Alert, where: (a: Alert) => string[][]): boolean {
  if (a.id === b.id) return true;
  const [x, y] = [a, b].map((s) => s.cause.map((c) => c.no)),
    train = x.some((no) => y.includes(no));
  if (x.length && y.length && !train) return false;
  const p = new Set(where(a).flat()),
    q = new Set(where(b).flat()),
    both = [...p].filter((c) => q.has(c)).length;
  if (p.size && q.size ? both < Math.min(2, p.size, q.size) : !train) return false;
  // "restored" gives the time at which it ended
  return Math.abs(began(a) - began(b)) < (a.impact === 'restored' || b.impact === 'restored' ? 24 : 6) * HOUR;
}
/** `ids`: which event each notice was part of before, so that an event keeps its name while its sources come and go. */
export function merge(list: Alert[], where: (a: Alert) => string[][], ids: Map<string, string>): Event[] {
  const groups: Alert[][] = [];
  for (const a of [...list].sort((x, y) => RANK[from(x)] - RANK[from(y)])) {
    const g = groups.find((l) => l.some((b) => same(a, b, where)));
    if (g) g.push(a);
    else groups.push([a]);
  }
  return groups.map((g) => {
    const notices = g.filter((a) => !a.news),
      here = g.filter((a) => !a.gone),
      // news is seldom taken back: it does not keep up an event that the notices have dropped
      dropped = notices.length > 0 && notices.every((a) => a.gone) && !here.some((a) => a.impact === 'restored'),
      speak = (here.length && !dropped ? here : notices.length ? notices : g).sort((a, b) => told(b) - told(a)),
      newest = speak.find((a) => a.impact) ?? speak[0],
      base = speak
        .filter((a) => a.impact === newest.impact)
        .sort((a, b) => RANK[from(a)] - RANK[from(b)] || told(b) - told(a))[0],
      all = [base, ...speak.filter((a) => a !== base), ...g.filter((a) => !speak.includes(a))],
      first = <K extends keyof Alert>(k: K, has: (v: Alert[K]) => boolean): Alert[K] =>
        (all.find((a) => has(a[k])) ?? base)[k],
      id = g.map((a) => ids.get(a.id)).find((x) => x) ?? base.id,
      over = base.impact === 'restored';
    for (const a of g) ids.set(a.id, id);
    const { gone: _, ...words } = base;
    return {
      ...words,
      id,
      updated: Math.max(...speak.map((a) => a.updated ?? 0)) || null,
      sections: first('sections', (v) => v.length > 0),
      stations: first('stations', (v) => v.length > 0),
      lines: first('lines', (v) => v.length > 0),
      cause: first('cause', (v) => v.length > 0),
      trains: uniq(all.flatMap((a) => a.trains)),
      cancelled: over ? [] : uniq(speak.flatMap((a) => a.cancelled)),
      partial: over ? [] : uniq(speak.flatMap((a) => a.partial)),
      off: speak.flatMap((a) => a.off ?? []), // a train taken off for the morning after stays off when the line is open again
      expect: over ? null : (speak.find((a) => a.expect !== null)?.expect ?? null),
      since: base.since ?? (over ? null : first('since', (v) => v !== null)),
      closed: base.impact === 'single' ? first('closed', (v) => v !== '') : '',
      reason: first('reason', (v) => v !== ''),
      effect: first('effect', (v) => v !== ''),
      place: first('place', (v) => !!v),
      direction: first('direction', (v) => v >= 0),
      ...(({ end, openEnd }) => ({ end, openEnd }))(all.find((a) => a.end !== null) ?? base),
      bridge: speak.some((a) => a.bridge),
      news: g.every((a) => a.news),
      ...(({ began }) => (began ? { began } : {}))(g.find((a) => a.began) ?? base),
      ...(g.some((a) => a.first) ? { first: Math.min(...g.flatMap((a) => a.first ?? [])) } : {}),
      ...(dropped ? { gone: Math.max(...notices.map((a) => a.gone!)) } : {}),
      said: [...g]
        .sort((a, b) => told(b) - told(a))
        .map((a) => ({
          id: a.id,
          from: from(a),
          title: a.title,
          text: a.text,
          url: a.url,
          at: a.published ?? 0,
          updated: a.updated,
          expect: a.impact === 'restored' ? null : a.expect,
          ...(a.gone ? { gone: a.gone } : {}),
        })),
    };
  });
}
/** The worst first, then the newest; what is only announced last. */
export const byWeight = (now: number) => {
  const rank = (a: Alert) =>
    (a.status === 0 || a.cancelled.length || a.impact === 'blocked'
      ? 0
      : a.impact === 'single'
        ? 1
        : a.impact === 'restored'
          ? 5
          : a.level || 4) + (a.start !== null && a.start > now ? 10 : 0);
  return (a: Alert, b: Alert) => rank(a) - rank(b) || (b.published ?? 0) - (a.published ?? 0);
};

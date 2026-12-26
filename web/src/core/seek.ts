// Finding a station from what is typed so far: part of its name, Zhuyin (also while it is still being composed), a homophone or English.
import { h } from './dom.ts';
import type { App } from './app.ts';
import type { NetStation } from '../../../shared/model/engine.ts';
import { fromKeys, hasZhuyin, heard, zhuyin } from '../../../shared/zhuyin.ts';

export const plain = (s: string) =>
  s
    .trim()
    .replace(/台/g, '臺')
    .replace(/(.)(車站|火車站|站)$/, '$1');
/** The English name without the county that the open data adds to tell 中壢 from 中里. */
export const english = (s: NetStation) => s.en.replace(/_.*/, '');
export interface Hit {
  s: NetStation;
  rank: number;
  /** How the name sounds, when that is what was typed. */ say: string;
}

let day = '';
const calls = new Map<string, number>();
/** Trains that stop there on the day shown: of two equally good matches the busier station is more likely meant. */
const busy = (app: App, c: string) => {
  if (day !== app.clock.date) {
    day = app.clock.date;
    calls.clear();
    for (const r of app.data.day(day))
      for (const x of r.train.calls) if (!x.pass) calls.set(x.c, (calls.get(x.c) ?? 0) + 1);
  }
  return calls.get(c) ?? 0;
};

/** Best first. Rank 0 and 1: the whole name; 2: its beginning; 4 and 5: a part of it; 3, 6 and 7: only by sound of other characters. */
export function seek(app: App, typed: string, max = 8): Hit[] {
  const stations = app.data.net.data.stations.filter((s) => !s.signal),
    look = (raw: string, say: boolean): Hit[] => {
      const q = plain(raw),
        low = raw.trim().toLowerCase();
      if (!q) return [];
      const hits = stations.flatMap((s): Hit[] => {
        const en = english(s).toLowerCase(),
          z = heard(q, s.n),
          latin = /^[a-z][a-z' ]*$/.test(low);
        const rank =
          s.n === q || en === low
            ? 0
            : z?.whole && !z.loose
              ? 1
              : z && !z.loose && !z.from
                ? 2
                : latin && en.startsWith(low)
                  ? 2
                  : z && !z.loose
                    ? 4
                    : latin && low.length > 1 && en.includes(low)
                      ? 5
                      : z?.whole
                        ? 3
                        : z && !z.from
                          ? 6
                          : z
                            ? 7
                            : -1;
        return rank < 0 ? [] : [{ s, rank, say: say ? (zhuyin(s.n) ?? []).join(' ') : '' }];
      });
      const sure = hits.some((x) => x.rank < 6 && x.rank !== 3); // homophones only help when nothing is written that way
      return hits
        .filter((x) => !sure || (x.rank < 6 && x.rank !== 3))
        .sort((a, b) => a.rank - b.rank || busy(app, b.s.c) - busy(app, a.s.c))
        .slice(0, max);
    };
  const hits = look(typed, hasZhuyin(typed));
  if (hits.length) return hits;
  const keys = fromKeys(typed);
  return keys ? look(keys, true) : []; // typed with the input method still in English
}
/** True while an input method still holds the text; Enter, arrows and Escape are then meant for it. */
export const composing = (e: Event) => (e as KeyboardEvent).isComposing || (e as KeyboardEvent).keyCode === 229;

/** The rows offered below a station field. Rows already shown are left alone, so that a tap is not lost when composing ends under it. */
export function hitRows(app: App, hits: Hit[], pick: (c: string) => void): HTMLElement[] {
  const lines = (c: string) => app.data.net.data.lines.filter((l) => l.stops.some(([x]) => x === c)).map((l) => l.name);
  return hits.map((x, i) =>
    h(
      `button.match${i ? '' : '.on'}`,
      { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => pick(x.s.c) },
      h('b', {}, x.s.n),
      x.say ? h('span.say', {}, x.say) : '',
      h(
        'span',
        {},
        lines(x.s.c)
          .slice(0, x.say ? 1 : 2)
          .join('、'),
      ),
    ),
  );
}
export const sameHits = (hits: Hit[]) => hits.map((x) => x.s.c + x.say).join();

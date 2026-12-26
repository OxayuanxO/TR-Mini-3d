// Which way a train leaves a station, in the words used on the platforms: 南下 and 北上 on the western and eastern lines, 往… at 臺東, on 南迴線 and on the branches.
// 順行 is clockwise round the island (臺北, 花蓮, 臺東, 高雄, 臺中, 臺北), so it is north in the west and south in the east.
import type { Run } from './data.ts';

type Lines = { name: string; stops: [string, number][] }[];
export type WayKey = 'cw' | 'ccw' | 'branch' | 'out' | 'in';
export interface Way {
  key: WayKey;
  name: string;
  /** 順行 or 逆行, where the station is on the ring. */ ring: string;
  /** Where its trains go: many of them, and far. */ to: string[];
  tone: 'south' | 'north' | 'side';
}
type Part = 'west' | 'east' | 'link' | 'join' | 'branch';
/** 枋寮. In the data 南迴線 begins at 屏東; as far as here it is 屏東線, where trains go south and north as in the rest of the west. */
const FANGLIAO = '5120';
const partOf = (name: string): Part =>
  name.startsWith('西部')
    ? 'west'
    : name.startsWith('東部') || name === '蘇澳新-蘇澳'
      ? 'east'
      : name === '南迴線'
        ? 'link'
        : name === '成追線'
          ? 'join'
          : 'branch';

export class Ways {
  private step = new Map<string, { part: Part; on: boolean }>();
  private parts = new Map<string, Set<Part>>();
  /** Lines are listed from Keelung down the west, on to 臺東, and from 八堵 down the east; branches from where they leave the main line. */
  constructor(lines: Lines) {
    for (const l of lines) {
      const whole = partOf(l.name),
        split = whole === 'link' ? l.stops.findIndex(([c]) => c === FANGLIAO) : -1;
      l.stops.forEach(([c], i) => {
        const part = i <= split ? 'west' : whole;
        if (i === split) this.parts.set(c, new Set(['link']));
        let s = this.parts.get(c);
        if (!s) this.parts.set(c, (s = new Set()));
        s.add(part);
        if (!i) return;
        const p = l.stops[i - 1][0];
        this.step.set(`${p}>${c}`, { part, on: true });
        this.step.set(`${c}>${p}`, { part, on: false });
      });
    }
  }
  /** The way a train goes on from its call `i`; where it ends there, the way it came. */
  of(run: Run, i: number): WayKey {
    const { calls, dir } = run.train,
      c = calls[i].c,
      s =
        (i + 1 < calls.length ? this.step.get(`${c}>${calls[i + 1].c}`) : undefined) ??
        (i ? this.step.get(`${calls[i - 1].c}>${c}`) : undefined);
    if (!s || s.part === 'join') return dir === 1 ? 'cw' : 'ccw';
    if (s.part === 'branch') return this.ringed(c) ? 'branch' : s.on ? 'out' : 'in';
    return (s.part === 'east') === s.on ? 'cw' : 'ccw';
  }
  /** Whether going from one station to the next is 順行, the way of the even numbers and of 西正線; null off the ring. */
  clockwise(a: string, b: string): boolean | null {
    const s = this.step.get(`${a}>${b}`);
    return !s || s.part === 'branch' || s.part === 'join' ? null : (s.part === 'east') === s.on;
  }
  private ringed(c: string) {
    const p = this.parts.get(c);
    return !!p && [...p].some((x) => x !== 'branch');
  }
  /** The ways of a station on one day, the one that leads south or away from the main line first. */
  at(code: string, runs: Run[], name: (c: string) => string): Way[] {
    const ends = new Map<WayKey, Map<string, number>>();
    for (const r of runs)
      r.train.calls.forEach((c, i) => {
        if (c.c !== code || c.pass) return;
        const k = this.of(r, i);
        let m = ends.get(k);
        if (!m) ends.set(k, (m = new Map()));
        const last = r.train.calls.at(-1)!.c;
        if (last !== code) m.set(last, (m.get(last) ?? 0) + r.train.calls.length - i);
      });
    const has = this.parts.get(code),
      side = has?.has('west') ? 'west' : has?.has('east') && !has.has('link') ? 'east' : null; // at 臺東 the two lines disagree on which way is south
    return (['ccw', 'cw', 'out', 'in', 'branch'] as const)
      .filter((k) => ends.has(k))
      .map((key): Way => {
        const to = [...ends.get(key)!]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 2)
            .map(([c]) => name(c)),
          south = side && (key === 'cw' || key === 'ccw') ? (side === 'west') === (key === 'ccw') : null;
        return {
          key,
          to,
          ring: key === 'cw' ? '順行' : key === 'ccw' ? '逆行' : '',
          name: south !== null ? (south ? '南下' : '北上') : key === 'branch' ? '支線' : to[0] ? `往${to[0]}` : '到站',
          tone: south === null ? 'side' : south ? 'south' : 'north',
        };
      })
      .sort((a, b) => +(b.tone === 'south') - +(a.tone === 'south'));
  }
}

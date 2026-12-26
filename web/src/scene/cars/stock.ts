// Every vehicle the site can draw: size, wheels and how to build it.
import { Kit, type Raw } from './kit.ts';
import { bogie, type BogieKind } from './gear.ts';
import { emu3000, puyuma, taroko, type Tone } from './express.ts';
import { emu500, emu700, emu800, emu900, seaAndMist, type Unit } from './commuter.ts';
import { coach, ppCoach, van } from './coach.ts';
import { railcar } from './diesel.ts';
import { e1000, e200, e500, r100, r200 } from './loco.ts';
import { ck124, ct273 } from './steam.ts';
import { inside, insideOf } from './inside.ts';

export interface Car {
  len: number;
  /** Where the bogies sit, front first. */ at: [number, number];
  bogie: BogieKind | null;
  build: (k: Kit) => void;
  /** Has a white light bar that stays on when the headlights go off. */ bar?: true;
}
const car = (len: number, pivot: number | [number, number], b: BogieKind | null, build: (k: Kit) => void): Car => ({
  len,
  at: typeof pivot === 'number' ? [pivot, -pivot] : pivot,
  bogie: b,
  build,
});
const set = (name: string, parts: Unit[], make: (u: Unit) => Car): Record<string, Car> =>
    Object.fromEntries(parts.map((u) => [`${name}-${u}`, make(u)])),
  all: Unit[] = ['front', 'mid', 'pan', 'trail'];
export const STOCK: Record<string, Car> = {
  ...Object.fromEntries(
    (['red', 'green', 'blue', 'mix'] as Tone[]).flatMap((tone) =>
      (['ed', 'ed2', 'em', 'ep', 'et', 'ms'] as const).map((p) => [
        `emu3000${tone === 'red' ? '' : `-${tone}`}-${p}`,
        car(p === 'ed' || p === 'ed2' ? 21.35 : 20.3, p === 'ed' || p === 'ed2' ? [6.5, -7.5] : 7, 'express', (k) =>
          emu3000(k, p, tone),
        ),
      ]),
    ),
  ),
  'temu1000-ted': car(21.995, [6.6, -7.4], 'express', (k) => taroko(k, 'ted')),
  'temu1000-tem': car(20.5, 7.1, 'express', (k) => taroko(k, 'tem')),
  'temu1000-tep': car(20.5, 7.1, 'express', (k) => taroko(k, 'tep')),
  'temu2000-ted': car(22.095, [6.5, -7.6], 'express', (k) => puyuma(k, 'ted')),
  'temu2000-tem': car(20.7, 7.2, 'express', (k) => puyuma(k, 'tem')),
  'temu2000-tep': car(20.7, 7.2, 'express', (k) => puyuma(k, 'tep')),
  ...set('emu500', all, (u) => car(20, 6.9, 'emu', (k) => emu500(k, u))),
  ...set('emu600', all, (u) => car(20, 6.9, 'emu', (k) => emu500(k, u, { kind: '600', no: 'EMC602' }))),
  ...set('emu700', all, (u) => car(u === 'front' ? 20.741 : 20.3, 6.9, 'emu', (k) => emu700(k, u))),
  ...set('emu800', all, (u) =>
    car(u === 'front' ? 21.25 : 20.3, u === 'front' ? [6.5, -7.1] : 6.9, 'emu', (k) => emu800(k, u)),
  ),
  ...set('emu800b', all, (u) =>
    car(u === 'front' ? 21.25 : 20.3, u === 'front' ? [6.5, -7.1] : 6.9, 'emu', (k) => emu800(k, u, { blue: true })),
  ),
  ...set('emu900', all, (u) => ({
    ...car(u === 'front' ? 21.58 : 20.3, u === 'front' ? [6.4, -7.2] : 6.9, 'emu', (k) => emu900(k, u)),
    ...(u === 'front' ? { bar: true } : {}),
  })),
  ...set('haifeng', all, (u) =>
    car(20, 6.9, 'emu', (k) => seaAndMist(k, u, 'haifeng', { front: 0, mid: 1, pan: 2, trail: 2 }[u])),
  ),
  ...set('shanlan', all, (u) =>
    car(20, 6.9, 'emu', (k) => seaAndMist(k, u, 'shanlan', { front: 0, mid: 1, pan: 2, trail: 2 }[u])),
  ),
  dr1000: car(19.774, 6.8, 'diesel', (k) => railcar(k, 'dr1000', 'both')),
  'dr3100-front': car(20.2, 6.8, 'diesel', (k) => railcar(k, 'dr3100', 'front')),
  'dr3100-mid': car(20.2, 6.8, 'diesel', (k) => railcar(k, 'dr3100', 'mid')),
  e500: car(20.77, 6.0, 'co', (k) => e500(k)),
  'e500-future': car(20.77, 6.0, 'co', (k) => e500(k, 'E527', true)),
  e200: car(17.049, 4.75, 'co', (k) => e200(k)),
  'e200-future': car(17.049, 4.75, 'co', (k) => e200(k, true)),
  e1000: car(17.5, [4.9, -5.6], 'steel', (k) => e1000(k)),
  r100: car(15.8, 4.3, 'a1a', (k) => r100(k)),
  'r100-blue': car(15.8, 4.3, 'a1a', (k) => r100(k, true)),
  r200: car(20.01, 5.9, 'co', (k) => r200(k)),
  'pp-seat': car(20.3, 7, 'steel', (k) => ppCoach(k)),
  'pp-access': car(20.3, 7, 'steel', (k) => ppCoach(k, 'h')),
  'pp-crew': car(20.3, 7, 'steel', (k) => ppCoach(k, 'c')),
  'pp-bike': car(20.3, 7, 'steel', (k) => ppCoach(k, 'bike')),
  'pp-family': car(20.3, 7, 'steel', (k) => ppCoach(k, 'family')),
  chukuang: car(20, 6.9, 'coach', (k) => coach(k, 'chukuang')),
  'blue-coach': car(20, 6.9, 'old', (k) => coach(k, 'blue')),
  'blue-tp': car(20, 6.9, 'old', (k) => coach(k, 'bluetp')),
  future: car(20, 6.9, 'coach', (k) => coach(k, 'future')),
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((n) => [`formosa-${n}`, car(20, 6.9, 'coach', (k) => coach(k, 'formosa', n - 1))]),
  ),
  'van-power': car(20, 6.9, 'coach', (k) => van(k, 'pbk')),
  'van-mail': car(20, 6.9, 'old', (k) => van(k, 'mbk')),
  'van-dark': car(20, 6.9, 'old', (k) => van(k, 'mbk', true)),
  ct273: car(20.28, [5.2, -6.3], null, (k) => ct273(k)),
  ck124: car(11.35, 3.2, null, (k) => ck124(k)),
};
/** What is special about a car, for the gallery. */
export const ROLE: Record<string, string> = {
  'pp-crew': '附車長室',
  'pp-access': '無障礙座位與廁所',
  'pp-bike': '多用途車廂，可停自行車',
  'pp-family': '親子車廂',
  'van-power': '電源行李車，供應全車用電',
  'van-mail': '郵政行李車',
  'van-dark': '行李車',
  'blue-tp': '車門在車身四分之一處的通勤型藍皮客車',
  ...Object.fromEntries(['', '-blue', '-green'].map((t) => [`emu3000${t}-ms`, '騰雲座艙'])),
  'emu3000-mix-ms': '附吧檯的座位車廂',
};
const ENGINE = /^(e\d+|r\d+|ct273|ck124)(-|$)/;
/** The number painted on each car of a set, counted from car 1. Locomotives and vans have none. */
export const numbers = (cars: string[], own?: string[]): string[] => {
  let n = 0;
  return (
    own ??
    cars.map((c) => {
      const id = c.replace('!', '');
      return ENGINE.test(id) || id.startsWith('van-') ? '' : String(++n);
    })
  );
};
export const isEngine = (id: string) => ENGINE.test(id.replace('!', ''));
export type Lod = 0 | 1 | 2;
export function rawCar(id: string, lod: Lod): Raw {
  const k = new Kit(lod),
    { len, build } = STOCK[id];
  build(k);
  inside(k, insideOf(id), len);
  return k.raw();
}
export function rawBogie(kind: BogieKind): Raw {
  const k = new Kit(0);
  bogie(k, kind);
  return k.raw();
}
/** Everything that can be asked for by name: a car ("e500/0") or a bogie ("bogie:co"). */
export const raw = (key: string): Raw =>
  key.startsWith('bogie:') ? rawBogie(key.slice(6) as BogieKind) : rawCar(key.slice(0, -2), +key.slice(-1) as Lod);

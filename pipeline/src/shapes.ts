// What each data file must look like before it may go out: the fields the page reads, their types, and how many there must be at least.
// A file that lost a field or half its rows would not stop the build, it would show up as a broken page.

type Test = (x: unknown) => string;
const kind = (k: 'string' | 'number' | 'boolean'): Test => {
    return (x) =>
      typeof x === k && (k !== 'number' || Number.isFinite(x)) ? '' : ` is ${x === null ? 'null' : typeof x}, not ${k}`;
  },
  text = kind('string'),
  num = kind('number'),
  flag = kind('boolean'),
  /** At least `least` entries, each like `of`. */
  list =
    (of: Test, least = 0): Test =>
    (x) => {
      if (!Array.isArray(x)) return ' is no list';
      if (x.length < least) return ` has ${x.length} entries, not ${least}`;
      for (const [i, y] of x.entries()) {
        const e = of(y);
        if (e) return `[${i}]${e}`;
      }
      return '';
    },
  /** A dictionary: any keys, at least `least` of them. */
  dict =
    (of: Test, least = 0): Test =>
    (x) => {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return ' is no dictionary';
      const all = Object.entries(x);
      if (all.length < least) return ` has ${all.length} entries, not ${least}`;
      for (const [k, y] of all) {
        const e = of(y);
        if (e) return `.${k}${e}`;
      }
      return '';
    },
  fields =
    (f: Record<string, Test>): Test =>
    (x) => {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return ' is no object';
      for (const [k, t] of Object.entries(f)) {
        const e = t((x as Record<string, unknown>)[k]);
        if (e) return `.${k}${e}`;
      }
      return '';
    },
  any: Test = (x) => (x === undefined ? ' is missing' : ''),
  matches =
    (re: RegExp): Test =>
    (x) =>
      typeof x === 'string' && re.test(x) ? '' : ` is "${String(x).slice(0, 40)}"`,
  either =
    (...t: Test[]): Test =>
    (x) =>
      t.some((f) => !f(x)) ? '' : t[0](x),
  point: Test = (x) =>
    Array.isArray(x) && x.length === 2 && x[0] > 118 && x[0] < 123 && x[1] > 21 && x[1] < 26.5
      ? ''
      : ' is not in Taiwan';

/** The files in web/public/data, by name. */
export const SHAPES: Record<string, Test> = {
  'timetable.json': fields({
    v: num,
    status: fields({
      lastFetch: matches(/^\d{4}-\d\d-\d\dT/),
      published: matches(/^\d{4}-\d\d-\d\d /),
      from: text,
      to: text,
    }),
    ways: list(text, 100),
    trains: list(list(any, 8), 600),
    lists: list(text, 1),
    texts: list(text),
    notes: list(any),
    plans: list(any),
    tracks: fields({ list: list(text, 100), usual: list(num, 600), days: list(text, 1) }),
    days: dict(list(list(any, 6), 1), 14),
  }),
  'network.json': fields({
    source: text,
    stations: list(fields({ c: matches(/^\d{4}$/), n: text, p: point }), 200),
    lines: list(fields({ name: text, stops: list(any, 2) }), 8),
    sections: list(fields({ a: text, b: text, line: text, km: num, m: num, single: flag, p: list(point, 2) }), 200),
  }),
  'yard.json': dict(fields({ t: list(any), in: any, out: any }), 200),
  'formations.json': fields({
    sets: dict(fields({ name: text, group: text, cars: list(any, 1) }), 30),
    rules: list(dict(any, 1), 10),
  }),
  'train-types.json': fields({ icons: dict(text, 5), types: dict(fields({ name: text, icon: text }), 20) }),
  'ticket-rules.json': fields({
    no: any,
    notForSale: any,
    rates: fields({ local: list(num, 1), express: list(num, 1) }),
  }),
  'platform-history.json': fields({ updated: text, items: dict(any) }),
  'crossings.json': fields({ source: text, list: list(fields({ n: text, p: point, a: num }), 300) }),
  'overrides.json': dict(any),
  'floors.json': dict(fields({ run: dict(num), stand: dict(num) }), 6),
  'habits.json': dict(num),
  'hub.json': fields({ at: dict(point, 200), quiet: dict(list(list(num, 2)), 14) }),
};
export const STATION = fields({
    code: matches(/^\d{4}$/),
    tracks: list(fields({ id: num, y: num, z: num })),
    platforms: list(fields({ len: num, p: list(list(num, 2), 3) })),
    edges: dict(any),
  }),
  FARES = dict(either(list(num, 1), any), 100);

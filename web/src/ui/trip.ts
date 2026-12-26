// From here to there: which train arrives first, which way is cheapest or easiest, and what it costs by ticket or by card.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { iconSvg } from '../map/macro.ts';
import { msOf, shift, shortDate } from '../core/clock.ts';
import { hms } from '../../../shared/model/engine.ts';
import { callExtras } from './panels.ts';
import { composing, hitRows, sameHits, seek } from '../core/seek.ts';
import { cardPrice, grade, loadRules, noCard, notSold, ordinary, ticketPrice, type Part } from './ticket.ts';
import { trips, type Journey, type Ride } from '../../../shared/trip.ts';
import { OPEN } from './status.ts';

type Mode = 'now' | 'dep' | 'arr' | 'first' | 'last';
type Sort = 'soon' | 'price' | 'change';
type Pay = 'ticket' | 'card';
const KEY = 'tra-trips',
  PAY = 'tra-pay',
  MINE = 6,
  NIGHT = 3 * 3600 /* no train runs at this hour: one day of service ends and the next begins */,
  phone = () => matchMedia('(max-width: 760px)').matches;
const paid = (): Pay => {
  try {
    return localStorage.getItem(PAY) === 'card' ? 'card' : 'ticket';
  } catch {
    return 'ticket';
  }
};
/** The question being asked. It outlives the panel, so coming back to it loses nothing. */
const ask = {
  a: '',
  b: '',
  mode: 'now' as Mode,
  date: '',
  sec: 0,
  sort: 'soon' as Sort,
  direct: false,
  pay: paid(),
  line: '',
};
let opened = ''; // the result last looked into
const past = (): [string, string][] => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as [string, string][]).filter(
      (x) => Array.isArray(x) && x.length === 2,
    );
  } catch {
    return [];
  }
};
const remember = (a: string, b: string) => {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([[a, b], ...past().filter(([x, y]) => x !== a || y !== b)].slice(0, MINE)),
    );
  } catch {
    /* private mode */
  }
};
/** Part of the address, so that a search can be shared: from-to, and when. */
export const tripHash = () =>
  ask.a && ask.b
    ? [
        ask.a,
        ask.b,
        ...(ask.mode === 'now' ? [] : [ask.mode, ask.date]),
        ...(ask.mode === 'dep' || ask.mode === 'arr' ? [hms(ask.sec).replace(':', '')] : []),
      ].join('-')
    : '';
const span = (sec: number) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ''}` : `${m} 分`;
};
/** `price` is by the way of paying that was chosen; `about` marks an estimate. */
interface Found {
  g: Journey;
  runs: Run[];
  parts: Part[];
  ticket: { price: number; count: number } | null;
  card: { price: number; about: boolean } | null;
  price: number | null;
  about: boolean;
}
/** The three things people choose by, each with its one-character seal. */
const SEALS = {
  soon: ['早', '最早到'],
  late: ['晚', '最晚出發'],
  price: ['安', '最便宜'],
  change: ['楽', '最輕鬆'],
} as const;
const seal = (k: keyof typeof SEALS, on = false) =>
  h(
    `span.seal${on ? '.on' : ''}`,
    { title: SEALS[k][1], role: 'img', 'aria-label': SEALS[k][1], lang: k === 'change' ? 'ja' : 'zh-Hant' },
    SEALS[k][0],
  );

/** `preset` is what the address says, or one end to start from. */
export function tripPanel(app: App, preset?: string | { a?: string; b?: string }) {
  const { data } = app,
    names = data.net.data.stations.filter((s) => !s.signal),
    known = (c?: string) => !!c && names.some((s) => s.c === c);
  if (typeof preset === 'string') {
    const [x, y, m, d, t] = preset.split('-');
    if (known(x)) ask.a = x;
    if (known(y)) ask.b = y;
    if ((m === 'dep' || m === 'arr') && data.has(d ?? '') && /^\d{4}$/.test(t ?? ''))
      Object.assign(ask, { mode: m, date: d, sec: +t.slice(0, 2) * 3600 + +t.slice(2) * 60 });
    else if ((m === 'first' || m === 'last') && data.has(d ?? ''))
      Object.assign(ask, { mode: m, date: d, sec: Math.floor(app.clock.sec / 300) * 300 });
  } else if (preset) {
    if (preset.a) {
      ask.a = preset.a;
      if (ask.b === ask.a) ask.b = '';
    }
    if (preset.b) {
      ask.b = preset.b;
      if (ask.a === ask.b) ask.a = '';
    }
  }
  const out = h('div.trips', { 'aria-live': 'polite' }),
    picker = h('div.picker', { hidden: true }),
    setup = h('div.setup'),
    source = h('div.sources');
  let filling: 'a' | 'b' | null = null,
    limit = 6,
    turn = 0,
    at = { date: '', from: 0 };

  // --- the two stations
  const field = (k: 'a' | 'b', label: string) => {
    const i = h('input', {
      type: 'text',
      placeholder: '站名、注音或點地圖',
      'aria-label': label,
      autocomplete: 'off',
      enterkeyhint: 'search',
      role: 'combobox',
      'aria-expanded': 'false',
    });
    i.addEventListener('focus', () => {
      i.select();
      start(k);
    });
    i.addEventListener('input', (e) => options(false, composing(e)));
    i.addEventListener('keydown', (e) => {
      if (composing(e)) return; // the input method is choosing characters
      const list = [...picker.querySelectorAll<HTMLButtonElement>('.match')],
        on = list.findIndex((b) => b.classList.contains('on'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = Math.max(0, Math.min(list.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1)));
        list.forEach((b, j) => b.classList.toggle('on', j === n));
        list[n]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        (list[on] ?? list[0])?.click();
      } else if (e.key === 'Escape' && filling) {
        e.stopPropagation();
        stop();
        i.blur();
      }
    });
    return i;
  };
  const ia = field('a', '起站'),
    ib = field('b', '到站'),
    box = { a: ia, b: ib };
  const show = () => {
    for (const k of ['a', 'b'] as const) {
      box[k].value = ask[k] ? app.name(ask[k]) : '';
      box[k].setAttribute('aria-expanded', String(filling === k));
      box[k].closest('.od-row')?.classList.toggle('on', filling === k);
    }
  };
  const start = (k: 'a' | 'b') => {
    filling = k;
    app.pick = take;
    app.route(null);
    for (const x of ['a', 'b'] as const) {
      box[x].setAttribute('aria-expanded', String(x === k));
      box[x].closest('.od-row')?.classList.toggle('on', x === k);
    }
    picker.hidden = false;
    setup.hidden = out.hidden = source.hidden = true;
    options(true);
    if (phone()) box[k].closest('.od-row')?.scrollIntoView({ block: 'nearest' });
  };
  const stop = () => {
    filling = null;
    app.pick = null;
    picker.hidden = true;
    setup.hidden = out.hidden = source.hidden = false;
    show();
  };
  const take = (c: string) => {
    if (!filling) return;
    const k = filling,
      other = k === 'a' ? 'b' : 'a';
    if (ask[other] === c) ask[other] = ask[k];
    ask[k] = c;
    show();
    const next = box[other];
    if (!ask[other]) {
      if (document.activeElement === next || (phone() && document.activeElement !== box[k])) {
        start(other);
        if (phone()) app.toast(`再點${other === 'a' ? '起站' : '到站'}`);
      } else next.focus();
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    stop();
    limit = 6;
    app.sheet(2);
    void find(true);
  };
  const swap = h(
    'button.swap',
    {
      type: 'button',
      'aria-label': '對調起站與到站',
      title: '對調',
      onclick: () => {
        [ask.a, ask.b] = [ask.b, ask.a];
        show();
        if (filling) {
          if (ask.a && ask.b) {
            stop();
            void find(true);
          }
        } else {
          limit = 6;
          void find(true);
        }
      },
    },
    '⇅',
  );
  const chip = (c: string) =>
    h(
      'button.chip',
      { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => take(c) },
      app.name(c),
    );
  /** What to offer for the field being filled: matches for what is typed, otherwise recent stations, the nearest one and the lines. `half`: characters are still being composed. */
  const options = (fresh = false, half = false) => {
    if (!filling) return;
    const k = filling,
      raw = box[k].value;
    if (raw.trim() && !(fresh && ask[k])) {
      const hits = seek(app, raw, 9),
        sig = hits.length ? sameHits(hits) : raw;
      if (picker.dataset.hits === sig || (!hits.length && half && picker.dataset.hits)) return;
      picker.dataset.hits = sig;
      picker.replaceChildren(
        hits.length
          ? h('div.matches', {}, ...hitRows(app, hits, take))
          : h(
              'p.empty',
              {},
              `找不到「${raw.trim()}」。可以輸入站名的一部分或注音（ㄊㄅ 就是臺北），或從下面的路線挑。`,
            ),
        ...(hits.length ? [] : lines()),
      );
      return;
    }
    delete picker.dataset.hits;
    const recent = [...new Set(past().flat())].filter((c) => known(c) && c !== ask[k === 'a' ? 'b' : 'a']).slice(0, 8);
    picker.replaceChildren(
      phone()
        ? h(
            'button.second',
            {
              type: 'button',
              onclick: () => {
                (document.activeElement as HTMLElement | null)?.blur();
                app.sheet(0);
                app.toast(`點地圖上的車站，當作${k === 'a' ? '起站' : '到站'}`);
              },
            },
            '在地圖上點選',
          )
        : h('p.hint', {}, `點地圖上的車站，就會填進${k === 'a' ? '起站' : '到站'}。`),
      h(
        'button.second',
        { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: nearest },
        '用我的位置找最近的車站',
      ),
      recent.length ? h('h3', {}, '最近用過') : '',
      recent.length ? h('div.chips', {}, ...recent.map(chip)) : '',
      ...lines(),
    );
  };
  const lines = (): HTMLElement[] => {
    const all = data.net.data.lines,
      other = ask[filling === 'a' ? 'b' : 'a'],
      now =
        all.find((l) => l.name === ask.line) ?? all.find((l) => other && l.stops.some(([c]) => c === other)) ?? all[0],
      sel = h(
        'select',
        {
          'aria-label': '路線',
          onchange: () => {
            ask.line = sel.value;
            options(true);
          },
        },
        ...all.map((l) => h('option', { value: l.name, selected: l === now }, l.name)),
      );
    return [
      h('h3', {}, '從路線挑'),
      sel,
      h(
        'div.chips',
        {},
        ...now.stops
          .map(([c]) => c)
          .filter(known)
          .map(chip),
      ),
    ];
  };
  const nearest = () => {
    if (!navigator.geolocation) {
      app.toast('這個瀏覽器不提供位置');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords: p }) => {
        const d = (s: (typeof names)[number]) =>
            Math.hypot((s.p[0] - p.longitude) * Math.cos((p.latitude * Math.PI) / 180), s.p[1] - p.latitude) * 111.3,
          s = [...names].sort((x, y) => d(x) - d(y))[0];
        if (d(s) > 60) app.toast('你的位置附近沒有臺鐵車站');
        else {
          app.toast(`最近的是${s.n}站，約 ${d(s).toFixed(1)} 公里`);
          take(s.c);
        }
      },
      () => app.toast('沒有取得位置。可以直接輸入站名，或點地圖上的車站。'),
      { timeout: 8000, maximumAge: 120000 },
    );
  };

  // --- when, and which trains
  const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
    day = h('input', { type: 'date', 'aria-label': '日期', min: iso(data.dates[0]), max: iso(data.dates.at(-1)!) }),
    time = h('input', { type: 'time', 'aria-label': '時刻' }),
    when = h('div.row.when', {}, day, time);
  const moved = () => {
    const d = day.value.replaceAll('-', '');
    if (data.has(d)) ask.date = d;
    else day.value = iso(ask.date);
    if (time.value) ask.sec = +time.value.slice(0, 2) * 3600 + +time.value.slice(3, 5) * 60;
    limit = 6;
    void find();
  };
  day.addEventListener('change', moved);
  time.addEventListener('change', moved);
  const modes = new Map<Mode, HTMLButtonElement>(),
    back = () => ask.mode === 'arr' || ask.mode === 'last',
    timed = () => ask.mode === 'dep' || ask.mode === 'arr';
  const setMode = (m: Mode, keep = false) => {
    if (m !== 'now' && !keep && ask.mode === 'now') {
      ask.date = app.clock.date;
      ask.sec = Math.floor(app.clock.sec / 300) * 300;
    }
    ask.mode = m;
    for (const [k, x] of modes) x.setAttribute('aria-pressed', String(k === m));
    when.hidden = m === 'now';
    time.hidden = !timed();
    if (m !== 'now') {
      day.value = iso(ask.date);
      time.value = hms(ask.sec);
    }
  };
  for (const [m, t, title] of [
    ['now', '現在', '現在出發'],
    ['dep', '出發', '指定出發時刻'],
    ['arr', '抵達', '指定抵達時刻'],
    ['first', '首班', '當天的首班車'],
    ['last', '末班', '當天的末班車'],
  ] as const)
    modes.set(
      m,
      h(
        'button',
        {
          type: 'button',
          title,
          'aria-label': title,
          onclick: () => {
            setMode(m);
            limit = 6;
            void find();
          },
        },
        t,
      ),
    );
  const direct = h(
      'button.chip.flag',
      { type: 'button', 'aria-pressed': String(ask.direct), onclick: () => only(!ask.direct) },
      '只看直達',
    ),
    only = (on: boolean) => {
      ask.direct = on;
      direct.setAttribute('aria-pressed', String(on));
      limit = 6;
      void find();
    };
  const pays = new Map<Pay, HTMLButtonElement>(),
    payBy = (p: Pay) => {
      ask.pay = p;
      try {
        localStorage.setItem(PAY, p);
      } catch {
        /* private mode */
      }
      for (const [k, x] of pays) x.setAttribute('aria-pressed', String(k === p));
      limit = 6;
      void find();
    };
  for (const [p, t] of [
    ['ticket', '車票'],
    ['card', '電子票證'],
  ] as const)
    pays.set(p, h('button', { type: 'button', 'aria-pressed': String(ask.pay === p), onclick: () => payBy(p) }, t));
  setup.append(
    h('div.tabs', { role: 'group', 'aria-label': '什麼時候' }, ...modes.values()),
    when,
    h('div.filters', {}, h('div.tabs.pay', { role: 'group', 'aria-label': '怎麼付' }, ...pays.values()), direct),
  );

  // --- the answer
  let stops = ''; // what was cancelled or closed when the list was made
  const find = async (fit = false) => {
    const me = ++turn;
    show();
    if (!ask.a || !ask.b) {
      app.route(null);
      const list = past().filter(([x, y]) => known(x) && known(y));
      out.replaceChildren(
        list.length ? h('h3', {}, '最近查過') : h('p.empty', {}, '選好起站和到站，就會列出接下來的班次。'),
        ...list.map(([x, y]) =>
          h(
            'button.again',
            {
              type: 'button',
              onclick: () => {
                ask.a = x;
                ask.b = y;
                void find(true);
              },
            },
            h('b', {}, app.name(x)),
            '到',
            h('b', {}, app.name(y)),
          ),
        ),
      );
      return;
    }
    if (ask.mode === 'now') {
      ask.date = app.clock.date;
      ask.sec = app.clock.sec;
    }
    const { a, b, mode, date } = ask,
      arr = back(),
      by = mode === 'first' ? NIGHT : mode === 'last' ? 86400 + NIGHT : ask.sec,
      from = mode === 'last' ? NIGHT : mode === 'arr' ? by - 12 * 3600 : by;
    at = { date, from: by };
    stops = app.control.stopsKey();
    const rules = await loadRules(),
      byCard = ask.pay === 'card' && !!rules,
      late = by > 64800 && data.has(shift(date, 1)),
      days: [string, number][] = [
        [shift(date, -1), -86400],
        [date, 0],
        ...(late ? [[shift(date, 1), 86400] as [string, number]] : []),
      ];
    const all = days
      .flatMap(([d, add]) =>
        data
          .day(d)
          .filter((r) => add >= 0 || r.train.end + add > from)
          .map((run) => ({ run, add })),
      )
      .filter(({ run }) => !notSold(run) && (!byCard || noCard(app, run) === ''));
    // trains a current notice stops are not suggested
    const off = all
        .filter(
          ({ run, add }) =>
            app.control.cancelled(run) &&
            run.train.end + add > from &&
            ((i, j) => i >= 0 && j > i && run.train.calls[i].dep + add >= from)(
              run.train.calls.findIndex((c) => !c.pass && c.c === a),
              run.train.calls.findIndex((c) => !c.pass && c.c === b),
            ),
        )
        .map(({ run }) => run.train.no),
      runs = all.filter(({ run }) => !app.control.cancelled(run));
    // a train that ends early is only offered for the part it still runs
    const short = runs.flatMap(({ run }) => {
        const k = app.control.doubts(run)[0] ?? app.control.cutAt(run);
        return k > 0 ? [{ run, k }] : [];
      }),
      ends = new Map(short.map((x) => [x.run.key, x.k])),
      begins = new Map(
        runs.flatMap(({ run }) => {
          const k = app.control.fromAt(run);
          return k > 0 ? [[run.key, k] as const] : [];
        }),
      );
    const callsOf = (run: Run) => {
      const k = begins.get(run.key) ?? 0,
        l = run.train.calls.slice(0, ends.get(run.key) ?? Infinity);
      return k ? l.map((c, i) => (i < k ? { ...c, pass: true } : c)) : l;
    }; // the same places in the list, but nobody gets on before it begins
    const search = (keep: number[]) =>
      trips(
        keep.map((x) => {
          const { run, add } = runs[x];
          return {
            t: ends.has(run.key) || begins.has(run.key) ? { ...run.train, calls: callsOf(run) } : run.train,
            add,
          };
        }),
        a,
        b,
        from,
      )
        .filter(
          (g) =>
            (!ask.direct || g.rides.length === 1) &&
            (!arr || g.arr <= by) &&
            !g.rides.some(
              (r, k) => k && Math.floor((g.rides[k - 1].arr - NIGHT) / 86400) !== Math.floor((r.dep - NIGHT) / 86400),
            ) /* nobody waits at a station overnight */,
        )
        .map((g) => ({ ...g, rides: g.rides.map((r) => ({ ...r, x: keep[r.x] })) }));
    const every = runs.map((_, x) => x),
      found = search(every),
      id = (g: Journey) => g.rides.map((r) => `${r.x}:${r.i}-${r.j}`).join();
    // slower trains by themselves: a way that a faster train beats on time can still be the cheapest
    const have = new Set(found.map(id)),
      slower = [1, 2]
        .flatMap((n) => {
          const keep = every.filter((x) => (grade(app, runs[x].run) ?? 0) >= n);
          return keep.length && keep.length < every.length ? search(keep) : [];
        })
        .filter((g) => !have.has(id(g)) && have.add(id(g)));
    const gone = (run: Run, i: number) => {
      const l = app.liveState?.trains[run.train.no],
        p = l ? run.train.calls.findIndex((c) => c.c === l.station) : -1;
      return p > i || (p === i && l!.status === 2);
    };
    // a late train that should have left already can still be caught
    if (mode === 'now' && app.clock.live)
      runs.forEach(({ run, add }, x) => {
        const late = app.control.reported(run) ? app.control.lateMinutes(run) * 60 : 0;
        if (late < 60) return;
        const calls = callsOf(run),
          i = calls.findIndex((c) => !c.pass && c.c === a),
          j = calls.findIndex((c, n) => n > i && !c.pass && c.c === b);
        if (i < 0 || j < 0) return;
        const dep = calls[i].dep + add,
          arr = calls[j].arr + add;
        if (dep < from && dep + late >= from && !gone(run, i))
          found.unshift({ rides: [{ x, i, j, dep, arr }], dep, arr });
      });
    const some = (l: Journey[], n: number) => (arr ? [...l].sort((p, q) => q.dep - p.dep) : l).slice(0, n),
      extra = new Set(some(slower, 24));
    const priced = await Promise.all(
      [...some(found, 40), ...extra].map(async (g) => {
        const parts = g.rides.map((r) => ({ run: runs[r.x].run, i: r.i, j: r.j })),
          [ticket, card] = await Promise.all([ticketPrice(app, parts), cardPrice(app, parts)]);
        return {
          g,
          parts,
          runs: parts.map((p) => p.run),
          ticket,
          card,
          price: (byCard ? card : ticket)?.price ?? null,
          about: byCard && !!card?.about,
        } satisfies Found;
      }),
    );
    const list: Found[] = priced.filter(
      (x) =>
        !extra.has(x.g) ||
        (x.price !== null &&
          !priced.some(
            (o) =>
              o !== x &&
              o.price !== null &&
              o.g.dep >= x.g.dep &&
              o.g.arr <= x.g.arr &&
              o.g.rides.length <= x.g.rides.length &&
              (o.price < x.price! || (o.price === x.price && !extra.has(o.g))),
          )),
    );
    if (me !== turn) return; // a newer search has started
    const due = (x: Found) => {
        const r = x.runs.at(-1)!;
        return x.g.arr + (data.liveOn && app.control.reported(r) ? app.control.lateAt(r, x.g.rides.at(-1)!.j) : 0);
      },
      soon = (p: Found, q: Found) =>
        arr ? q.g.dep - p.g.dep || p.g.arr - q.g.arr : due(p) - due(q) || q.g.dep - p.g.dep,
      len = (x: Found) => x.g.arr - x.g.dep;
    list.sort(
      (p, q) =>
        (ask.sort === 'change'
          ? p.g.rides.length - q.g.rides.length
          : ask.sort === 'price'
            ? (p.price ?? 1e9) - (q.price ?? 1e9)
            : 0) || soon(p, q),
    );
    const tell: (Node | string)[] = [],
      shut = app.control.incidents
        .stretches()
        .filter((x) => x.blocked)
        .map((x) => `${app.name(x.stations[0])}–${app.name(x.stations.at(-1)!)}`);
    const cut = short.filter(({ run, k }) => {
      const { calls } = run.train,
        i = calls.findIndex((c) => c.c === a),
        j = calls.findIndex((c) => c.c === b);
      return i >= 0 && j > i && j >= k && calls[i].dep >= from;
    });
    if (cut.length)
      tell.push(
        `${cut
          .slice(0, 4)
          .map(
            ({ run, k }) =>
              `${run.train.no} 次從${app.name(run.train.calls[k].c)}起${app.control.doubts(run).length ? '可能' : ''}取消`,
          )
          .join('、')}，沒有列入。`,
      );
    const later = runs.filter(({ run, add }) => {
      const k = begins.get(run.key),
        { calls } = run.train,
        i = calls.findIndex((c) => c.c === a),
        j = calls.findIndex((c) => c.c === b);
      return k && i >= 0 && j > i && i < k && calls[i].dep + add >= from;
    });
    if (later.length)
      tell.push(
        `${later
          .slice(0, 4)
          .map(({ run }) => `${run.train.no} 次今天從${app.name(run.train.calls[begins.get(run.key)!].c)}才開始行駛`)
          .join('、')}，沒有列入。`,
      );
    if (off.length)
      tell.push(
        `依臺鐵公告或車站看板停駛的 ${off.slice(0, 6).join('、')}${off.length > 6 ? ` 等 ${off.length} 班` : ' 次'}沒有列入。`,
      );
    if (shut.length)
      tell.push(`目前 ${[...new Set(shut)].join('、')} 路線不通，會經過的班次已標出；時刻以臺鐵公布為準。`);
    if (ask.pay === 'card' && !rules) tell.push('電子票證規定沒有載入，先列出全部班次與車票票價。');
    const asked =
      mode === 'now'
        ? `${app.clock.live ? '現在' : '時間軸上的'} ${shortDate(date)} ${hms(by)} 以後`
        : mode === 'first'
          ? `${shortDate(date)}，從首班車起`
          : mode === 'last'
            ? `${shortDate(date)}，從末班車往前`
            : `${shortDate(date)} ${hms(by)} ${mode === 'dep' ? '以後出發' : '以前抵達'}`;
    const move = (n: number) => {
      let d = date,
        t = by + n * 3600;
      if (t < 0 && data.has(shift(d, -1))) {
        d = shift(d, -1);
        t += 86400;
      }
      if (t >= 86400 && data.has(shift(d, 1))) {
        d = shift(d, 1);
        t -= 86400;
      }
      ask.date = d;
      ask.sec = Math.max(0, Math.min(86399, t));
      setMode(mode === 'arr' ? 'arr' : 'dep', true);
      limit = 6;
      void find();
    };
    const head = h(
      'div.list-head',
      {},
      h('span', {}, asked),
      mode === 'first' || mode === 'last'
        ? ''
        : h(
            'span.hours',
            {},
            h('button.link', { type: 'button', onclick: () => move(-1) }, '早一小時'),
            h('button.link', { type: 'button', onclick: () => move(1) }, '晚一小時'),
          ),
    );
    const key = (x: Found) => x.g.rides.map((r, i) => `${x.runs[i].key}:${r.i}`).join(),
      shown = list.slice(0, limit),
      t0 = Math.min(...shown.map((x) => x.g.dep)),
      t1 = Math.max(...shown.map((x) => x.g.arr));
    const many = list.length > 1,
      first = [...list].sort(soon)[0],
      quick = [...list].sort((p, q) => len(p) - len(q) || soon(p, q))[0],
      cheap = Math.min(...list.map((x) => x.price ?? 1e9)),
      dear = Math.max(...list.map((x) => x.price ?? 0)),
      few = Math.min(...list.map((x) => x.g.rides.length)),
      thrift = [...list].sort((p, q) => (p.price ?? 1e9) - (q.price ?? 1e9) || soon(p, q))[0],
      ease = [...list].sort((p, q) => p.g.rides.length - q.g.rides.length || soon(p, q))[0],
      most = Math.max(...list.map((x) => x.g.rides.length));
    // the last way there before the night
    const end = by < NIGHT ? NIGHT : 86400 + NIGHT,
      last = mode === 'arr' ? -1 : Math.max(-1, ...found.filter((g) => g.dep < end && g.arr <= end).map((g) => g.dep));
    const sorts: [Sort, keyof typeof SEALS, string][] = [
      ['soon', arr ? 'late' : 'soon', first ? `${hms(arr ? first.g.dep : first.g.arr)} ${arr ? '開' : '到'}` : ''],
      [
        'price',
        'price',
        cheap < 1e9 ? `${list.some((x) => x.price === cheap && !x.about) ? '' : '約 '}${cheap} 元` : '未列',
      ],
      ['change', 'change', few === 1 ? '直達' : `轉乘 ${few - 1} 次`],
    ];
    const best = !many
      ? ''
      : h(
          'div.best',
          { role: 'group', 'aria-label': '排序' },
          ...sorts.map(([s, k, v]) =>
            h(
              'button',
              {
                type: 'button',
                'aria-pressed': String(ask.sort === s),
                onclick: () => {
                  ask.sort = s;
                  limit = 6;
                  opened = '';
                  void find();
                },
              },
              h('b', { 'aria-hidden': 'true', lang: s === 'change' ? 'ja' : 'zh-Hant' }, SEALS[k][0]),
              h('span', {}, h('small', {}, SEALS[k][1]), h('strong', {}, v)),
            ),
          ),
        );
    const items = shown.map((x) =>
      journey(x, {
        t0,
        t1,
        sort: ask.sort,
        seals: many
          ? [
              x === first ? (arr ? 'late' : 'soon') : '',
              x === thrift && cheap < dear ? 'price' : '',
              x === ease && few < most ? 'change' : '',
            ].filter((k): k is keyof typeof SEALS => !!k)
          : [],
        marks: [many && len(x) === len(quick) ? '最快' : '', x.g.dep === last ? '末班' : ''].filter(Boolean),
        open: opened === key(x),
        toggle: (on) => {
          opened = on ? key(x) : '';
          app.route(x.parts);
        },
        see: () => {
          app.sheet(1);
          setTimeout(() => app.route(x.parts, true), phone() ? 240 : 0);
        },
        date,
      }),
    );
    // the shortest ride may be hours away, further down than anyone scrolls
    const far =
      many && !shown.some((x) => len(x) === len(quick))
        ? h(
            'button.far',
            {
              type: 'button',
              onclick: async () => {
                opened = key(quick);
                limit = list.indexOf(quick) + 1;
                await find();
                out.querySelector('.trip-main[aria-expanded=true]')?.scrollIntoView({ block: 'nearest' });
              },
            },
            `車程最短的是 ${hms(quick.g.dep)} 開，${span(len(quick))}`,
          )
        : '';
    const none = [
      ask.direct ? h('button.second', { type: 'button', onclick: () => only(false) }, '也看要轉乘的') : '',
      byCard ? h('button.second', { type: 'button', onclick: () => payBy('ticket') }, '改看車票') : '',
    ];
    out.replaceChildren(
      ...(tell.length ? [h('p.banner.alert', {}, ...tell)] : []),
      head,
      best,
      items.length
        ? h('ol', {}, ...items)
        : h(
            'div.empty',
            {},
            h(
              'p',
              {},
              ask.direct || byCard
                ? `${shortDate(date)} 這段時間沒有${byCard ? '能用電子票證搭' : ''}${ask.direct ? '的直達車' : '的班次'}。`
                : `${shortDate(date)} 這段時間到不了，或要轉乘四次以上。換個時間或日期試試。`,
            ),
            ...none,
          ),
      far,
      list.length > limit
        ? h(
            'button.second.more',
            {
              type: 'button',
              onclick: () => {
                limit += 8;
                void find();
              },
            },
            `再看 ${Math.min(8, list.length - limit)} 個`,
          )
        : '',
    );
    const top = shown.find((x) => opened === key(x)) ?? shown[0];
    app.route(top ? top.parts : null, fit);
    if (fit) remember(a, b);
  };

  /** One way to get there: times, a bar on the axis all results share, and the details when opened. */
  const journey = (
    x: Found,
    o: {
      t0: number;
      t1: number;
      sort: Sort;
      seals: (keyof typeof SEALS)[];
      marks: string[];
      open: boolean;
      toggle: (on: boolean) => void;
      see: () => void;
      date: string;
    },
  ) => {
    const { g } = x,
      n = g.rides.length - 1,
      pct = (t: number) => ((t - o.t0) / Math.max(1, o.t1 - o.t0)) * 100,
      over = (t: number) =>
        t >= 86400 ? h('sup', { title: '隔天' }, '隔天') : t < 0 ? h('sup', { title: '前一天' }, '前一天') : '';
    const lateness = (i: number, at = g.rides[i].i) =>
        app.data.liveOn && app.control.reported(x.runs[i]) ? Math.round(app.control.lateAt(x.runs[i], at) / 60) : null,
      cut = g.rides.some((r, i) => app.control.incidents.crossing(x.runs[i], r.i, r.j)?.blocked),
      d0 = lateness(0),
      lost = app.data.liveOn ? app.control.openAt(x.runs[0], g.rides[0].i) : '',
      tight = g.rides.some(
        (r, i) =>
          i > 0 &&
          (r.dep - g.rides[i - 1].arr) / 60 - (lateness(i - 1, g.rides[i - 1].j) ?? 0) + (lateness(i) ?? 0) < 3,
      );
    const left = Math.floor((g.dep + (d0 ?? 0) * 60 - app.clock.sec) / 60),
      wait =
        ask.mode === 'now' && app.clock.live && o.date === app.clock.date && left >= 0 && left <= 60 && !cut && !lost
          ? h('span.soon', {}, left < 1 ? '馬上開車' : `${left} 分後開`)
          : '';
    const more = h('div.trip-more', { hidden: !o.open }),
      fill = () => {
        if (!more.childElementCount) more.append(...details());
      };
    const yen = (p: number, about = false) => `${about ? '約 ' : ''}${p} 元`,
      barred = x.runs.filter((r) => noCard(app, r));
    const fees = () =>
      h(
        'dl.fees',
        {},
        h('dt', {}, '車票'),
        h(
          'dd',
          {},
          x.ticket ? yen(x.ticket.price) : '票價未列',
          n && x.ticket ? h('small', {}, x.ticket.count > 1 ? `${x.ticket.count} 張票合計` : '一張票搭到底') : '',
        ),
        h('dt', {}, '電子票證'),
        h(
          'dd',
          {},
          x.card ? yen(x.card.price, x.card.about) : barred.length ? '不能用' : '票價未列',
          h(
            'small',
            {},
            x.card
              ? x.card.about
                ? '進站到出站一起算，混搭自強號是推估'
                : n
                  ? '進站到出站一起算'
                  : ''
              : barred.map((r) => `${r.train.no} 次是${noCard(app, r)}`).join('、'),
          ),
        ),
      );
    /** Where to walk when changing: from which platform to which. */
    const across = (i: number) => {
      const p = app.data.platform(x.runs[i - 1], g.rides[i - 1].j),
        q = app.data.platform(x.runs[i], g.rides[i].i);
      return !p || !q || !/月台$/.test(p.text) || !/月台$/.test(q.text)
        ? ''
        : p.text === q.text
          ? `，都在${p.text}`
          : `，${p.text}走到${q.text}`;
    };
    const copy = async () => {
      const link = `${location.origin}${location.pathname}#trip=${x.parts[0].run.train.calls[g.rides[0].i].c}-${x.runs.at(-1)!.train.calls[g.rides.at(-1)!.j].c}-dep-${o.date}-${hms(Math.max(0, g.dep)).replace(':', '')}`,
        text = [
          `${shortDate(o.date)} ${app.name(ask.a)}到${app.name(ask.b)}`,
          ...g.rides.map((r, i) => {
            const c = x.runs[i].train.calls;
            return `${hms(r.dep)} ${app.name(c[r.i].c)}　${hms(r.arr)} ${app.name(c[r.j].c)}　${x.runs[i].train.no} 次 ${kindName(x.runs[i])}`;
          }),
          `${ask.pay === 'card' && x.card ? '電子票證' : '車票'} ${x.price === null ? '票價未列' : yen(x.price, x.about)}`,
          link,
        ].join('\n');
      try {
        if (phone() && navigator.share) await navigator.share({ text });
        else {
          await navigator.clipboard.writeText(text);
          app.toast('已複製行程');
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') app.toast('這個瀏覽器不能複製');
      }
    };
    const details = () => [
      fees(),
      ...g.rides.flatMap((r, i) => [
        ...(i
          ? [
              h(
                'p.change',
                {},
                `在${app.name(x.runs[i].train.calls[r.i].c)}換車，有 ${Math.round((r.dep - g.rides[i - 1].arr) / 60)} 分鐘${across(i)}`,
              ),
            ]
          : []),
        ride(x.runs[i], r, lateness(i)),
      ]),
      h(
        'div.actions',
        {},
        h('button.second', { type: 'button', onclick: o.see }, '看整段路線'),
        h(
          'button.second',
          { type: 'button', onclick: () => void copy() },
          phone() && 'share' in navigator ? '分享行程' : '複製行程',
        ),
      ),
    ];
    const main: HTMLButtonElement = h(
      'button.trip-main',
      {
        type: 'button',
        'aria-expanded': String(o.open),
        onclick: () => {
          const on = more.hidden !== false;
          for (const li of out.querySelectorAll('.trip-more:not([hidden])')) {
            (li as HTMLElement).hidden = true;
            li.previousElementSibling?.setAttribute('aria-expanded', 'false');
          }
          more.hidden = !on;
          main.setAttribute('aria-expanded', String(on));
          if (on) {
            fill();
            main.parentElement!.scrollIntoView({ block: 'nearest' });
          }
          o.toggle(on);
        },
      },
      h(
        'span.trip-head',
        {},
        h('b.t', {}, hms(g.dep), over(g.dep)),
        h('span.dash', {}),
        h('b.t', {}, hms(g.arr), over(g.arr)),
        h('span.price', {}, x.price === null ? '票價未列' : yen(x.price, x.about)),
      ),
      h(
        'span.trip-sub',
        {},
        o.seals.length
          ? h('span.seals', {}, ...o.seals.map((k) => seal(k, (k === 'late' ? 'soon' : k) === o.sort)))
          : '',
        h('span', {}, `${span(g.arr - g.dep)}，${n ? `轉乘 ${n} 次` : '直達'}`),
        wait,
        ...o.marks.map((m) => h('em', {}, m)),
        cut
          ? h('span.sev.stop', {}, '路線中斷')
          : lost && lost !== '前方不通'
            ? h('span.late', {}, `${OPEN[lost] ?? lost}，開車時間未定`)
            : d0 !== null && d0 >= 1
              ? h('span.late', {}, `目前晚 ${d0} 分，約 ${hms(g.dep + d0 * 60)} 開`)
              : '',
        tight && !cut ? h('span.late', {}, '可能接不上') : '',
      ),
      h(
        'span.axis',
        { 'aria-hidden': 'true' },
        ...g.rides.map((r, i) =>
          h(
            'span.leg',
            {
              style: `left:${pct(r.dep)}%;width:${Math.max(1.5, pct(r.arr) - pct(r.dep))}%;background:var(--k-${x.runs[i].kind})`,
            },
            pct(r.arr) - pct(r.dep) > x.runs[i].train.no.length * 2.4 + 2 ? h('b', {}, x.runs[i].train.no) : '',
          ),
        ),
      ),
    );
    if (o.open) fill();
    return h(
      'li',
      {
        onmouseenter: () => {
          if (!filling && matchMedia('(hover: hover)').matches) app.route(x.parts);
        },
      },
      main,
      more,
    );
  };
  const kindName = (run: Run) =>
    data.rolling.of(run).src === 'official'
      ? data.rolling.sets[data.rolling.of(run).id].name
      : data.typeName(run.train.cls).replace(/\(.*\)/, '');
  const lostAt = (run: Run, i: number) => {
    const w = data.liveOn ? app.control.openAt(run, i) : '';
    return w && w !== '前方不通' ? (OPEN[w] ?? w) : '';
  };
  const ride = (run: Run, r: Ride, late: number | null) => {
    const { calls } = run.train,
      ev = data.events(run.date),
      cut = app.control.incidents.crossing(run, r.i, r.j),
      passed = (ev.of.get(run.train.no) ?? []).filter(
        (e) => e.kind === 'overtake' && ev.runs[e.wait].key === run.key && e.wi >= r.i && e.wi < r.j,
      ),
      bar = noCard(app, run),
      between = calls.slice(r.i + 1, r.j).filter((c) => !c.pass),
      end = (i: number, t: number) =>
        h(
          'div.end',
          {},
          h('b.t', {}, hms(t)),
          h('b', {}, app.name(calls[i].c)),
          h('span.extra', {}, ...callExtras.slice(0, 1).map((f) => f(app, run, calls[i], i))),
        );
    return h(
      'div.ride',
      { style: `--k:var(--k-${run.kind})` },
      end(r.i, r.dep),
      h(
        'div.ride-mid',
        {},
        h(
          'button.ride-no',
          { type: 'button', title: '打開這班車', onclick: () => app.selectRun(run, { fly: true }) },
          iconSvg(run.kind, 16),
          h('b.no', {}, run.train.no),
          h('span', {}, kindName(run)),
        ),
        cut
          ? h(
              'p',
              {},
              h(`span.sev.${cut.blocked ? 'stop' : 'heavy'}`, {}, cut.blocked ? '路線中斷' : '受影響'),
              ` 會經過${app.name(cut.stations[0])}–${app.name(cut.stations.at(-1)!)}，${cut.blocked ? `目前路線不通${typeof cut.alert.expect === 'number' ? `，公告預計 ${hms(((cut.alert.expect - msOf(at.date, 0)) / 1000 + 86400 * 2) % 86400)} 恢復` : ''}，可能無法照時刻表抵達` : '公告指出這段有狀況，可能延誤'}`,
            )
          : '',
        lostAt(run, r.i)
          ? h('p', {}, h('span.late', {}, `${lostAt(run, r.i)}，時間未定`))
          : late !== null
            ? h('p', {}, late >= 1 ? h('span.late', {}, `目前晚 ${late} 分`) : h('span.ok', {}, '目前準點'))
            : '',
        h(
          'p',
          {},
          passed.length
            ? `在${passed.map((e) => `${app.name(e.c)}讓 ${ev.runs[e.go].train.no} 次`).join('、')}。`
            : '不會被超車。',
          bar === null
            ? ''
            : bar
              ? `電子票證、TPASS 不能搭${ordinary(app, run) ? '' : `（${bar}）`}。`
              : `電子票證、TPASS 可以搭${(grade(app, run) ?? 9) < 2 ? '，不劃座' : ''}。`,
        ),
        between.length
          ? h(
              'details.between',
              {},
              h('summary', {}, `中途停 ${between.length} 站`),
              h('ol', {}, ...between.map((c) => h('li', {}, h('b.t', {}, hms(c.dep)), app.name(c.c)))),
            )
          : h('p', {}, '中途不停。'),
      ),
      end(r.j, r.arr),
    );
  };

  app.open(
    '乘車查詢',
    h(
      'form.trip',
      { onsubmit: (e: Event) => e.preventDefault() },
      h(
        'div.od',
        {},
        h('label.od-row', {}, h('span', {}, '從'), ia),
        h('label.od-row', {}, h('span', {}, '到'), ib),
        swap,
      ),
      picker,
      setup,
      out,
      source,
    ),
    {
      id: 'trip',
      tick: () => {
        if (ask.a && ask.b && stops !== app.control.stopsKey()) void find();
        else if (
          !filling &&
          ask.mode === 'now' &&
          ask.a &&
          ask.b &&
          (at.date !== app.clock.date || app.clock.sec < at.from - 1 || app.clock.sec > at.from + 60) &&
          !out.matches(':hover, :focus-within')
        )
          void find();
      },
    },
  );
  setMode(ask.mode, true);
  show();
  void find(typeof preset === 'string' || (!!preset && !!ask.a && !!ask.b));
  void loadRules().then((x) => {
    if (x)
      source.replaceChildren(
        h('p.note', {}, '票價是全票，換車預留 5 分鐘。班次依表定時刻計算，誤點另外標示。'),
        h(
          'details.how',
          {},
          h('summary', {}, '票價怎麼算'),
          h('p.note', {}, '車票取自臺鐵開放資料。接連搭區間車只要一張票，換到對號列車則分開計。'),
          h('p.note', {}, x.fare),
          h('p.note', {}, x.tpass),
          h(
            'p.note',
            {},
            `票價表每週自動更新${x.fares ? `，目前是 ${x.fares} 的版本` : ''}。${x.rates.unknown ? '臺鐵已調整票價，搭自強號超過 50 公里的電子票證金額算不準，所以先不顯示。' : ''}${Date.now() - Date.parse(x.checked) > 365 * 864e5 ? '哪些車能用電子票證的規定超過一年沒有重新查核，可能已經修改，請以臺鐵公告為準。' : ''}`,
          ),
          h('a', { href: x.url, target: '_blank', rel: 'noopener' }, `臺鐵電子票證規定（${x.checked} 查核）`),
        ),
      );
  });
  // with a mouse the next thing to do is type; on a touch screen leave the map in view
  if ((!ask.a || !ask.b) && matchMedia('(hover: hover)').matches) box[ask.a ? 'b' : 'a'].focus();
}

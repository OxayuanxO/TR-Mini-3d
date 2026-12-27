// 乘車查詢: which train arrives first, which way is cheapest or easiest, and what it costs by ticket or by card. The question takes two lines; the rest is the answer.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { shift, shortDate } from '../core/clock.ts';
import { isPhone } from '../core/frame.ts';
import { hms } from '../../../shared/model/engine.ts';
import { loadRules } from './ticket.ts';
import { ask, past, remember, SEALS, span, type Found, type Sort } from './trip/ask.ts';
import { ends } from './trip/ends.ts';
import { findTrips, type Answer } from './trip/find.ts';
import { journey } from './trip/journey.ts';
import { terms } from './trip/terms.ts';
export { tripHash } from './trip/ask.ts';

const FIRST = 6;
let opened = ''; // the result last looked into

/** `preset` is what the address says, or one end to start from. */
export function tripPanel(app: App, preset?: string | { a?: string; b?: string }) {
  const { data } = app,
    known = (c?: string) => !!c && !!data.net.stations.get(c) && !data.net.stations.get(c)!.signal;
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
    source = h('div.sources'),
    term = terms(app, () => {
      limit = FIRST;
      void find();
    }),
    od = ends(app, known, [term.el, out, source], () => {
      limit = FIRST;
      void find(true);
    });
  let limit = FIRST,
    turn = 0,
    at = { date: '', from: 0 },
    stops = ''; // what was cancelled or closed when the list was made

  /** Nothing asked yet: what was asked before. */
  const before = () => {
    const list = past().filter(([x, y]) => known(x) && known(y));
    app.route(null);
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
  };
  const find = async (fit = false) => {
    const me = ++turn;
    od.show();
    if (!ask.a || !ask.b) return before();
    if (ask.mode === 'now') {
      ask.date = app.clock.date;
      ask.sec = app.clock.sec;
    }
    const { a, b } = ask;
    stops = app.control.stopsKey();
    const x = await findTrips(app);
    if (me !== turn) return; // a newer search has started
    at = { date: x.date, from: x.by };
    term.say();
    answer(x, fit);
    if (fit) remember(a, b);
  };
  /** The same question some hours earlier or later. */
  const move = (x: Answer, n: number) => {
    let d = x.date,
      t = x.by + n * 3600;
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
    term.set(ask.mode === 'arr' ? 'arr' : 'dep', true);
    limit = FIRST;
    void find();
    out.scrollIntoView({ block: 'nearest' });
  };
  /** The three seals: what the best way by each of them gives, and a tap sorts by it. */
  const best = (list: Found[], first: Found, arr: boolean) => {
    const cheap = Math.min(...list.map((x) => x.price ?? 1e9)),
      few = Math.min(...list.map((x) => x.g.rides.length)),
      sorts: [Sort, keyof typeof SEALS, string][] = [
        ['soon', arr ? 'late' : 'soon', `${hms(arr ? first.g.dep : first.g.arr)} ${arr ? '開' : '到'}`],
        [
          'price',
          'price',
          cheap < 1e9 ? `${list.some((x) => x.price === cheap && !x.about) ? '' : '約 '}${cheap} 元` : '未列',
        ],
        ['change', 'change', few === 1 ? '直達' : `轉乘 ${few - 1} 次`],
      ];
    return h(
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
              limit = FIRST;
              opened = '';
              void find();
            },
          },
          h('b', { 'aria-hidden': 'true', lang: s === 'change' ? 'ja' : 'zh-Hant' }, SEALS[k][0]),
          h('span', {}, h('small', {}, SEALS[k][1]), h('strong', {}, v)),
        ),
      ),
    );
  };
  const answer = (x: Answer, fit: boolean) => {
    const { list, date, arr, byCard, soon } = x,
      key = (f: Found) => f.g.rides.map((r, i) => `${f.runs[i].key}:${r.i}`).join(),
      len = (f: Found) => f.g.arr - f.g.dep,
      top = (by: (p: Found, q: Found) => number) => [...list].sort((p, q) => by(p, q) || soon(p, q))[0],
      shown = list.slice(0, limit),
      t0 = Math.min(...shown.map((f) => f.g.dep)),
      t1 = Math.max(...shown.map((f) => f.g.arr)),
      many = list.length > 1,
      first = top(() => 0),
      quick = top((p, q) => len(p) - len(q)),
      thrift = top((p, q) => (p.price ?? 1e9) - (q.price ?? 1e9)),
      ease = top((p, q) => p.g.rides.length - q.g.rides.length),
      dear = Math.max(...list.map((f) => f.price ?? 0)),
      most = Math.max(...list.map((f) => f.g.rides.length));
    const items = shown.map((f) =>
      journey(app, f, {
        t0,
        t1,
        sort: ask.sort,
        seals: many
          ? [
              f === first ? (arr ? 'late' : 'soon') : '',
              f === thrift && (thrift.price ?? 1e9) < dear ? 'price' : '',
              f === ease && ease.g.rides.length < most ? 'change' : '',
            ].filter((k): k is keyof typeof SEALS => !!k)
          : [],
        marks: [many && len(f) === len(quick) ? '最快' : '', f.g.dep === x.last ? '末班' : ''].filter(Boolean),
        open: opened === key(f),
        toggle: (on) => {
          opened = on ? key(f) : '';
          app.route(f.parts);
        },
        see: () => {
          app.sheet(1);
          setTimeout(() => app.route(f.parts, true), isPhone() ? 240 : 0);
        },
        hover: () => {
          if (!od.busy) app.route(f.parts);
        },
        date,
      }),
    );
    // the shortest ride may be hours away, further down than anyone scrolls
    const far =
      many && !shown.some((f) => len(f) === len(quick))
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
    const none = () =>
      h(
        'div.empty',
        {},
        h(
          'p',
          {},
          ask.direct || byCard
            ? `${shortDate(date)} 這段時間沒有${byCard ? '能用電子票證搭' : ''}${ask.direct ? '的直達車' : '的班次'}。`
            : `${shortDate(date)} 這段時間到不了，或要轉乘四次以上。換個時間或日期試試。`,
        ),
        ask.direct ? h('button.second', { type: 'button', onclick: () => term.direct(false) }, '也看要轉乘的') : '',
        byCard ? h('button.second', { type: 'button', onclick: () => term.pay('ticket') }, '改看車票') : '',
      );
    out.replaceChildren(
      ...(x.tell.length ? [h('p.banner.alert', {}, ...x.tell)] : []),
      many ? best(list, first, arr) : '',
      items.length ? h('ol', {}, ...items) : none(),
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
      ask.mode === 'first' || ask.mode === 'last'
        ? ''
        : h(
            'div.hours',
            {},
            h('button.second', { type: 'button', onclick: () => move(x, -1) }, '早一小時'),
            h('button.second', { type: 'button', onclick: () => move(x, 1) }, '晚一小時'),
          ),
    );
    const now = shown.find((f) => opened === key(f)) ?? shown[0];
    app.route(now ? now.parts : null, fit);
  };

  app.open(
    '乘車查詢',
    h('form.trip', { onsubmit: (e: Event) => e.preventDefault() }, od.el, od.picker, term.el, out, source),
    {
      id: 'trip',
      tick: () => {
        if (!ask.a || !ask.b || od.busy) return;
        const { clock, control } = app;
        if (
          stops !== control.stopsKey() ||
          (ask.mode === 'now' &&
            (at.date !== clock.date || clock.sec < at.from - 1 || clock.sec > at.from + 60) &&
            !out.matches(':hover, :focus-within'))
        )
          void find();
      },
    },
  );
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
  if ((!ask.a || !ask.b) && matchMedia('(hover: hover)').matches) od.focus(ask.a ? 'b' : 'a');
}

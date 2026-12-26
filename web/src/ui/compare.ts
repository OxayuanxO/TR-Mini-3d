// 改點比較: what differs between the timetables of two days, always taken from the newest archive, as a list, on the map and on the diagram.
import { nowMs } from '../core/now.ts';
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { iconSvg } from '../map/macro.ts';
import { dateOf, msOf, shift, shortDate } from '../core/clock.ts';
import { seek } from '../core/seek.ts';
import { hms } from '../../../shared/model/engine.ts';
import { changeDates, diff, type Change, type Plain, type StopTime } from '../../../shared/compare.ts';
import type { Diagram } from './diagram.ts';

const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
export const route = (app: App, p: Plain) =>
  `${app.name(p.stops[0].c)} ${hms(p.stops[0].dep)}，${app.name(p.stops.at(-1)!.c)} ${hms(p.stops.at(-1)!.arr)}`;
const minutes = (s: number) => Math.round(Math.abs(s) / 6) / 10;
const later = (s: number) => `${s > 0 ? '晚' : '早'} ${minutes(s)} 分`;
/** The time that counts at a stop: arrival at the last one, departure elsewhere. */
const at = (s: StopTime, p: Plain) => (s === p.stops.at(-1) ? s.arr : s.dep);
export function describe(app: App, c: Change): string {
  const names = (l: string[]) => (l.length > 4 ? `${l.length} 站` : l.map((x) => app.name(x)).join('、')),
    out: string[] = [];
  if (c.kind !== 'changed') return route(app, (c.b ?? c.a)!);
  if (c.cls) out.push(`車種改為${app.data.typeName(c.b!.cls)}`);
  if (c.ends) out.push(`改為${app.name(c.b!.stops[0].c)}開到${app.name(c.b!.stops.at(-1)!.c)}`);
  if (c.plus!.length) out.push(`多停${names(c.plus!)}`);
  if (c.minus!.length) out.push(`不停${names(c.minus!)}`);
  if (c.shift)
    out.push(c.shift.uniform ? `全程${later(c.shift.max)}` : `${c.shift.stops} 站時刻不同，最多${later(c.shift.max)}`);
  return out.join('，') || '時刻相同，只有車廂服務標示不同';
}
/** Stop by stop, before and after. `all` also lists the stops that stay as they were. */
function table(app: App, c: Change, all: boolean): HTMLElement {
  const order = c.b!.stops.map((s) => s.c),
    a = new Map(c.a!.stops.map((s) => [s.c, s])),
    b = new Map(c.b!.stops.map((s) => [s.c, s]));
  c.a!.stops.forEach((s, i) => {
    if (!b.has(s.c)) {
      const prev = c.a!.stops[i - 1]?.c,
        k = prev ? order.indexOf(prev) + 1 : 0;
      order.splice(k, 0, s.c);
    }
  });
  const rows = order.map((x) => {
    const p = a.get(x),
      q = b.get(x),
      d = p && q ? at(q, c.b!) - at(p, c.a!) : null;
    return { x, p: p ? hms(at(p, c.a!)) : '不停', q: q ? hms(at(q, c.b!)) : '不停', d, same: d === 0 };
  });
  return h(
    'table.diff',
    {},
    h(
      'thead',
      {},
      h('tr', {}, ...['車站', shortDate(A), shortDate(B), '差別'].map((t) => h('th', { scope: 'col' }, t))),
    ),
    h(
      'tbody',
      {},
      ...rows
        .filter((r) => all || !r.same)
        .map((r) =>
          h(
            r.same ? 'tr' : 'tr.differs',
            {},
            h('td', {}, app.name(r.x)),
            h('td.t', {}, r.p),
            h('td.t', {}, r.q),
            h(
              `td.gap.${r.d === null ? 'stop' : r.d > 0 ? 'later' : r.d < 0 ? 'sooner' : 'none'}`,
              {},
              r.d === null ? (r.p === '不停' ? '多停' : '不停了') : r.d ? later(r.d) : '',
            ),
          ),
        ),
    ),
  );
}
type Sort = 'time' | 'much' | 'no';
let A = '',
  B = '',
  show: Change['kind'] = 'changed',
  sort: Sort = 'time',
  query = '';
export const compareHash = () => (A && B ? `${A}-${B}` : '');
export function comparePanel(app: App, diagram: Diagram, from?: string, to?: string) {
  const { data } = app,
    today = app.clock.date,
    moves = changeDates(data.versions, shift)
      .filter((m) => m.to >= today)
      .slice(0, 3)
      .map((m) => ({
        ...m,
        n: diff(data.patterns, data.versions[m.from].at(-1)!, data.versions[m.to].at(-1)!).length,
      }));
  if (from && to && data.has(from) && data.has(to)) {
    A = from;
    B = to;
  } else if (!A) {
    const next = [...moves].sort((x, y) => y.n - x.n)[0];
    A = next?.from ?? today;
    B = next?.to ?? (data.has(shift(A, 7)) ? shift(A, 7) : data.dates.at(-1)!);
  }
  const sum = h('p.sum', {}),
    tabs = h('div.tabs', { role: 'group', 'aria-label': '變動種類' }),
    list = h('div.changes'),
    quick = h('div.picks', {}),
    ghost = h('button.second', { type: 'button', 'aria-pressed': 'false' }, '地圖上畫出舊時刻的車'),
    overlay = h('button.second', { type: 'button', 'aria-pressed': 'false' }, '運行圖上疊舊的線');
  const pick = (get: () => string, set: (d: string) => void, label: string) => {
    const el = h('input', {
      type: 'date',
      min: iso(data.dates[0]),
      max: iso(data.dates.at(-1)!),
      'aria-label': label,
      onchange: () => {
        const d = el.value.replaceAll('-', '');
        if (data.has(d)) {
          set(d);
          if (A > B) [A, B] = [B, A];
          fill();
        } else {
          el.value = iso(get());
          app.toast('這天沒有時刻表資料');
        }
      },
    });
    return el;
  };
  const ia = pick(
      () => A,
      (d) => {
        A = d;
      },
      '先前的日期',
    ),
    ib = pick(
      () => B,
      (d) => {
        B = d;
      },
      '之後的日期',
    );
  const find = h('input', {
      type: 'search',
      placeholder: '車次或站名',
      'aria-label': '只看這個車次或車站',
      value: query,
      oninput: () => {
        query = find.value;
        lines();
      },
    }),
    order = h(
      'select',
      {
        'aria-label': '排序',
        onchange: () => {
          sort = order.value as Sort;
          lines();
        },
      },
      ...(
        [
          ['time', '依發車時間'],
          ['much', '變動大的先'],
          ['no', '依車次'],
        ] as const
      ).map(([v, t]) => h('option', { value: v, selected: sort === v }, t)),
    );
  let changes: Change[] = [];
  const run = (d: string, no: string): Run | undefined => data.day(d).find((r) => r.train.no === no);
  const apply = () => {
    const on = overlay.getAttribute('aria-pressed') === 'true',
      gh = ghost.getAttribute('aria-pressed') === 'true',
      differs = new Set(changes.map((c) => c.no)),
      old = data.day(A).filter((r) => differs.has(r.train.no));
    if ((on || gh) && app.clock.date !== B) app.clock.set(msOf(B, app.clock.sec));
    diagram.setOverlay(on ? { label: `${shortDate(A)}（灰虛線）`, runs: old, changed: differs } : null);
    if (on) {
      diagram.toggle(true);
      diagram.busiest(changes.flatMap((c) => [c.a, c.b]).flatMap((p) => (p ? [p.stops.map((x) => x.c)] : [])));
    }
    app.ghost = gh ? { date: B, runs: old } : null;
  };
  for (const b of [overlay, ghost])
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      if (on) {
        app.selected = null;
        app.follow = false;
      }
      apply();
      if (on)
        app.toast(
          b === ghost
            ? `時間軸換到${shortDate(B)}。半透明、標「舊」的是${shortDate(A)}的時刻，只畫有變動的車`
            : `時間軸換到${shortDate(B)}。灰虛線是${shortDate(A)}的時刻`,
        );
    });
  const fill = () => {
    ia.value = iso(A);
    ib.value = iso(B);
    const a = data.versions[A].at(-1)!,
      b = data.versions[B].at(-1)!;
    changes = diff(data.patterns, a, b);
    const n = (k: Change['kind']) => changes.filter((c) => c.kind === k).length;
    if (!n(show)) show = (['changed', 'added', 'removed'] as const).find((k) => n(k)) ?? 'changed';
    sum.replaceChildren(
      ...(changes.length
        ? [
            h('b', {}, shortDate(B)),
            '和',
            h('b', {}, shortDate(A)),
            '相比，',
            `${b.trains.length - n('added') - n('changed')} 班完全相同，${changes.length} 班不同。`,
          ]
        : [h('b', {}, shortDate(B)), '和', h('b', {}, shortDate(A)), '的時刻完全相同。']),
    );
    // ready-made questions: the next big changes first
    const word = today === dateOf(nowMs()) ? '今天' : shortDate(today),
      near: [string, string, string][] = [
        ...moves.map((m): [string, string, string] => [`${shortDate(m.to)}改 ${m.n} 班`, m.from, m.to]),
        [`${word}和明天`, today, shift(today, 1)],
        [`${word}和上週`, shift(today, -7), today],
        [`${word}和下週`, today, shift(today, 7)],
      ];
    quick.replaceChildren(
      ...near
        .filter(([, x, y]) => data.has(x) && data.has(y))
        .map(([t, x, y]) =>
          h(
            'button.chip',
            {
              type: 'button',
              'aria-pressed': String(x === A && y === B),
              onclick: () => {
                A = x;
                B = y;
                fill();
              },
            },
            t,
          ),
        ),
    );
    lines();
    apply();
  };
  const lines = () => {
    const q = query.trim(),
      no = /^\d+$/.test(q),
      code = q && !no ? (seek(app, q, 1)[0]?.s.c ?? '') : '',
      calls = (p?: Plain) => p?.stops.find((s) => s.c === code);
    const fits = (c: Change) => !q || (no ? c.no.startsWith(q) : !!code && !!(calls(c.a) ?? calls(c.b))),
      found = changes.filter(fits),
      start = (c: Change) => (code ? (calls(c.b) ?? calls(c.a))!.dep : (c.b ?? c.a)!.stops[0].dep),
      much = (c: Change) =>
        c.kind !== 'changed'
          ? 0
          : (c.ends ? 1e6 : 0) + ((c.plus?.length ?? 0) + (c.minus?.length ?? 0)) * 3000 + Math.abs(c.shift?.max ?? 0);
    tabs.replaceChildren(
      ...(
        [
          ['changed', '改時刻'],
          ['added', '新增'],
          ['removed', '取消'],
        ] as const
      ).map(([k, t]) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(show === k),
            onclick: () => {
              show = k;
              lines();
            },
          },
          `${t} ${found.filter((c) => c.kind === k).length}`,
        ),
      ),
    );
    const now = found
      .filter((c) => c.kind === show)
      .sort((x, y) =>
        sort === 'no'
          ? +x.no - +y.no
          : sort === 'much'
            ? much(y) - much(x) || start(x) - start(y)
            : start(x) - start(y),
      );
    list.replaceChildren(
      ...now.map((c) => {
        const p = (c.b ?? c.a)!,
          k = data.kind(p.cls),
          x = code ? calls(c.a) : undefined,
          y = code ? calls(c.b) : undefined,
          box = h('div.change-more', {});
        // with a station asked for, what happens there comes first
        const here =
          !code || c.kind !== 'changed'
            ? ''
            : h(
                'span.here',
                {},
                `${app.name(code)} `,
                x ? h('s', {}, hms(at(x, c.a!))) : '原本不停',
                ' ',
                y ? h('b', {}, hms(at(y, c.b!))) : '改為不停',
                x && y && at(x, c.a!) === at(y, c.b!) ? '，不變' : '',
              );
        const el = h(
          'details',
          {
            ontoggle: () => {
              if (el.open && !box.children.length) more(c, box);
            },
          },
          h(
            'summary',
            {},
            iconSvg(k, 16),
            h('b.no', { style: `color:var(--k-${k})` }, c.no),
            h(
              'span',
              {},
              h(
                'span.change-way',
                {},
                c.kind === 'changed'
                  ? `${app.name(p.stops[0].c)} ${hms(p.stops[0].dep)} 往${app.name(p.stops.at(-1)!.c)}`
                  : route(app, p),
              ),
              here,
              c.kind === 'changed' ? h('small', {}, describe(app, c)) : '',
            ),
          ),
          box,
        );
        return el;
      }),
      now.length
        ? ''
        : h(
            'p.empty',
            {},
            !changes.length
              ? '換一個日期，或點上面的建議看看。'
              : q && !no && !code
                ? `找不到「${query.trim()}」站。`
                : `這個條件下沒有${{ changed: '改時刻', added: '新增', removed: '取消' }[show]}的車。`,
          ),
    );
  };
  const more = (c: Change, box: HTMLElement) => {
    const r = run(c.b ? B : A, c.no),
      same =
        c.kind === 'changed' &&
        c.b!.stops.some((s) => c.a!.stops.some((t) => t.c === s.c && at(s, c.b!) === at(t, c.a!)));
    let all = false;
    const draw = () =>
      box.replaceChildren(
        c.kind === 'changed'
          ? table(app, c, all || !same)
          : h('p.route', {}, c.kind === 'added' ? `${shortDate(A)}沒有這班車。` : `${shortDate(B)}沒有這班車。`),
        h(
          'div.actions',
          {},
          same
            ? h(
                'button.second',
                {
                  type: 'button',
                  onclick: () => {
                    all = !all;
                    draw();
                  },
                },
                all ? '只看不同的站' : '列出所有停靠站',
              )
            : '',
          r
            ? h(
                'button.second',
                {
                  type: 'button',
                  onclick: () => {
                    if (app.clock.date !== r.date) app.clock.set(msOf(r.date, app.clock.sec));
                    app.selectRun(r, { fly: true });
                  },
                },
                `在地圖上看${shortDate(r.date)}的這班`,
              )
            : '',
        ),
      );
    draw();
  };
  fill();
  app.open(
    '改點比較',
    h(
      'div.compare',
      {},
      h('p.hint', {}, '選兩天，看臺鐵的時刻表哪裡不一樣。'),
      h('div.dates', {}, h('label', {}, '先前', ia), h('label', {}, '之後', ib)),
      quick,
      sum,
      h('div.row.narrow', {}, find, order),
      tabs,
      list,
      h(
        'details.draw-old',
        {},
        h('summary', {}, '畫出來比對'),
        h('p.note', {}, '把先前的時刻和之後的時刻放在一起看，只畫有變動的車。'),
        h('div.actions', {}, ghost, overlay),
      ),
    ),
    {
      id: 'compare',
      onclose: () => {
        diagram.setOverlay(null);
        app.ghost = null;
      },
    },
  );
}

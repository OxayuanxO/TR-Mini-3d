// The list of overtakes and meets, and the marks it adds to train pages.
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import { kindInfo, type Run } from '../core/data.ts';
import { msOf, shortDate } from '../core/clock.ts';
import { callExtras, runExtras } from './panels.ts';
import { hms } from '../../../shared/model/engine.ts';
import type { Event } from '../../../shared/model/events.ts';
import type { Diagram } from './diagram.ts';

const mins = (s: number) => `${Math.round(s / 6) / 10} 分`;
/** Goes to the close-up view just before the faster (or oncoming) train arrives. */
export function jump(app: App, diagram: Diagram, date: string, e: Event) {
  const runs = app.data.day(date),
    p = runs[e.wait],
    q = runs[e.go],
    st = app.data.net.stations.get(e.c)!;
  app.clock.set(msOf(date, e.t - 25));
  if (app.clock.speed > 1) app.clock.setSpeed(1);
  app.follow = false;
  app.selected = p.key;
  diagram.highlight = new Set([p.key, q.key]);
  app.fly({ center: st.p, zoom: 16.2, pitch: 55 });
  if (diagram.open) diagram.show(e.c, e.t);
  app.toast(`${hms(e.t)} ${st.n}站，${p.train.no} 次${e.kind === 'meet' ? '等' : '讓'} ${q.train.no} 次`);
}
export function install(app: App, diagram: Diagram) {
  const key = (r: Run) => r.key.slice(r.key.indexOf('/') + 1),
    plain = (r: Run) => !r.key.includes('#');
  callExtras.push((_, run, __, i) => {
    if (!plain(run)) return null;
    const { runs, of } = app.data.events(run.date),
      own = (of.get(key(run)) ?? []).filter((e) =>
        runs[e.wait].key === run.key ? e.wi === i : e.kind === 'overtake' && e.gi === i,
      );
    if (!own.length) return null;
    return h(
      'span.yields',
      {},
      ...own.slice(0, 2).map((e) => {
        const waits = runs[e.wait].key === run.key,
          o = runs[waits ? e.go : e.wait].train.no;
        return h(
          waits ? 'button.yield' : 'button.yield.over',
          {
            type: 'button',
            title: `${e.sure ? '依官方時刻' : '通過時刻為推估'}，點一下看現場`,
            onclick: (x: globalThis.Event) => {
              x.stopPropagation();
              jump(app, diagram, run.date, e);
            },
          },
          waits ? (e.kind === 'meet' ? `等 ${o} 交會` : `讓 ${o}`) : `超越 ${o}`,
        );
      }),
    );
  });
  runExtras.push((_, run) => {
    if (!plain(run)) return null;
    const { runs, of } = app.data.events(run.date),
      own = of.get(key(run)) ?? [],
      passed = own.filter((e) => e.kind === 'overtake' && runs[e.wait].key === run.key).length,
      over = own.filter((e) => e.kind === 'overtake' && runs[e.go].key === run.key).length;
    return h(
      'p.note',
      {},
      passed || over
        ? [passed ? `途中被超車 ${passed} 次` : '', over ? `超越 ${over} 班車` : ''].filter(Boolean).join('，')
        : '途中沒有待避或越行',
      h(
        'button.link',
        {
          type: 'button',
          style: 'margin-left:10px',
          onclick: () => {
            diagram.toggle(true);
            diagram.axisFor(run);
          },
        },
        '看運行圖',
      ),
    );
  });
}
let kind: 'all' | Event['kind'] = 'all',
  station = '';
export function yieldPanel(app: App, diagram: Diagram) {
  const list = h('div.board'),
    pick = h('select', {
      'aria-label': '車站',
      onchange: () => {
        station = pick.value;
        fill();
      },
    });
  let date = '',
    from = 0,
    more = 60;
  const tabs = (
    [
      ['all', '全部'],
      ['overtake', '待避與越行'],
      ['meet', '單線交會'],
    ] as const
  ).map(([id, t]) =>
    h(
      'button',
      {
        type: 'button',
        'aria-pressed': String(kind === id),
        onclick: () => {
          kind = id;
          tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(['all', 'overtake', 'meet'][i] === kind)));
          stations();
          fill();
        },
      },
      t,
    ),
  );
  const all = () => app.data.events(date).list.filter((e) => kind === 'all' || e.kind === kind);
  const stations = () => {
    const n = new Map<string, number>();
    for (const e of all()) n.set(e.c, (n.get(e.c) ?? 0) + 1);
    if (station && !n.has(station)) station = '';
    pick.replaceChildren(
      h('option', { value: '' }, `全部車站（${all().length} 次）`),
      ...[...n]
        .sort((a, b) => b[1] - a[1])
        .map(([c, k]) => h('option', { value: c, selected: c === station }, `${app.name(c)}（${k} 次）`)),
    );
  };
  const fill = () => {
    if (date !== app.clock.date) {
      date = app.clock.date;
      stations();
    }
    from = app.clock.sec;
    const { runs } = app.data.events(date),
      rows = all().filter((e) => !station || e.c === station),
      start = station
        ? 0
        : Math.max(
            0,
            rows.findIndex((e) => e.t >= from - 60),
          ),
      part = rows.slice(start, start + more),
      ended = !station && rows.length > 0 && !rows.some((e) => e.t >= from - 60);
    const name = (r: Run) => h('b.no', {}, h('i', { style: `background:var(--k-${r.kind})` }), r.train.no);
    list.replaceChildren(
      !rows.length || ended
        ? h(
            'p.empty',
            {},
            rows.length ? '今天接下來沒有待避或交會了。把時間軸往前拉可以看更早的。' : '這個條件下沒有待避或交會。',
          )
        : h(
            'table',
            {},
            h('thead', {}, h('tr', {}, ...['時刻', '車站', '誰讓誰', '停'].map((t) => h('th', { scope: 'col' }, t)))),
            h(
              'tbody',
              {},
              ...part.map((e) => {
                const go = () => jump(app, diagram, date, e);
                return h(
                  e.t < from - 60 ? 'tr.past' : 'tr',
                  {
                    tabIndex: 0,
                    onclick: go,
                    onkeydown: (k: KeyboardEvent) => {
                      if (k.key === 'Enter') go();
                    },
                  },
                  h('td.t', {}, hms(e.t)),
                  h('td.at', {}, app.name(e.c)),
                  h('td.pair', {}, name(runs[e.wait]), e.kind === 'meet' ? '等' : '讓', name(runs[e.go])),
                  h('td.wait', {}, mins(e.secs), e.sure ? null : h('span.est', { title: '通過時刻為推估' }, '推估')),
                );
              }),
            ),
          ),
      start + more < rows.length
        ? h(
            'button.second.more',
            {
              type: 'button',
              onclick: () => {
                more += 120;
                fill();
              },
            },
            '顯示更多',
          )
        : '',
    );
  };
  fill();
  app.open(
    '待避與交會',
    h(
      'div.yield-panel',
      {},
      h('p.note', {}, '從現在的時刻往後列。點一筆就跳到那一刻的車站。'),
      h('div.tabs', { role: 'group', 'aria-label': '種類' }, ...tabs),
      pick,
      h('p.note', {}, basis('official'), ' 兩車都有停靠時刻　', basis('estimate'), ' 其中一車的通過時刻由前後站推算'),
    ),
    {
      id: 'yields',
      tick: () => {
        if (date !== app.clock.date || app.clock.sec < from - 30 || app.clock.sec > from + 60) {
          if (!list.matches(':hover') || date !== app.clock.date) fill();
        }
      },
    },
  );
  document.querySelector('.yield-panel')!.append(list);
}

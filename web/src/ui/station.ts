// The page of a station: the trains come first, chosen by direction; everything else one could want of the place follows below.
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import { kindInfo } from '../core/data.ts';
import { iconSvg } from '../map/shapes.ts';
import { shortDate } from '../core/clock.ts';
import { hms } from '../../../shared/model/engine.ts';
import { stationNotices } from '../live/noticenotes.ts';
import { english } from '../core/seek.ts';
import type { Way } from '../core/ways.ts';
import { comingTo, waysOf, wish, type Row } from './coming.ts';
import { boardHead, callExtras, special, stationExtras, toggle } from './parts.ts';
import { pinKey, see } from './pins.ts';
import { spotPanel } from './spot.ts';
import { tripPanel } from './trip.ts';

const PAGE = 10,
  at = (t: number) => hms(((t % 86400) + 86400) % 86400).slice(0, 5);
/** The word under a time. */
function status(app: App, r: Row, live: boolean): Node | string {
  const now = app.clock.sec,
    late = (text: string, title: string) => h('span.late', { title }, text);
  if (r.off) return h('span.off', {}, '停駛');
  if (r.maybe && r.est >= now)
    return late('可能停駛', '看板標示這班車後面的站停駛；這一站過了表定時間，標示可能已經撤下');
  if (r.held) return late('受阻', '預定經過的區間目前路線不通，到站時間未定');
  if (r.ahead) return late('前方不通', '它到這裡之前要經過目前不通的區間，時間未定');
  if (r.quiet && r.est >= now) return late('沒有更新', app.control.silentText(r.run));
  if (app.control.stuckNow(r.run) && r.est >= now)
    return late('停車中', `列車停在原地，誤點持續增加，目前晚 ${r.delay / 60} 分`);
  if (r.guess && r.est >= now)
    return late(
      r.delay >= 60 ? `約晚${r.delay / 60}分` : '可能晚開',
      `推估：它要用的車還沒到${r.delay >= 60 ? `，約 ${at(r.est)}` : '。臺鐵可能改派別的車，請照原定時間到站'}`,
    );
  if (!r.seen) return live && now < r.begin ? h('span.muted', {}, '未發車') : '';
  if (r.est < now) return h('span.muted', {}, r.c.pass ? '已通過' : '已離站');
  return r.delay >= 60 ? late(`晚${r.delay / 60}分`, `預計 ${at(r.est)}`) : h('span.ok', {}, '準點');
}
function line(app: App, r: Row, tone: string, live: boolean) {
  const { run, c } = r,
    go = () => app.selectRun(run, { fly: true }),
    moved = live && !r.off && !r.held && !r.ahead && (r.seen || r.guess) && r.delay >= 60,
    plan = hms(r.end ? c.arr : c.dep),
    tr = h(
      `tr${c.pass ? '.pass' : ''}${r.off ? '.cancel' : ''}`,
      {
        tabIndex: 0,
        onclick: go,
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') go();
        },
      },
      h(
        'td.t',
        {},
        moved ? h('del', {}, plan) : '',
        moved ? h('ins', {}, at(r.est)) : plan,
        live ? h('span.live', {}, status(app, r, live)) : '',
      ),
      h(
        'td.to',
        {},
        h(
          'b',
          {},
          r.end ? '本站終點' : `往${app.name(run.train.calls.at(-1)!.c)}`,
          r.end ? h('small', {}, `${app.name(run.train.calls[0].c)}開來`) : r.route ? h('small', {}, r.route) : '',
        ),
        h(
          'span.what',
          {},
          iconSvg(run.kind, 14),
          h('b.no', { style: `color:var(--k-${run.kind})` }, run.train.no),
          h('span', {}, kindInfo.get(run.kind)!.name),
          special(app, run),
        ),
      ),
      h(
        'td.extra',
        {},
        c.pass ? h('span.through', {}, '通過', basis('estimate')) : '',
        ...callExtras.map((f) => f(app, run, c, r.i)),
      ),
    );
  tr.dataset.tone = tone;
  return tr;
}
export function stationPanel(app: App, code: string) {
  const st = app.data.net.stations.get(code)!,
    W = waysOf(app),
    list = h('div.board'),
    notes = h('div'),
    tabs = h('div.tabs.ways', { role: 'group', 'aria-label': '方向' });
  let sig = '',
    more = PAGE,
    day = '',
    here: Way[] = [];
  see(code);
  const again = () => {
    more = PAGE;
    sig = '';
    tick();
  };
  /** The ways trains leave this station, worked out once for the day. One way only: nothing to choose. */
  const choose = () => {
    if (day !== app.clock.date) {
      day = app.clock.date;
      here = W.at(code, app.data.day(day), (c) => app.name(c));
      tabs.hidden = here.length < 2;
    }
    const k = wish.way,
      on =
        (
          k &&
          ((k.tone !== 'side' && here.find((w) => w.tone === k.tone)) ||
            here.find((w) => w.key === k.key && (k.tone === 'side' || w.tone === 'side')))
        )?.key ?? '';
    const tab = (w: Way | null, ...kids: (Node | string)[]) =>
        h(
          `button${w ? '' : '.all'}`,
          {
            type: 'button',
            'aria-pressed': String(on === (w?.key ?? '')),
            onclick: () => {
              wish.way = w;
              again();
            },
          },
          ...kids,
        ),
      to = (w: Way) =>
        !w.to.length ? '抵達終點' : !w.name.startsWith('往') ? `往${w.to.join('、')}` : w.to[1] ? `及${w.to[1]}` : '';
    tabs.replaceChildren(
      tab(null, '全部'),
      ...here.map((w) => {
        const b = tab(w, h('b', {}, w.name), w.ring ? h('small', {}, w.ring) : '', h('span', {}, to(w)));
        b.dataset.tone = w.tone;
        return b;
      }),
    );
    return on;
  };
  const fill = () => {
    const live = app.control.tells(),
      on = choose(),
      date = app.clock.date,
      tone = new Map(here.map((w) => [w.key, w.tone] as const)),
      rows = comingTo(app, code, on),
      left = rows.length - more;
    list.replaceChildren(
      rows.length
        ? h(
            'table',
            {},
            ...boardHead(),
            h('tbody', {}, ...rows.slice(0, more).map((r) => line(app, r, tone.get(r.way) ?? '', live))),
          )
        : h(
            'p.empty',
            {},
            on || wish.sort
              ? `${shortDate(date)} 這個時間之後沒有符合條件的列車。`
              : `${shortDate(date)} 這個時間之後沒有列車。把時間往前調可以看更早的班次。`,
            on || wish.sort
              ? h(
                  'button.link',
                  {
                    type: 'button',
                    onclick: () => {
                      wish.way = null;
                      wish.sort = '';
                      kinds.value = '';
                      again();
                    },
                  },
                  '看全部列車',
                )
              : '',
          ),
      left > 0
        ? h(
            'button.second.more',
            {
              type: 'button',
              onclick: () => {
                more += 24;
                sig = '';
                tick();
              },
            },
            `再看後面 ${Math.min(24, left)} 班`,
          )
        : '',
    );
    notes.replaceChildren(stationNotices(app, code) ?? '');
    sift.setAttribute('aria-pressed', String(!!wish.sort || wish.pass));
  };
  const kinds = h(
      'select',
      {
        'aria-label': '車種',
        onchange: () => {
          wish.sort = kinds.value as typeof wish.sort;
          again();
        },
      },
      h('option', { value: '' }, '全部車種'),
      h('option', { value: 'seat' }, '對號列車'),
      h('option', { value: 'local' }, '區間車、區間快'),
    ),
    rest = h(
      'div.sift-more',
      { hidden: true },
      kinds,
      toggle('通過列車', wish.pass, (v) => {
        wish.pass = v;
        again();
      }),
    ),
    sift = h(
      'button.second.sift-key',
      {
        type: 'button',
        title: '車種與通過列車',
        'aria-expanded': 'false',
        onclick: () => {
          rest.hidden = !rest.hidden;
          sift.setAttribute('aria-expanded', String(!rest.hidden));
        },
      },
      '篩選',
    );
  kinds.value = wish.sort;
  const act = (t: string, title: string, f: () => void) => h('button.second', { type: 'button', title, onclick: f }, t);
  // Refilled when the minute moves on, when new live data or notices arrive, and every 20 s while delays glide.
  const tick = () => {
    const s = `${app.clock.date}|${Math.floor(app.clock.sec / (app.control.tells() ? 20 : 60))}|${app.liveState?.got}|${app.control.notices?.got}|${app.control.tells()}|${app.clock.live ? '' : app.control.past.version(app.clock.date)}`;
    if (s !== sig) {
      sig = s;
      fill();
    }
  };
  tick();
  app.open(
    [`${st.n}站`, h('small', {}, english(st))],
    h(
      'div.station',
      {},
      notes,
      h('div.sift', {}, h('div.sift-row', {}, tabs, sift), rest),
      list,
      h(
        'div.actions',
        {},
        act('由此出發', '用這站當起站查乘車', () => tripPanel(app, { a: code })),
        act('到這一站', '用這站當到站查乘車', () => tripPanel(app, { b: code })),
        act('在此拍車', '列出接下來經過這裡的車', () => spotPanel(app, { a: code })),
        act('3D 股道', '飛到車站看股道與月台', () => {
          app.sheet(0);
          app.fly({ center: st.p, zoom: 17, pitch: 55 });
        }),
      ),
      h('p.note', {}, basis('official'), ' 停靠時刻　', basis('estimate'), ' 通過時刻，以及虛線框的月台'),
      ...stationExtras.map((f) => f(app, code)),
    ),
    { id: `station:${code}`, tick, keys: [pinKey(app, 'station', code, `${st.n}站`)] },
  );
}

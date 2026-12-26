import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import { kindInfo, type Run } from '../core/data.ts';
import { iconSvg } from '../map/macro.ts';
import { shift, shortDate } from '../core/clock.ts';
import { hms, type Call } from '../../../shared/model/engine.ts';
import { stationNotices } from '../live/notices.ts';
import { tripPanel } from './trip.ts';
import { composing, english, sameHits, seek, type Hit } from '../core/seek.ts';
import { spotPanel } from './spot.ts';
import { markOf, markTag, star } from './special.ts';
import { Ways, type Way } from '../core/ways.ts';

export const toggle = (label: string, on: boolean, f: (v: boolean) => void) =>
  h(
    'label.switch',
    {},
    h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => f((e.target as HTMLInputElement).checked) }),
    label,
  );
/** 觀光, 專開 or 加班, where the train is one. */
export const special = (app: App, run: Run) => {
  const m = markOf(app, run);
  return m && markTag(m);
};
/** Extra cells other modules can add to a train's stop rows (platform, overtakes). */
export const callExtras: ((app: App, run: Run, call: Call, index: number) => Node | null)[] = [];
export const runExtras: ((app: App, run: Run) => Node | null)[] = [];

export const stationExtras: ((app: App, code: string) => Node | null)[] = [];
/** What the station board leaves out. It stays as chosen from one station to the next: 北上 stays 北上, though it is 順行 in the west and 逆行 in the east. */
const wish: { way: Pick<Way, 'key' | 'tone'> | null; sort: '' | 'seat' | 'local'; pass: boolean } = {
  way: null,
  sort: '',
  pass: false,
};
const LOCAL = new Set<Run['kind']>(['fastlocal', 'local', 'other']),
  PAGE = 24,
  ROUTE: Record<number, string> = { 1: '經山線', 2: '經海線' },
  /** 竹南 and 彰化, where the two part and meet. */ FORK = ['1250', '3360'];
let ways: Ways | null = null;
export function stationPanel(app: App, code: string) {
  const st = app.data.net.stations.get(code)!,
    list = h('div.board'),
    notes = h('div'),
    tabs = h('div.tabs.ways', { role: 'group', 'aria-label': '方向' }),
    W = (ways ??= new Ways(app.data.net.data.lines));
  let sig = '',
    more = PAGE,
    day = '',
    here: Way[] = [];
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
      );
    tabs.replaceChildren(
      tab(null, '全部'),
      ...here.map((w) => {
        const b = tab(
          w,
          h('b', {}, w.name),
          w.ring ? h('small', {}, w.ring) : '',
          h(
            'span',
            {},
            w.to.length
              ? w.name.startsWith('往')
                ? w.to[1]
                  ? `及${w.to[1]}`
                  : ''
                : `往${w.to.join('、')}`
              : '抵達終點',
          ),
        );
        b.dataset.tone = w.tone;
        return b;
      }),
    );
    return on;
  };
  /** The mountain or the coast line, said only where that choice still lies ahead. */
  const by = (run: Run, i: number) => {
    const { calls, line } = run.train,
      a = calls.findIndex((c) => c.c === FORK[0]),
      b = calls.findIndex((c) => c.c === FORK[1]);
    return a >= i && b >= i ? (ROUTE[line] ?? '') : '';
  };
  const fill = () => {
    const now = app.clock.sec,
      date = app.clock.date,
      live = app.data.liveOn,
      on = choose(),
      tone = new Map(here.map((w) => [w.key, w.tone]));
    // With live data a late train stays on the board until it really leaves; it is sorted by when it is expected.
    const rows = (
      [
        [date, 0],
        [shift(date, -1), 86400],
      ] as const
    )
      .flatMap(([d, add]) =>
        app.data.day(d).flatMap((run) =>
          wish.sort && LOCAL.has(run.kind) !== (wish.sort === 'local')
            ? []
            : run.train.calls.flatMap((c, i) => {
                if (c.c !== code || (c.pass && !wish.pass)) return [];
                const way = W.of(run, i);
                if (on && way !== on) return [];
                // a train held back from a closed line stays on the board past its time: when it comes, nobody knows yet
                const end = i === run.train.calls.length - 1,
                  t = (end ? c.arr : c.dep) - add,
                  m = app.control.incidents.meet(run),
                  held = !!m?.s.blocked && i >= m.i0 && app.control.heldFor(run) > 0,
                  ahead = !held && app.control.openAt(run, i, !end) === '前方不通',
                  cut = app.control.cutAt(run);
                // a train that ends early or went silent is as late as TRA last said; how long it has been waiting on the map is not a delay
                const off =
                    app.control.cancelled(run) ||
                    (cut >= 0 && i >= cut) ||
                    app.control.offAt(run).includes(code) ||
                    i < app.control.fromAt(run),
                  quiet = !held && !off && app.control.silent(run) > 0,
                  seen = app.control.reported(run),
                  told = cut >= 0 || quiet || app.control.unsure(run) > 0,
                  delay = told
                    ? (app.control.reportedMinutes(run) ?? 0) * 60
                    : seen || held
                      ? app.control.lateMinutes(run) * 60
                      : 0,
                  est = t + (quiet && !app.control.leftBehind(run, i) ? Math.max(delay, app.delayOf(run)) : delay);
                return est >= now - 60
                  ? [
                      {
                        run,
                        c,
                        i,
                        t,
                        est,
                        way,
                        route: end ? '' : by(run, i),
                        seen,
                        delay,
                        end,
                        held,
                        ahead,
                        quiet,
                        begin: run.train.start - add,
                        off,
                        maybe: !off && cut > 0 && app.control.doubts(run).includes(i),
                      },
                    ]
                  : [];
              }),
        ),
      )
      .sort((a, b) => a.est - b.est || a.t - b.t);
    const at = (t: number) => hms(((t % 86400) + 86400) % 86400).slice(0, 5);
    const status = (r: (typeof rows)[number]) =>
      r.off
        ? h('span.off', {}, '停駛')
        : r.maybe && r.est >= now
          ? h('span.late', { title: '看板標示這班車後面的站停駛；這一站過了表定時間，標示可能已經撤下' }, '可能停駛')
          : r.held
            ? h('span.late', { title: '預定經過的區間目前路線不通，到站時間未定' }, '受阻')
            : r.ahead
              ? h('span.late', { title: '它到這裡之前要經過目前不通的區間，時間未定' }, '前方不通')
              : r.quiet && r.est >= now
                ? h('span.late', { title: app.control.silentText(r.run) }, '沒有更新')
                : app.control.stuckNow(r.run) && r.est >= now
                  ? h('span.late', { title: `列車停在原地，誤點持續增加，目前晚 ${r.delay / 60} 分` }, '停車中')
                  : !r.seen
                    ? live && now < r.begin
                      ? h('span.muted', {}, '未發車')
                      : ''
                    : r.est < now
                      ? h('span.muted', {}, r.c.pass ? '已通過' : '已離站')
                      : r.delay >= 60
                        ? h('span.late', { title: `預計 ${at(r.est)}` }, `晚${r.delay / 60}分`)
                        : h('span.ok', {}, '準點');
    const row = (r: (typeof rows)[number]) => {
      const { run, c } = r,
        go = () => app.selectRun(run, { fly: true }),
        moved = live && !r.off && !r.held && !r.ahead && r.seen && r.delay >= 60,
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
            moved ? h('del', {}, hms(r.end ? c.arr : c.dep)) : '',
            moved ? h('ins', {}, at(r.est)) : hms(r.end ? c.arr : c.dep),
            live ? h('span.live', {}, status(r)) : '',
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
              iconSvg(run.kind, 13),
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
      tr.dataset.tone = tone.get(r.way) ?? '';
      return tr;
    };
    list.replaceChildren(
      rows.length
        ? h(
            'table',
            {},
            h('thead', {}, h('tr', {}, ...['時刻', '開往', '月台'].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', {}, ...rows.slice(0, more).map(row)),
          )
        : h(
            'p.empty',
            {},
            on || wish.sort
              ? `${shortDate(date)} 這個時間之後沒有符合條件的列車。`
              : `${shortDate(date)} 這個時間之後沒有列車。把時間軸往前拉可以看更早的班次。`,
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
      rows.length > more
        ? h(
            'button.second.more',
            {
              type: 'button',
              onclick: () => {
                more += PAGE;
                sig = '';
                tick();
              },
            },
            `再看後面 ${Math.min(PAGE, rows.length - more)} 班`,
          )
        : '',
    );
    notes.replaceChildren(stationNotices(app, code) ?? '');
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
  );
  kinds.value = wish.sort;
  const act = (t: string, title: string, f: () => void) => h('button.second', { type: 'button', title, onclick: f }, t);
  app.open(
    `${st.n}站`,
    h(
      'div.station',
      {},
      h('p.route', {}, english(st)),
      h(
        'div.actions',
        {},
        act('由此出發', '用這站當起站查乘車', () => tripPanel(app, { a: code })),
        act('到這一站', '用這站當到站查乘車', () => tripPanel(app, { b: code })),
        act('在此拍車', '列出接下來經過這裡的車', () => spotPanel(app, { a: code })),
        act('3D 股道', '飛到車站看股道與月台', () =>
          app.map.flyTo({ center: st.p, zoom: 17, pitch: 55, duration: 1200 }),
        ),
      ),
      notes,
      h(
        'div.sift',
        {},
        tabs,
        h(
          'div.sift-row',
          {},
          kinds,
          toggle('通過列車', wish.pass, (v) => {
            wish.pass = v;
            again();
          }),
        ),
      ),
      list,
      h(
        'div.station-foot',
        {},
        h('p.note', {}, basis('official'), ' 停靠時刻　', basis('estimate'), ' 通過時刻，以及虛線框的月台'),
        ...stationExtras.map((f) => f(app, code)),
      ),
    ),
    { id: `station:${code}`, tick: () => tick() },
  );
  // Refilled when the minute moves on, when new live data or notices arrive, and every 20 s while delays glide.
  const tick = () => {
    const s = `${app.clock.date}|${Math.floor(app.clock.sec / (app.data.liveOn ? 20 : 60))}|${app.liveState?.got}|${app.control.notices?.got}|${app.data.liveOn}`;
    if (s !== sig) {
      sig = s;
      fill();
    }
  };
  tick();
}

export function searchBox(app: App): HTMLElement {
  const box = h('div.results', { role: 'listbox', hidden: true }),
    input = h('input', {
      type: 'search',
      placeholder: '車次、站名或臺北到花蓮',
      title: '按 / 可以直接跳到這裡',
      'aria-label': '搜尋車次、站名或起訖站',
      autocomplete: 'off',
      enterkeyhint: 'search',
    });
  let shown = '';
  const hide = () => {
    box.hidden = true;
    shown = '';
  };
  const item = (f: () => void, ...kids: (Node | string)[]) =>
    h(
      'button',
      {
        type: 'button',
        role: 'option',
        onmousedown: (e: Event) => e.preventDefault(),
        onclick: () => {
          input.blur();
          f();
          hide();
        },
      },
      ...kids,
    );
  /** Rows already on show are left alone, so that a tap is not lost when an input method finishes under it. */
  const put = (sig: string, make: () => Node[]) => {
    if (sig === shown && !box.hidden) return;
    shown = sig;
    box.replaceChildren(...make());
    box.hidden = false;
  };
  const tail = (x: Hit) => h('span', {}, x.say || english(x.s));
  /** "臺北到花蓮", "台北 花蓮" or ㄊㄅ到ㄏㄌ goes straight to 乘車查詢; while the second name is being typed it offers what it may become. */
  const pairs = (q: string) => {
    const m = /^(\D+?)(?:\s*(?:到|往|至|-|→|>)\s*|\s+)(\D*)$/.exec(q),
      x = m && seek(app, m[1], 1)[0];
    if (!m || !x || x.rank > 2) return false;
    const ends = m[2] ? seek(app, m[2], 6).filter((y) => y.s.c !== x.s.c) : [];
    if (m[2] && !ends.length) return false;
    if (!ends.length) {
      put(`>${x.s.c}`, () => [h('p.empty', {}, `從${x.s.n}出發，接著輸入到站。`)]);
      return true;
    }
    put(`${x.s.c}>${sameHits(ends)}`, () =>
      ends.map((y) =>
        item(
          () => {
            tripPanel(app, { a: x.s.c, b: y.s.c });
            input.value = '';
          },
          h('b', {}, `${x.s.n}到${y.s.n}`),
          h('span', {}, y.say || '乘車查詢'),
        ),
      ),
    );
    return true;
  };
  const fill = (e?: Event) => {
    const q = input.value.trim();
    if (!q) return hide();
    if (/^\d+$/.test(q)) {
      const runs = app.data
        .day(app.clock.date)
        .filter((r) => r.train.no.startsWith(q))
        .map((r) => app.data.pick(app.clock.date, app.clock.sec, r.train.no, app.delayOf) ?? r)
        .sort((a, b) => a.train.no.length - b.train.no.length || +a.train.no - +b.train.no)
        .slice(0, 8);
      if (runs.length)
        return put(runs.map((r) => r.key).join(), () =>
          runs.map((r) =>
            item(
              () => app.selectRun(r, { fly: true }),
              iconSvg(r.kind, 16),
              h('b.no', {}, r.train.no),
              h(
                'span',
                {},
                `${app.name(r.train.calls[0].c)} ${hms(r.train.calls[0].dep)} 往${app.name(r.train.calls.at(-1)!.c)}`,
              ),
            ),
          ),
        );
    } else {
      const hits = seek(app, q);
      if (hits.length)
        return put(sameHits(hits), () =>
          hits.map((x) => item(() => app.selectStation(x.s.c, { fly: true }), h('b', {}, x.s.n), tail(x))),
        );
      if (pairs(input.value.trimStart())) return;
    }
    if (e && composing(e) && !box.hidden) return; // half a syllable; what was offered before still stands
    put(`?${q}`, () => [
      h(
        'p.empty',
        {},
        `${shortDate(app.clock.date)} 找不到「${q}」。可以輸入車次數字、站名或注音的一部分，或「臺北到花蓮」。`,
      ),
    ]);
  };
  input.addEventListener('input', fill);
  input.addEventListener('focus', () => fill());
  input.addEventListener('keydown', (e) => {
    if (composing(e)) return;
    const list = [...box.querySelectorAll<HTMLButtonElement>('button')],
      on = list.findIndex((b) => b.classList.contains('on'));
    if (e.key === 'Enter') {
      (list[on] ?? list[0])?.click();
    } else if (e.key === 'Escape') hide();
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length) {
      e.preventDefault();
      const n = Math.max(0, Math.min(list.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1)));
      list.forEach((b, j) => b.classList.toggle('on', j === n));
      list[n].scrollIntoView({ block: 'nearest' });
    }
  });
  addEventListener('pointerdown', (e) => {
    if (!(e.target as HTMLElement).closest?.('.search')) hide();
  });
  return h('div.search', { role: 'search' }, input, box);
}

export function legend(app: App, kinds: { id: Run['kind']; name: string }[], onspecial: () => void) {
  const counts = new Map<string, HTMLElement>(),
    el = h(
      'div.legend',
      { role: 'group', 'aria-label': '車種篩選' },
      ...kinds.map((k) => {
        const n = h('b.no', {}, '0');
        counts.set(k.id, n);
        const b: HTMLButtonElement = h(
          'button',
          {
            type: 'button',
            'aria-pressed': 'true',
            title: `顯示或隱藏${k.name}`,
            onclick: () => {
              if (app.hidden.has(k.id)) app.hidden.delete(k.id);
              else app.hidden.add(k.id);
              b.setAttribute('aria-pressed', String(!app.hidden.has(k.id)));
            },
          },
          iconSvg(k.id, 18),
          h('span', {}, k.name),
          n,
        );
        return b;
      }),
    ),
    many = h('b.no', {}, '0'),
    gold = h(
      'button.legend-special',
      { type: 'button', title: '看今天的特殊車', onclick: onspecial },
      star(17),
      h('span', {}, '特殊車'),
      many,
    );
  el.append(gold);
  counts.set('special', many);
  return {
    el,
    update(c: Map<string, number>) {
      for (const [k, n] of counts) {
        const v = String(c.get(k) ?? 0);
        if (n.textContent !== v) n.textContent = v;
      }
    },
  };
}

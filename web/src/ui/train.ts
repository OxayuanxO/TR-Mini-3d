// The page of one train. What it is doing now comes first: the next stop and when, where it stands or runs, and whom it waits for.
import { h } from '../core/dom.ts';
import { livePanel } from '../live/settings.ts';
import { basis, type App } from '../core/app.ts';
import { hms } from '../../../shared/model/engine.ts';
import type { Run } from '../core/data.ts';
import { fullName } from '../core/rolling.ts';
import { iconSvg } from '../map/macro.ts';
import { shortDate } from '../core/clock.ts';
import { grade, loadRules, noCard, ordinary } from './ticket.ts';
import { callExtras, runExtras, special, toggle } from './panels.ts';
import { trainNotices } from '../live/notices.ts';
import { doingOf, dueOf, inText, kmText, waitsOf, type Doing, type Due } from '../core/doing.ts';

let showPass = false,
  showGone = false;
/** Puts new children in only when what they say has changed, so that a button is never swapped from under a finger. */
const filler = (el: HTMLElement) => {
  let was = '';
  return (sig: string, make: () => (Node | string | null)[]) => {
    if (sig === was) return;
    was = sig;
    const kids = make().filter((x) => x !== null);
    el.replaceChildren(...kids);
    el.hidden = !kids.length;
  };
};
/** A time: the timetable's own, struck out with the new one beside it once the train is late. */
const timeOf = (t: Due) =>
  t.open
    ? [h('span.t-was', {}, t.plan), h('span.t-open', {}, '未定')]
    : t.est
      ? [
          h('del', { title: `原定 ${t.plan}` }, t.plan),
          h('ins', { title: '原定時刻加上臺鐵回報的誤點，是推估' }, t.est),
        ]
      : [t.plan];

/** The card at the top. */
function nowCard(app: App, run: Run) {
  const { calls } = run.train,
    name = (i: number) => app.name(calls[i].c),
    to = (i: number, spec: 'button.now-name' | 'button.link-name' = 'button.link-name') =>
      h(
        spec,
        { type: 'button', title: `看${name(i)}站`, onclick: () => app.selectStation(calls[i].c, { fly: true }) },
        name(i),
      );
  const main = h('div.now-main'),
    sub = h('p.now-sub'),
    track = h('div.now-track', { 'aria-hidden': 'true' }),
    where = h('p.now-where'),
    waits = h('div.now-waits'),
    then = h('p.now-then'),
    why = h('p.now-why');
  const put = { main: filler(main), sub: filler(sub), waits: filler(waits), then: filler(then), why: filler(why) };
  const el = h('section.now', { 'aria-label': '現在的狀況' }, main, sub, track, where, waits, then, why);
  const tick = (d: Doing) => {
    const c = app.control,
      on = d.phase === 'run' || d.phase === 'stop',
      told = c.reported(run),
      next = d.nexts[0],
      end = on && !d.nexts.length;
    // the first line: one station and one time
    const at = d.phase === 'before' ? d.from : d.phase === 'stop' && !d.hold ? d.at : (next ?? -1),
      what = d.phase === 'before' || (d.phase === 'stop' && !d.hold && !end) ? 'dep' : 'arr',
      t = at >= 0 && d.phase !== 'off' ? dueOf(app, run, d, at, what) : null;
    const head =
      d.phase === 'off'
        ? '今天停駛'
        : d.phase === 'other'
          ? shortDate(run.date)
          : d.phase === 'done'
            ? d.cut > 0
              ? '提前結束'
              : '已抵達'
            : d.phase === 'before'
              ? '還沒發車'
              : d.phase === 'stop' && !d.hold
                ? end
                  ? '到達終點'
                  : '停靠'
                : next === calls.length - 1
                  ? '終點站'
                  : '下一站';
    const spot = d.phase === 'off' ? -1 : d.phase === 'done' ? d.at : d.phase === 'other' ? 0 : at;
    put.main([head, spot, t && !end ? [t.plan, t.est, t.open, what].join() : ''].join('|'), () => [
      h(d.phase === 'off' ? 'b.now-off' : 'span.now-what', {}, head),
      spot >= 0 ? to(spot, 'button.now-name') : '',
      t && !end && d.phase !== 'done'
        ? h(
            'span.now-time',
            {},
            t.open ? h('b.open', {}, '時間未定') : t.est ? h('del', { title: `原定 ${t.plan}` }, t.plan) : '',
            t.open ? '' : h('b.no', {}, t.est ?? t.plan),
            t.open ? '' : what === 'dep' ? '開' : '到',
          )
        : '',
    ]);
    const left =
      !t || t.open || end || d.phase === 'done' || d.phase === 'other'
        ? ''
        : d.still
          ? what === 'dep'
            ? '等待中'
            : ''
          : what === 'arr'
            ? `${inText(t.left, '即將到站')}${t.left >= 20 ? '到' : ''}`
            : t.left < 5 && on
              ? '準備開車'
              : t.left < 90
                ? `${Math.max(5, Math.round(t.left / 5) * 5)} 秒後開車`
                : `${inText(t.left, '')}開`;
    const min = Math.round(d.late / 60),
      state =
        d.phase === 'off' || d.phase === 'done' || d.phase === 'other'
          ? ''
          : min > 0
            ? `晚 ${min} 分`
            : told && !d.still
              ? '準點'
              : '';
    const from = calls.slice(0, d.at + 1).findLastIndex((x) => !x.pass),
      between = on && next !== undefined && (d.phase === 'run' || d.hold),
      away = between ? `還有 ${kmText(calls[next].m - d.m)}` : '';
    put.sub([left, away, state, t?.est, t?.open, t?.plan, head].join('|'), () => [
      left || away ? h('span', {}, [left, away].filter(Boolean).join('，')) : null,
      t?.open ? h('span', {}, `原定 ${t.plan}`) : null,
      state ? h(min > 0 ? 'span.run-state.late' : 'span.run-state.ok', {}, state) : null,
      t && !t.open && !end && d.phase !== 'done'
        ? basis(t.est || (at > 0 && calls[at].pass) ? 'estimate' : 'official')
        : null,
    ]);
    // how far along it is between two stops
    track.hidden = !between;
    if (between)
      track.style.setProperty(
        '--done',
        `${Math.max(0, Math.min(100, ((d.m - calls[from].m) / (calls[next].m - calls[from].m)) * 100))}%`,
      );
    const place = !between
      ? ''
      : d.hold
        ? `在${name(d.at)}停車等候`
        : !d.still && d.m - calls[from].m < 250
          ? `剛從${name(from)}開出`
          : `${d.still ? '停在' : '在'}${name(d.at)}與${name(d.at + 1)}之間${d.kmh >= 1 ? `，時速約 ${Math.round(d.kmh)} 公里` : ''}`;
    if (where.textContent !== place) where.textContent = place;
    where.hidden = !place;
    const own = waitsOf(app, run, d).slice(0, 2);
    put.waits(own.map((w) => w.text.join('') + w.sure).join('|'), () =>
      own.map((w) =>
        h(
          'p',
          {},
          w.text[0],
          h(
            'button.link',
            { type: 'button', title: `看 ${w.other.train.no} 次`, onclick: () => app.selectRun(w.other) },
            w.text[1],
          ),
          w.text[2],
          ' ',
          basis(w.sure ? 'official' : 'estimate'),
        ),
      ),
    );
    // the stops after that
    const rest = (
        d.phase === 'stop' && !d.hold
          ? d.nexts
          : d.phase === 'before' || d.phase === 'other'
            ? d.nexts.slice(1)
            : d.nexts.slice(1)
      ).slice(0, 3),
      dues = rest.map((i) => dueOf(app, run, d, i, 'arr'));
    put.then(`${head}${d.cut}${rest.map((i, k) => `${i}${dues[k].est ?? dues[k].plan}${dues[k].open}`)}`, () =>
      rest.length
        ? [
            h('span', {}, d.phase === 'stop' && !d.hold ? '下一站' : '再來'),
            ...rest.map((i, k) =>
              h('span.then', {}, to(i), ' ', h('b.no', {}, dues[k].open ? '未定' : (dues[k].est ?? dues[k].plan))),
            ),
            d.cut > 0 && rest.at(-1) === d.nexts.at(-1) ? h('span.then-end', {}, '之後停駛') : null,
          ]
        : d.cut > 0 && on
          ? [h('span.then-end', {}, '後面的車站今天停駛')]
          : [],
    );
    // anything out of the ordinary, in TRA's terms
    const quiet = c.silentText(run),
      wait = c.unsure(run),
      still = c.stillFor(run),
      say = [
        d.phase === 'off' ? `依${d.cut === 0 ? app.control.marks.source(run) : '臺鐵公告'}，今天停駛。` : '', // where it is cut short, the notice below has TRA's words
        !on
          ? ''
          : quiet
            ? `${quiet}，位置為推估。`
            : c.endText(run)
              ? `${c.endText(run)}，位置為推估。`
              : c.held(run)
                ? `前方路線受阻，停車等待，位置為推估${min > 0 ? `，臺鐵回報晚 ${min} 分` : ''}。`
                : wait
                  ? `臺鐵看板 ${wait} 分鐘沒有更新，先停在這裡等回報。`
                  : c.givesWay(run)
                    ? '前方單線行車，先等對向列車通過，順序為推估。'
                    : still >= 3
                      ? `臺鐵看板顯示它停在原地 ${still} 分鐘，誤點還在增加。`
                      : '',
      ]
        .filter(Boolean)
        .join(''),
      plain =
        on && app.clock.live && !told && !say
          ? c.active()
            ? 'unheard'
            : !app.liveState && !c.feed.hope
              ? 'none'
              : ''
          : '';
    put.why(`${say}|${plain}`, () => [
      say ? h('span.alarm', {}, say) : null,
      plain === 'none'
        ? h(
            'span',
            {},
            '依時刻表推算，沒有誤點資料。',
            h('button.link', { type: 'button', onclick: () => livePanel(c) }, '資料狀態'),
          )
        : plain
          ? '臺鐵看板還沒有這班車的回報，先依時刻表推算。'
          : null,
    ]);
  };
  return { el, tick };
}

/** Every stop, with the stations already behind it folded away and a mark where the train is now. */
function callList(app: App, run: Run) {
  const { calls } = run.train,
    n = calls.length - 1,
    list = h('ol.calls'),
    mark = h('li.here-mark', { 'aria-current': 'location' }),
    fold = h('button.link.fold', {
      type: 'button',
      hidden: true,
      onclick: () => {
        showGone = !showGone;
        sig = '';
        tick(doingOf(app, run));
      },
    });
  let rows: { el: HTMLElement; i: number; arr: HTMLElement | null; dep: HTMLElement | null; tag: HTMLElement }[] = [],
    sig = '';
  const fill = () => {
    sig = '';
    rows = calls.flatMap((c, i) => {
      if (c.pass && !showPass) return [];
      const arr = i === 0 ? null : h('span.t'),
        dep = c.pass || i === n ? null : h('span.t'),
        tag = h('small.here-tag', { hidden: true }, '停靠中');
      const el = h(
        c.pass ? 'li.pass' : 'li',
        {},
        h(
          'span.who',
          {},
          h('button.name', { type: 'button', onclick: () => app.selectStation(c.c, { fly: true }) }, app.name(c.c)),
          tag,
        ),
        h('span.extra', {}, ...callExtras.map((f) => f(app, run, c, i))),
        arr ?? h('span.t'),
        dep ?? h('span.t', {}, c.pass ? '通過' : ''),
      );
      return [{ el, i, arr, dep, tag }];
    });
    list.replaceChildren(...rows.map((r) => r.el));
  };
  const tick = (d: Doing) => {
    const on = d.phase === 'run' || d.phase === 'stop',
      next = d.nexts[0],
      place = !on
        ? ''
        : d.phase === 'run'
          ? `${d.still ? '停在' : ''}${app.name(calls[d.at].c)}與${app.name(calls[d.at + 1].c)}之間`
          : app.name(calls[d.at].c);
    const s = [
      d.phase,
      d.at,
      d.late,
      d.cut,
      d.from,
      d.still,
      showPass,
      showGone,
      app.control.openAt(run, n),
      app.control.openAt(run, d.at, true),
      app.clock.live,
    ].join('|');
    if (s !== sig) {
      sig = s;
      const gone = (i: number) =>
          i >= d.from &&
          (d.phase === 'done' ? d.cut < 0 || i < d.cut : on && (d.phase === 'run' ? i <= d.at : i < d.at)),
        behind = rows.filter((r) => gone(r.i)),
        last = behind.at(-1),
        stands = d.phase === 'stop' ? rows.find((r) => r.i === d.at) : undefined;
      const many = on ? behind.length - 1 : 0;
      fold.hidden = many < 2;
      fold.textContent = showGone ? '收起已經過的站' : `顯示已經過的 ${many} 站`;
      list.classList.toggle('folded', many >= 2 && !showGone);
      for (const r of rows) {
        r.el.classList.toggle('past', gone(r.i));
        r.el.classList.toggle('last', r === last);
        r.el.classList.toggle('cut', (d.cut >= 0 && r.i >= d.cut) || r.i < d.from);
        r.el.classList.toggle('here', r === stands);
        r.tag.hidden = r !== stands;
        if (r === stands) r.el.setAttribute('aria-current', 'location');
        else r.el.removeAttribute('aria-current');
        r.arr?.replaceChildren(...timeOf(dueOf(app, run, d, r.i, 'arr')));
        r.dep?.replaceChildren(...timeOf(dueOf(app, run, d, r.i, 'dep')));
      }
      if (on && !stands && last) last.el.after(mark);
      else mark.remove();
    }
    if (mark.isConnected) {
      const text = `目前${d.still ? '' : '在'}${place}${next === undefined ? '' : `，${next === d.at + 1 ? '還有' : `離${app.name(calls[next].c)}`} ${kmText(calls[next].m - d.m)}`}`;
      if (mark.textContent !== text) mark.textContent = text;
    }
  };
  fill();
  return {
    el: h(
      'div',
      {},
      h('div.calls-head', { 'aria-hidden': 'true' }, h('span', {}, '車站'), h('span', {}, '到'), h('span', {}, '開')),
      fold,
      list,
    ),
    fill,
    tick,
  };
}

/** Whether a stored-value card or TPASS will do for this train. */
function cardLine(app: App, run: Run): HTMLElement {
  const p = h('p.note.pay-line', { hidden: true });
  void loadRules().then((r) => {
    const bar = noCard(app, run);
    if (!r || bar === null) return;
    p.hidden = false;
    p.append(
      h('b', {}, bar ? '不能用電子票證與 TPASS' : '可用電子票證'),
      bar
        ? `：這是${bar}${ordinary(app, run) ? '，要先買車票' : ''}。`
        : `：悠遊卡、一卡通、愛金卡都可以${(grade(app, run) ?? 9) < 2 ? '，但不劃座' : ''}。`,
    );
  });
  return p;
}

/** TRA's remark: long ones show two lines until tapped. */
const noteOf = (text: string) => {
  if (text.length < 46) return h('p.note', {}, text);
  const words = h('span.clip', {}, text),
    b = h(
      'button.note',
      {
        type: 'button',
        'aria-expanded': 'false',
        title: '看全文',
        onclick: () => b.setAttribute('aria-expanded', String(!words.classList.toggle('clip'))),
      },
      words,
    );
  return b;
};

export function trainPanel(app: App, run: Run) {
  const { train } = run,
    first = train.calls[0],
    last = train.calls.at(-1)!,
    notes = h('div'),
    card = nowCard(app, run),
    stops = callList(app, run),
    start = dueOf(app, run, { phase: 'other' } as Doing, 0, 'dep').plan,
    end = dueOf(app, run, { phase: 'other' } as Doing, train.calls.length - 1, 'arr').plan;
  let noticeSig = '';
  // following, looking closely and riding along need a train that is on the map now
  const follow = h('button.second', {
      type: 'button',
      onclick: () => {
        app.follow = !app.follow;
        if (app.follow) app.selectRun(run, { fly: true, panel: false });
        sync();
      },
    }),
    sync = () => {
      const on = app.follow && app.selected === run.key;
      follow.textContent = on ? '停止跟隨' : '跟隨列車';
      follow.setAttribute('aria-pressed', String(on));
    };
  const seeing = [
    follow,
    h('button.second', { type: 'button', onclick: () => app.selectRun(run, { near: true, panel: false }) }, '近看列車'),
    h('button.second', { type: 'button', onclick: () => app.ride(run) }, '車內視角'),
  ];
  const body = h(
    'div.train',
    {},
    card.el,
    notes,
    h(
      'div.actions',
      {},
      ...seeing,
      h(
        'button.second',
        {
          type: 'button',
          onclick: () => {
            app.selected = run.key;
            app.showCourse();
          },
        },
        '整條路線',
      ),
    ),
    h('p.route', {}, `${app.data.typeName(train.cls)}，${app.name(first.c)} ${start} 開，${end} 到${app.name(last.c)}`),
    stockRow(app, run),
    cardLine(app, run),
    run.note ? noteOf(run.note) : null,
    h(
      'div.list-head',
      {},
      toggle('顯示通過站', showPass, (v) => {
        showPass = v;
        stops.fill();
        tick();
      }),
      h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過、誤點後'),
    ),
    stops.el,
    ...runExtras.map((f) => f(app, run)),
  );
  const tick = () => {
    sync();
    const d = doingOf(app, run);
    card.tick(d);
    stops.tick(d);
    const sig = `${app.control.notices?.got}|${app.clock.live}`;
    if (sig !== noticeSig) {
      noticeSig = sig;
      notes.replaceChildren(trainNotices(app, run) ?? '');
    }
    const there = d.phase === 'run' || d.phase === 'stop';
    for (const b of seeing) {
      b.disabled = !there;
      b.title = there ? '' : '這班車現在不在路上';
    }
  };
  tick();
  app.control.look(run, () => {
    noticeSig = '';
    tick();
  }); // TRA's own page may say more of it
  app.open(
    [
      iconSvg(run.kind, 20),
      h('b.no', { style: `color:var(--k-${run.kind})` }, train.no),
      `次 往${app.name(last.c)}`,
      special(app, run) ?? '',
    ],
    body,
    {
      id: `train:${run.key}`,
      tick,
      onclose: () => {
        app.follow = false;
        app.selectRun(null);
      },
    },
  );
}

/** Which train it is drawn as, how sure that is, and a way to change it. */
function stockRow(app: App, run: Run): HTMLElement {
  const { rolling } = app.data,
    box = h('div.stock');
  const fill = () => {
    const c = rolling.of(run),
      set = rolling.sets[c.id],
      art = h('button.stock-art', { type: 'button', title: '在車輛圖鑑打開', onclick: () => app.gallery(c.id) }),
      change = h('details.change-stock', {}, h('summary', {}, '依據與更換'));
    const pick = h(
      'select',
      {
        'aria-label': '車型',
        onchange: () => {
          rolling.choose(run.train.no, pick.value || null);
          fill();
        },
      },
      h('option', { value: '' }, `依規則（${fullName(rolling.sets[rolling.guess(run).id])}）`),
      ...[...new Set(Object.values(rolling.sets).map((s) => s.group))].map((g) =>
        h(
          'optgroup',
          { label: g },
          ...Object.entries(rolling.sets)
            .filter(([, s]) => s.group === g)
            .map(([k, s]) => h('option', { value: k, selected: c.src === 'manual' && k === c.id }, fullName(s))),
        ),
      ),
    );
    change.append(
      h('p.note', {}, `${c.why}。${c.tone ? `${c.tone}。當天實際派哪一組，臺鐵沒有公布。` : ''}`),
      pick,
      h('p.note', {}, `${run.train.no} 次每天都會照這個選擇顯示，只存在這個瀏覽器。`),
    );
    const mate = (
      [
        ['前一趟', -1],
        ['下一趟', 1],
      ] as const
    ).flatMap(([say, way]) => {
      const m = app.data.mate(run, way);
      if (!m?.sure) return [];
      const t = m.run.train,
        end = way < 0 ? t.calls.at(-1)! : t.calls[0];
      return [
        h(
          'span',
          {},
          `${say} `,
          h('button.link', { type: 'button', onclick: () => app.selectRun(m.run, { fly: false }) }, `${t.no} 次`),
          way < 0 ? `（${hms(end.arr)} 到${app.name(end.c)}）` : `（${hms(end.dep)} 往${app.name(t.calls.at(-1)!.c)}）`,
        ),
      ];
    });
    box.replaceChildren(
      art,
      h(
        'p',
        {},
        h('b', {}, set.name),
        ' ',
        set.tone ? `${set.tone} ` : '',
        basis(c.src === 'official' && c.tone ? 'estimate' : c.src),
      ),
      mate.length ? h('p.mates', {}, '同一組車 ', ...mate, ' ', basis('estimate')) : '',
      change,
    );
    // the pictures need the 3D code; on a slow or metered line they wait until it is there anyway
    const net = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (app.micro || !net?.saveData)
      void import('./sprites.ts').then((m) => art.replaceChildren(m.strip(set, 314, 4.4))).catch(() => art.remove());
  };
  fill();
  return box;
}

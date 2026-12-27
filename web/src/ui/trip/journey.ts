// One way to get there: times and price, a bar on the time axis all results share, and the details when it is opened.
import { h } from '../../core/dom.ts';
import type { App } from '../../core/app.ts';
import type { Run } from '../../core/data.ts';
import { msOf, shortDate } from '../../core/clock.ts';
import { isPhone } from '../../core/frame.ts';
import { iconSvg } from '../../map/shapes.ts';
import { hms } from '../../../../shared/model/engine.ts';
import type { Ride } from '../../../../shared/trip.ts';
import { platformTag } from '../parts.ts';
import { lateText, OPEN } from '../status.ts';
import { grade, noCard, ordinary } from '../ticket.ts';
import { ask, seal, SEALS, span, type Found, type Sort } from './ask.ts';

interface Options {
  /** First departure and last arrival of all results shown: the ends of the axis. */
  t0: number;
  t1: number;
  sort: Sort;
  seals: (keyof typeof SEALS)[];
  marks: string[];
  open: boolean;
  toggle: (on: boolean) => void;
  see: () => void;
  hover: () => void;
  date: string;
}
const kindName = ({ data }: App, run: Run) =>
  data.rolling.of(run).src === 'official'
    ? data.rolling.sets[data.rolling.of(run).id].name
    : data.typeName(run.train.cls).replace(/\(.*\)/, '');
const lostAt = (app: App, run: Run, i: number) => {
  const w = app.control.tells() ? app.control.openAt(run, i) : '';
  return w && w !== '前方不通' ? (OPEN[w] ?? w) : '';
};
const ride = (app: App, run: Run, r: Ride, late: number | null, date: string) => {
  const { calls } = run.train,
    ev = app.data.events(run.date),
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
        h('span.extra', {}, platformTag(app, run, i)),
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
        h('span', {}, kindName(app, run)),
      ),
      cut
        ? h(
            'p',
            {},
            h(`span.sev.${cut.blocked ? 'stop' : 'heavy'}`, {}, cut.blocked ? '路線中斷' : '受影響'),
            ` 會經過${app.name(cut.stations[0])}–${app.name(cut.stations.at(-1)!)}，${cut.blocked ? `目前路線不通${typeof cut.alert.expect === 'number' ? `，公告預計 ${hms(((cut.alert.expect - msOf(date, 0)) / 1000 + 86400 * 2) % 86400)} 恢復` : ''}，可能無法照時刻表抵達` : '公告指出這段有狀況，可能延誤'}`,
          )
        : '',
      lostAt(app, run, r.i)
        ? h('p', {}, h('span.late', {}, `${lostAt(app, run, r.i)}，時間未定`))
        : late !== null
          ? h(
              'p',
              {},
              late >= 1
                ? h(
                    'span.late',
                    {},
                    `${app.clock.live && app.control.reported(run) ? '目前' : ''}${lateText(app, run, late)}`,
                  )
                : h('span.ok', {}, app.clock.live ? '目前準點' : '準點'),
            )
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

/** One way to get there: times, a bar on the axis all results share, and the details when opened. */
export function journey(app: App, x: Found, o: Options) {
  const { g } = x,
    n = g.rides.length - 1,
    pct = (t: number) => ((t - o.t0) / Math.max(1, o.t1 - o.t0)) * 100,
    over = (t: number) =>
      t >= 86400 ? h('sup', { title: '隔天' }, '隔天') : t < 0 ? h('sup', { title: '前一天' }, '前一天') : '';
  // of ride `i` when it leaves, or when it gets to call `at`
  const lateness = (i: number, at = -1) =>
      app.control.tells() && app.control.likely(x.runs[i])
        ? Math.round(app.control.lateAt(x.runs[i], at < 0 ? g.rides[i].i : at, at < 0) / 60)
        : null,
    cut = g.rides.some((r, i) => app.control.incidents.crossing(x.runs[i], r.i, r.j)?.blocked),
    d0 = lateness(0),
    lost = app.control.tells() ? app.control.openAt(x.runs[0], g.rides[0].i) : '',
    tight = g.rides.some(
      (r, i) =>
        i > 0 && (r.dep - g.rides[i - 1].arr) / 60 - (lateness(i - 1, g.rides[i - 1].j) ?? 0) + (lateness(i) ?? 0) < 3,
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
          return `${hms(r.dep)} ${app.name(c[r.i].c)}　${hms(r.arr)} ${app.name(c[r.j].c)}　${x.runs[i].train.no} 次 ${kindName(app, x.runs[i])}`;
        }),
        `${ask.pay === 'card' && x.card ? '電子票證' : '車票'} ${x.price === null ? '票價未列' : yen(x.price, x.about)}`,
        link,
      ].join('\n');
    try {
      if (isPhone() && navigator.share) await navigator.share({ text });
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
      ride(app, x.runs[i], r, lateness(i), o.date),
    ]),
    h(
      'div.actions',
      {},
      h('button.second', { type: 'button', onclick: o.see }, '看整段路線'),
      h(
        'button.second',
        { type: 'button', onclick: () => void copy() },
        isPhone() && 'share' in navigator ? '分享行程' : '複製行程',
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
        for (const li of main.closest('ol')!.querySelectorAll('.trip-more:not([hidden])')) {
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
      o.seals.length ? h('span.seals', {}, ...o.seals.map((k) => seal(k, (k === 'late' ? 'soon' : k) === o.sort))) : '',
      h('span', {}, `${span(g.arr - g.dep)}，${n ? `轉乘 ${n} 次` : '直達'}`),
      wait,
      ...o.marks.map((m) => h('em', {}, m)),
      cut
        ? h('span.sev.stop', {}, '路線中斷')
        : lost && lost !== '前方不通'
          ? h('span.late', {}, `${OPEN[lost] ?? lost}，開車時間未定`)
          : d0 !== null && d0 >= 1
            ? h(
                'span.late',
                {},
                `${app.clock.live && app.control.reported(x.runs[0]) ? '目前' : ''}${lateText(app, x.runs[0], d0)}，約 ${hms(g.dep + d0 * 60)} 開`,
              )
            : app.control.tells() && app.control.later(x.runs[0])
              ? h('span.late', { title: '推估：它要用的車還沒到。臺鐵可能改派別的車，請照原定時間到站' }, '可能晚開')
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
        if (matchMedia('(hover: hover)').matches) o.hover();
      },
    },
    main,
    more,
  );
}

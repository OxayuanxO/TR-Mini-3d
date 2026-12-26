// When, how one pays, and whether changing is allowed: one line that says what applies, and opens to change it.
import { h } from '../../core/dom.ts';
import type { App } from '../../core/app.ts';
import { shortDate } from '../../core/clock.ts';
import { hms } from '../../../../shared/model/engine.ts';
import { ask, setPay, type Mode, type Pay } from './ask.ts';

const MODES: [Mode, string, string][] = [
    ['now', '現在', '現在出發'],
    ['dep', '出發', '指定出發時刻'],
    ['arr', '抵達', '指定抵達時刻'],
    ['first', '首班', '當天的首班車'],
    ['last', '末班', '當天的末班車'],
  ],
  PAYS: [Pay, string][] = [
    ['ticket', '車票'],
    ['card', '電子票證'],
  ];
export function terms(app: App, changed: () => void) {
  const { data } = app,
    iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
    day = h('input', { type: 'date', 'aria-label': '日期', min: iso(data.dates[0]), max: iso(data.dates.at(-1)!) }),
    time = h('input', { type: 'time', 'aria-label': '時刻' }),
    when = h('div.when', {}, day, time),
    words = h('b'),
    hint = h('span', {}, '更改');
  const say = () => {
    const d = shortDate(ask.date || app.clock.date),
      at = hms(ask.sec).slice(0, 5);
    words.textContent = [
      ask.mode === 'now'
        ? app.clock.live
          ? '現在出發'
          : `${shortDate(app.clock.date)} ${hms(app.clock.sec).slice(0, 5)} 以後出發`
        : ask.mode === 'first'
          ? `${d}，從首班車起`
          : ask.mode === 'last'
            ? `${d}，從末班車往前`
            : `${d} ${at} ${ask.mode === 'dep' ? '以後出發' : '以前抵達'}`,
      ask.pay === 'card' ? '電子票證' : '車票',
      ask.direct ? '只看直達' : '',
    ]
      .filter(Boolean)
      .join('，');
  };
  const moved = () => {
    const d = day.value.replaceAll('-', '');
    if (data.has(d)) ask.date = d;
    else day.value = iso(ask.date);
    if (time.value) ask.sec = +time.value.slice(0, 2) * 3600 + +time.value.slice(3, 5) * 60;
    say();
    changed();
  };
  day.addEventListener('change', moved);
  time.addEventListener('change', moved);
  const set = (m: Mode, keep = false) => {
    if (m !== 'now' && !keep && ask.mode === 'now') {
      ask.date = app.clock.date;
      ask.sec = Math.floor(app.clock.sec / 300) * 300;
    }
    ask.mode = m;
    modes.forEach((b, i) => b.setAttribute('aria-pressed', String(MODES[i][0] === m)));
    when.hidden = m === 'now';
    time.hidden = m !== 'dep' && m !== 'arr';
    if (m !== 'now') {
      day.value = iso(ask.date);
      time.value = hms(ask.sec).slice(0, 5);
    }
    say();
  };
  const modes = MODES.map(([m, text, title]) =>
      h(
        'button',
        {
          type: 'button',
          title,
          'aria-label': title,
          onclick: () => {
            set(m);
            changed();
          },
        },
        text,
      ),
    ),
    pays = PAYS.map(([p, text]) => h('button', { type: 'button', onclick: () => pay(p) }, text)),
    straight = h('button.chip.flag', { type: 'button', onclick: () => direct(!ask.direct) }, '只看直達');
  const mark = () => {
    pays.forEach((b, i) => b.setAttribute('aria-pressed', String(PAYS[i][0] === ask.pay)));
    straight.setAttribute('aria-pressed', String(ask.direct));
    say();
  };
  const pay = (p: Pay) => {
      setPay(p);
      mark();
      changed();
    },
    direct = (on: boolean) => {
      ask.direct = on;
      mark();
      changed();
    };
  const setup = h(
      'div.setup',
      { hidden: true },
      h('div.tabs', { role: 'group', 'aria-label': '什麼時候' }, ...modes),
      when,
      h('div.filters', {}, h('div.tabs.pay', { role: 'group', 'aria-label': '怎麼付' }, ...pays), straight),
    ),
    line = h(
      'button.terms',
      {
        type: 'button',
        'aria-expanded': 'false',
        onclick: () => {
          setup.hidden = !setup.hidden;
          line.setAttribute('aria-expanded', String(!setup.hidden));
          hint.textContent = setup.hidden ? '更改' : '收合';
        },
      },
      words,
      hint,
    );
  set(ask.mode, true);
  mark();
  return { el: h('div', {}, line, setup), set, pay, direct, say };
}

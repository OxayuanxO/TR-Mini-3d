// 運轉: where it is and how fast, what TRA said of it last, and every train it lets by, overtakes or meets on the way.
import { h } from '../../core/dom.ts';
import { basis, type App } from '../../core/app.ts';
import { hms } from '../../../../shared/model/engine.ts';
import type { Run } from '../../core/data.ts';
import { kmText, type Doing } from '../../core/doing.ts';
import { isPhone } from '../../core/frame.ts';
import { jump } from '../yields.ts';
import { placeOf } from './calls.ts';
import { filler } from './now.ts';

export function running(app: App, run: Run) {
  const { calls } = run.train,
    { diagram } = app,
    facts = h('dl.facts'),
    put = filler(facts),
    key = run.key.slice(run.key.indexOf('/') + 1),
    list = h('div');
  let had: unknown = null;
  /** With the delays of the moment others go first, and elsewhere, than the timetable has it. */
  const fill = () => {
    const got = run.key.includes('#') ? { runs: [], of: new Map<string, never[]>() } : app.data.events(run.date);
    if (got === had) return;
    had = got;
    const { runs, of } = got,
      own = [...(of.get(key) ?? [])].sort((a, b) => a.t - b.t);
    const rows = own.map((e) => {
      const waits = runs[e.wait].key === run.key,
        other = runs[waits ? e.go : e.wait];
      return h(
        'li',
        {},
        h(
          'button',
          {
            type: 'button',
            title: `${e.sure ? '依官方時刻' : '時刻或順序為推估'}，點一下看現場`,
            onclick: () => jump(app, diagram, run.date, e),
          },
          h('span.t', {}, hms(e.t).slice(0, 5)),
          h(
            'span',
            {},
            `${e.guess ? '可能' : ''}在${app.name(e.c)}${e.kind === 'meet' ? (waits ? '等' : '與') : waits ? '讓' : '超越'} ${other.train.no} 次${e.kind === 'meet' ? '交會' : waits ? '先走' : ''}${e.was ? `（原訂在${app.name(e.was)}）` : ''}`,
          ),
          basis(e.sure ? 'official' : 'estimate'),
        ),
      );
    });
    list.replaceChildren(
      rows.length ? h('ul.yield-list', {}, ...rows) : h('p.note', {}, '途中沒有待避、越行或單線交會。'),
    );
  };
  const tick = (d: Doing) => {
    fill();
    const c = app.control,
      on = d.phase === 'run' || d.phase === 'stop',
      end = calls[(d.cut > 0 ? d.cut : calls.length) - 1],
      rows: [string, string, ('official' | 'estimate')?][] = [];
    if (on) {
      rows.push(['位置', placeOf(app, run, d), c.reported(run) && !d.still ? undefined : 'estimate']);
      rows.push(['時速', d.kmh >= 1 ? `約 ${Math.round(d.kmh)} 公里` : '停車中', 'estimate']);
      rows.push(['里程', `已行駛 ${kmText(d.m)}，到${app.name(end.c)}還有 ${kmText(end.m - d.m)}`]);
    } else rows.push(['全程', kmText(calls.at(-1)!.m)]);
    const seen = app.clock.live ? c.lastSeen(run) : '';
    if (seen) rows.push(['臺鐵回報', seen, 'official']);
    put(JSON.stringify(rows), () =>
      rows.map(([k, v, b]) => h('div', {}, h('dt', {}, k), h('dd', {}, v, b ? ' ' : '', b ? basis(b) : ''))),
    );
  };
  return {
    el: h(
      'div',
      {},
      facts,
      h('h3', {}, '待避、越行與交會'),
      list,
      h(
        'button.second',
        {
          type: 'button',
          onclick: () => {
            if (isPhone()) app.close();
            app.selected = run.key;
            diagram.toggle(true);
            diagram.axisFor(run);
          },
        },
        '看運行圖',
      ),
    ),
    tick,
  };
}

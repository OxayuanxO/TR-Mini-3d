// The page of one platform: what its display shows at this moment, and the trains that come next, for each of its sides.
import { platformOf } from '../../../../shared/model/yard.ts';
import { hms } from '../../../../shared/model/engine.ts';
import { basis, type App } from '../../core/app.ts';
import { kindInfo } from '../../core/data.ts';
import { h } from '../../core/dom.ts';
import { iconSvg } from '../../map/macro.ts';
import { callExtras, special } from '../../ui/panels.ts';
import { Ways } from '../../core/ways.ts';
import { facesOf, hasStaff } from '../platform.ts';
import { boardOf } from './layout.ts';
import { view, type View } from './view.ts';

/** Which platform of a station, and which of its tracks. */
export interface Edge {
  code: string;
  plat: number;
  track: number;
}
const ROWS = 5;
let ways: Ways | null = null;
export const platformName = (app: App, { code, plat }: Edge) => {
  const z = [...(app.micro?.drawnZones() ?? [])].find((d) => d.zone.code === code && d.faces.length)?.zone,
    ref = z?.f.platforms[plat]?.ref;
  return `${app.name(code)}站${ref ? `第 ${ref} 月台` : '月台'}`;
};
/** The side of a platform as it is signed, or the number of the track where nothing is known. */
const sideName = (app: App, code: string, track: number) =>
  platformOf(app.data.yards[code]?.t[track])?.split('・')[0] || `第 ${track + 1} 股`;

export function platformPanel(app: App, edge: Edge, onside: (e: Edge) => void) {
  const { code, plat } = edge,
    due = app.due,
    zone = [...(app.micro?.drawnZones() ?? [])].find((d) => d.zone.code === code && d.faces.length)?.zone;
  if (!due || !zone) return;
  const sides = [
      ...new Set(
        facesOf(zone)
          .filter((f) => f.plat === plat)
          .map((f) => f.track),
      ),
    ].sort((a, b) => sideName(app, code, a).localeCompare(sideName(app, code, b), 'zh-Hant', { numeric: true })),
    has = zone.f.platforms[plat].z < -2 || hasStaff(code),
    kind = boardOf(code),
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let track = sides.includes(edge.track) ? edge.track : sides[0],
    screen: View | null = null,
    sig = '',
    done = false;
  const frame = h('figure.pids'),
    list = h('div.board'),
    tabs = h('div.tabs', { role: 'group', 'aria-label': '月台哪一側', hidden: sides.length < 2 });
  /** Which way most of the next trains on a track go; the two sides of a platform often bear the same number. */
  const W = (ways ??= new Ways(app.data.net.data.lines)),
    here = new Map(W.at(code, app.data.day(app.clock.date), app.name).map((w) => [w.key, w.name])),
    bound = (t: number) => {
      const n = new Map<string, number>();
      for (const { run, i } of due.coming(code, t, ROWS))
        if (i < run.train.calls.length - 1) {
          const w = here.get(W.of(run, i));
          if (w) n.set(w, (n.get(w) ?? 0) + 1);
        }
      return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    },
    twice = new Set(sides.map((t) => sideName(app, code, t))).size < sides.length;
  const show = (k: number) => {
    track = k;
    sig = '';
    screen?.dispose();
    screen = null;
    if (has) {
      screen = view(kind, calm);
      screen.el.setAttribute('role', 'img');
      frame.replaceChildren(screen.el);
    }
    tabs.replaceChildren(
      ...sides.map((t) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(t === track),
            onclick: () => {
              show(t);
              onside({ code, plat, track: t });
              tick();
            },
          },
          h('b', {}, twice ? `第 ${t + 1} 股` : sideName(app, code, t)),
          h('small', {}, bound(t)),
        ),
      ),
    );
  };
  const tick = () => {
    if (done) return;
    const b = due.at(code, track);
    if (screen) {
      screen.tell(b, performance.now());
      const say = `${b.ref} 月台顯示器：${b.rows.map((r) => `${r.time} ${r.no} 次往${r.to}`).join('，') || '沒有列車'}`;
      if (screen.el.getAttribute('aria-label') !== say) screen.el.setAttribute('aria-label', say);
    }
    const next = due.coming(code, track, ROWS),
      s = `${track}|${next.map(({ run, row }) => `${run.key}${row.time}${row.state}${row.late}${row.near}`).join()}`;
    if (s === sig) return;
    sig = s;
    list.replaceChildren(
      next.length
        ? h(
            'table',
            {},
            h('thead', {}, h('tr', {}, ...['時刻', '開往', '月台'].map((t) => h('th', { scope: 'col' }, t)))),
            h(
              'tbody',
              {},
              ...next.map(({ run, i, row }) => {
                const go = () => app.selectRun(run, { fly: true }),
                  c = run.train.calls[i],
                  late = row.state === 'late',
                  at = (row.end ? c.arr : c.dep) % 86400;
                return h(
                  `tr${row.state === 'cancel' ? '.cancel' : ''}`,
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
                    late ? h('del', {}, hms(at).slice(0, 5)) : '',
                    late ? h('ins', {}, hms((at + row.late * 60) % 86400).slice(0, 5)) : hms(at).slice(0, 5),
                    h(
                      'span.live',
                      {},
                      row.state === 'cancel'
                        ? h('span.off', {}, '停駛')
                        : row.state === 'unsure'
                          ? h('span.late', {}, '時間未定')
                          : late
                            ? h('span.late', {}, `晚${row.late}分`)
                            : row.near
                              ? h('span.ok', {}, i ? '進站或停靠中' : '即將發車')
                              : row.state === 'ok'
                                ? h('span.ok', {}, '準點')
                                : '',
                    ),
                  ),
                  h(
                    'td.to',
                    {},
                    h('b', {}, row.end ? '本站終點' : `往${row.to}`, row.via ? h('small', {}, `經${row.via}`) : ''),
                    h(
                      'span.what',
                      {},
                      iconSvg(run.kind, 13),
                      h('b.no', { style: `color:var(--k-${run.kind})` }, run.train.no),
                      h('span', {}, kindInfo.get(run.kind)!.name),
                      special(app, run),
                    ),
                  ),
                  h('td.extra', {}, ...callExtras.map((f) => f(app, run, c, i))),
                );
              }),
            ),
          )
        : h('p.empty', {}, '接下來五小時沒有列車停靠這一側。'),
    );
  };
  // the running text moves by single lamps, 23 a second: no need for more pictures than that
  const roll = () => {
    if (screen && !document.hidden) screen.roll(performance.now());
  };
  const beat = calm || !has ? undefined : setInterval(roll, 43);
  show(track);
  tick();
  app.open(
    platformName(app, edge),
    h(
      'div.station.platform',
      {},
      tabs,
      has ? frame : h('p.note.no-pids', {}, '這是沒有站員的車站，查不到月台上有沒有列車資訊顯示器，所以只列出班次。'),
      h('div.list-head', {}, h('span', {}, '接下來停靠這一側的列車')),
      list,
      h(
        'div.actions',
        {},
        h('button.second', { type: 'button', onclick: () => app.selectStation(code) }, '看全站的列車'),
      ),
      h(
        'p.note',
        {},
        basis('official'),
        ' 時刻　',
        basis('estimate'),
        has ? ' 停靠哪一側（虛線框的月台），以及顯示器的樣式與排法' : ' 停靠哪一側（虛線框的月台）',
      ),
    ),
    {
      id: `platform:${code}:${plat}`,
      tick,
      onclose: () => {
        done = true;
        clearInterval(beat);
        screen?.dispose();
      },
    },
  );
}

// 拍車助手: pick a place by the line and see which trains come past next, from which side, and with the sun where.
import { isPhone } from '../core/frame.ts';
import { put } from '../map/map.ts';
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { msOf, shift, shortDate } from '../core/clock.ts';
import { iconSvg } from '../map/macro.ts';
import { along, nearestOn } from '../map/place.ts';
import { markOf, markTag } from './special.ts';
import { OPEN, stateOf } from './status.ts';
import { composing, hitRows, sameHits, seek } from '../core/seek.ts';
import { hms, locate } from '../../../shared/model/engine.ts';
import { lastStop } from '../../../shared/model/cancel.ts';
import { passes, type Pass, type Spot } from '../../../shared/spotting.ts';
import { lit, sun } from '../../../shared/sun.ts';

type P = [number, number];
type Want = 'all' | 'special' | 'fast' | 'local';
const KEY = 'tra-spots',
  WINDOW = 4 * 3600,
  STEP = 25,
  COMPASS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
let spot: Spot | null = null,
  want: Want = 'all',
  side = '';
const saved = (): Spot[] => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Spot[]).filter((s) => s && typeof s.a === 'string');
  } catch {
    return [];
  }
};
const same = (p: Spot, q: Spot) => p.a === q.a && p.b === q.b && Math.abs((p.f ?? 0) - (q.f ?? 0)) < 0.02;
const keep = (s: Spot) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([s, ...saved().filter((x) => !same(x, s))].slice(0, 8)));
  } catch {
    /* private mode */
  }
};
/** The place nearest to a point on the map: a station if it is close to one, otherwise a point on the line. */
export function nearestSpot(app: App, at: P): { spot: Spot; m: number } {
  let best = { f: 0, m: Infinity, a: '', b: '', len: 1 };
  for (const s of app.data.net.data.sections) {
    const r = nearestOn(s.p, at);
    if (r.m < best.m) best = { f: r.f, m: r.m, a: s.a, b: s.b, len: s.m };
  }
  const d = best.f * best.len,
    e = (1 - best.f) * best.len,
    near = d < 150 ? best.a : e < 150 ? best.b : '';
  return {
    spot: near && !app.data.net.stations.get(near)?.signal ? { a: near } : { a: best.a, b: best.b, f: best.f },
    m: best.m,
  };
}
export const spotHash = () => (spot ? `${spot.a}${spot.b ? `-${spot.b}-${(spot.f ?? 0).toFixed(3)}` : ''}` : '');
/** Where the place is and which way the line runs there, as the bearing from a towards b (or its first neighbour). */
function lay(app: App, s: Spot): { p: P; bearing: number } {
  const { net } = app.data,
    b = s.b ?? net.neighbours(s.a)[0],
    { s: sec, rev } = net.section.get(`${s.a}>${b}`)!,
    f = s.b ? (s.f ?? 0) : 0.02,
    r = along(sec.p, rev ? 1 - f : f),
    k = rev ? -1 : 1;
  return {
    p: s.b ? r.p : net.stations.get(s.a)!.p,
    bearing: (Math.atan2(r.q[0] * k * Math.cos((r.p[1] * Math.PI) / 180), r.q[1] * k) * 180) / Math.PI,
  };
}
export function nameOf(app: App, s: Spot): string {
  if (!s.b) return `${app.name(s.a)}站`;
  const len = app.data.net.section.get(`${s.a}>${s.b}`)!.s.m,
    d = (s.f ?? 0) * len,
    near = d <= len / 2;
  return `${app.name(s.a)}與${app.name(s.b)}之間，離${app.name(near ? s.a : s.b)} ${(Math.min(d, len - d) / 1000).toFixed(1)} 公里`;
}
/** The pin on the map; null takes it away. */
export function pin(app: App, s: Spot | null) {
  put(
    app.map,
    'spot',
    s ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lay(app, s).p } }] : [],
  );
}

export function spotPanel(app: App, start?: string | Spot) {
  const { data } = app,
    known = (c?: string) => !!c && data.net.stations.has(c);
  if (typeof start === 'string') {
    const [a, b, f] = start.split('-');
    if (known(a) && (!b || data.net.section.has(`${a}>${b}`)))
      spot = b ? { a, b, f: Math.max(0, Math.min(1, +f || 0)) } : { a };
  } else if (start) spot = start;
  const input = h('input', {
      type: 'text',
      placeholder: '輸入站名',
      'aria-label': '拍車地點，輸入站名',
      autocomplete: 'off',
      enterkeyhint: 'search',
    }),
    hits = h('div.matches', { hidden: true }),
    where = h('p.spot-name', {}),
    light = h('p.note', {}),
    ways = h('div.tabs', { role: 'group', 'aria-label': '方向' }),
    list = h('div.passes', { 'aria-live': 'off' }),
    result = h('div', { hidden: true }),
    recent = h('div', {});
  let limit = STEP,
    sig = '',
    rows: { at: number; el: HTMLElement }[] = [];
  const set = (s: Spot, fly = false) => {
    spot = s;
    side = '';
    limit = STEP;
    sig = '';
    keep(s);
    input.value = '';
    hits.hidden = true;
    input.blur();
    pin(app, s);
    tick();
    if (fly) {
      app.fly({ center: lay(app, s).p, zoom: Math.max(app.map.getZoom(), 14.5) });
      app.sheet(1);
    }
  };
  const fillHits = (e?: Event) => {
    const raw = input.value;
    if (!raw.trim()) {
      hits.hidden = true;
      delete hits.dataset.hits;
      return;
    }
    const l = seek(app, raw, 7),
      sig = l.length ? sameHits(l) : raw;
    if (!hits.hidden && (hits.dataset.hits === sig || (!l.length && e && composing(e)))) return;
    hits.dataset.hits = sig;
    hits.hidden = false;
    hits.replaceChildren(
      ...(l.length
        ? hitRows(app, l, (c) => set({ a: c }, true))
        : [h('p.empty', {}, `找不到「${raw.trim()}」。可以輸入站名或注音，也可以直接點地圖上的鐵路。`)]),
    );
  };
  input.addEventListener('input', fillHits);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !composing(e)) hits.querySelector('button')?.click();
  });
  const mine = () => {
    if (!navigator.geolocation) {
      app.toast('這個瀏覽器不提供位置');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        const r = nearestSpot(app, [c.longitude, c.latitude]);
        if (r.m > 30000) app.toast('你的位置附近沒有臺鐵路線');
        else {
          set(r.spot, true);
          app.toast(
            `離你最近的軌道約 ${r.m >= 1000 ? `${(r.m / 1000).toFixed(1)} 公里` : `${Math.round(r.m / 10) * 10} 公尺`}`,
          );
        }
      },
      () => app.toast('沒有取得位置。可以輸入站名，或點地圖上的鐵路。'),
      { timeout: 8000, maximumAge: 60000 },
    );
  };
  const kinds = h(
    'select',
    {
      'aria-label': '只看哪些車',
      onchange: () => {
        want = kinds.value as Want;
        limit = STEP;
        sig = '';
        tick();
      },
    },
    ...(
      [
        ['all', '全部列車'],
        ['special', '觀光、專開與加班'],
        ['fast', '對號列車'],
        ['local', '區間車與區間快'],
      ] as const
    ).map(([v, t]) => h('option', { value: v, selected: want === v }, t)),
  );
  const fits = (r: Run) =>
    want === 'all' ||
    (want === 'special' ? !!markOf(app, r) : (r.kind === 'local' || r.kind === 'fastlocal') === (want === 'local'));

  /** `open`: the line ahead is closed or the train has stopped reporting, so nobody can say when it comes. */
  interface Row {
    p: Pass;
    run: Run;
    ms: number;
    /** By the timetable, without today's delay. */ due: number;
    est: boolean;
    open: string;
  }
  const gather = (): Row[] => {
    if (!spot) return [];
    const { clock, control } = app,
      out: Row[] = [];
    for (const [date, add] of [
      [clock.date, 0],
      [shift(clock.date, -1), -86400],
      [shift(clock.date, 1), 86400],
    ] as const) {
      if (!data.has(date) || (add > 0 && clock.sec + WINDOW < 86400)) continue;
      const runs = data.day(date);
      for (const p of passes(
        runs.map((r) => r.train),
        spot,
      )) {
        const run = runs[p.x],
          late = control.held(run) || control.unsure(run) ? app.delayOf(run) : control.lateAt(run, p.i),
          t = p.t + add + late;
        const open = add > 0 ? '' : control.openAt(run, p.i, !!spot.b),
          here = open ? locate(run.train, clock.sec - add - app.delayOf(run)) : null;
        if (here && (here.kind === 'stop' ? here.at : here.from) > p.i) continue; // it is past already
        if ((t < clock.sec - 20 && !(open && here)) || t > clock.sec + WINDOW || !fits(run)) continue;
        out.push({
          p,
          run,
          ms: msOf(clock.date, t),
          due: msOf(clock.date, p.t + add),
          est: !!spot.b || p.how === 'pass',
          open,
        });
      }
    }
    return out.sort((p, q) => p.ms - q.ms);
  };
  const toward = (p: Pass) => p.to ?? '';
  const preview = (r: Row, head: number) => {
    app.follow = false;
    app.clock.set(r.due - 14_000);
    /* away from now, trains run by the timetable */ if (app.clock.speed > 1 || !app.clock.playing)
      app.clock.setSpeed(1);
    app.selected = r.run.key;
    app.fly({ center: lay(app, spot!).p, zoom: 18, pitch: 62, bearing: head + 180 + 24 });
    app.sheet(0);
    app.toast(`${r.run.train.no} 次表定約 ${hms(Math.round(app.clock.sec + 14))} 經過，時間已調到它來之前`);
  };
  const fill = () => {
    const s = spot;
    result.hidden = !s;
    if (!s) {
      const l = saved();
      recent.replaceChildren(
        h('p.hint', {}, '點地圖上的鐵路或車站，就會列出接下來經過那裡的車。'),
        l.length ? h('h3', {}, '最近看過') : '',
        ...l.map((x) => h('button.again', { type: 'button', onclick: () => set(x, true) }, nameOf(app, x))),
      );
      return;
    }
    recent.replaceChildren();
    const { p: pos, bearing } = lay(app, s),
      all = gather(),
      sides = [...new Set(all.map((r) => toward(r.p)))]
        .filter(Boolean)
        .sort((x, y) => Number(x === s.b) - Number(y === s.b)),
      shown = all.filter((r) => !side || toward(r.p) === side);
    where.textContent = nameOf(app, s);
    const now = sun(app.clock.ms, pos[1], pos[0]);
    light.textContent =
      now.alt < -0.8
        ? '太陽已經下山，要拍得靠車燈和月台燈光。'
        : `太陽在${compass(now.az)}方，高 ${Math.max(0, Math.round(now.alt))} 度。順光是太陽照在車頭上，逆光是從車尾來。`;
    const tab = (k: string, t: string) =>
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': String(side === k),
          onclick: () => {
            side = k;
            limit = STEP;
            fill();
          },
        },
        t,
      );
    ways.hidden = sides.length < 2;
    ways.replaceChildren(tab('', '全部'), ...sides.slice(0, 4).map((c) => tab(c, `往${app.name(c)}`)));
    rows = [];
    list.replaceChildren(
      ...shown.slice(0, limit).map((r) => {
        const { run, p } = r,
          m = markOf(app, run),
          cut = app.control.cutAt(run),
          end = cut > 0 ? lastStop(run.train.calls, cut) : Infinity,
          off = app.control.cancelled(run) || p.i + (s.b ? 1 : 0) > end || p.i < app.control.fromAt(run),
          st = stateOf(app, run),
          sec = ((r.ms + 288e5) % 864e5) / 1000;
        const heading = p.to
            ? s.b
              ? p.to === s.b
                ? bearing
                : bearing + 180
              : turnTo(app, s.a, p.to)
            : p.from
              ? turnTo(app, s.a, p.from) + 180
              : bearing,
          at = sun(r.ms, pos[1], pos[0]),
          l = lit(at, heading),
          sunny =
            l.facing === 'low'
              ? '天黑'
              : l.facing === 'front'
                ? '順光'
                : l.facing === 'back'
                  ? '逆光'
                  : `側光，太陽在${compass(at.az)}側`;
        const how =
            p.how === 'stop'
              ? `停車到 ${hms(sec + p.out - p.t)}`
              : p.how === 'start'
                ? '從這站發車'
                : p.how === 'end'
                  ? '終點站'
                  : `${s.b ? '' : '通過，'}時速約 ${Math.round(p.v * 3.6)} 公里`,
          count = h('span.pass-in', {});
        if (!off && !r.open) rows.push({ at: r.ms, el: count });
        else if (!off) count.textContent = '時間未定';
        return h(
          `article.pass${off ? '.off' : ''}${m && m.kind !== 'extra' ? '.gold' : ''}`,
          {},
          h(
            'button.pass-main',
            { type: 'button', title: '看這班車', onclick: () => app.selectRun(run, { fly: true }) },
            h(
              'span.pass-time',
              {},
              h(
                'b.no',
                {},
                off ? h('s', {}, hms(r.p.t)) : r.open ? `表定 ${hms(r.p.t)}` : `${r.est ? '約 ' : ''}${hms(sec)}`,
              ),
              count,
            ),
            h(
              'span.pass-what',
              {},
              h(
                'span.line-head',
                {},
                iconSvg(run.kind, 16),
                h('b.no', { style: `color:var(--k-${run.kind})` }, run.train.no),
                m ? markTag(m) : '',
                h('span', {}, `往${app.name(run.train.calls.at(-1)!.c)}`),
              ),
              h(
                'small',
                {},
                `${data.rolling.sets[data.rolling.of(run).id].name}，${p.to ? `往${app.name(p.to)}方向，` : ''}${how}`,
              ),
              off
                ? h('span.run-state.off', {}, st.phase === 'off' ? '停駛' : '這一段取消，不會經過')
                : r.open
                  ? h('span.run-state.late', {}, `${OPEN[r.open] ?? r.open}，到這裡的時間未定`)
                  : h(
                      'small',
                      {},
                      sunny,
                      st.tone === 'late' || st.tone === 'ok'
                        ? h(`span.run-state.${st.tone}`, {}, `　${st.phase === 'on' ? st.text : ''}`)
                        : '',
                    ),
            ),
          ),
          off || r.open
            ? ''
            : h(
                'button.second',
                { type: 'button', title: '把時間調到它來之前，鏡頭移到這裡', onclick: () => preview(r, heading) },
                '看當時',
              ),
        );
      }),
      shown.length > limit
        ? h(
            'button.second.more',
            {
              type: 'button',
              onclick: () => {
                limit += STEP;
                fill();
              },
            },
            `再看 ${Math.min(STEP, shown.length - limit)} 班`,
          )
        : '',
      shown.length
        ? ''
        : h('p.empty', {}, `接下來 ${WINDOW / 3600} 小時沒有符合的車。可以把時間軸往前拉，或改選「全部列車」。`),
    );
    count();
  };
  const count = () => {
    for (const r of rows) {
      const s = Math.round((r.at - app.clock.ms) / 1000),
        t =
          s <= 5
            ? '現在'
            : s < 60
              ? `${s} 秒後`
              : s < 3600
                ? `${Math.round(s / 60)} 分後`
                : `${Math.floor(s / 3600)} 時 ${Math.round((s % 3600) / 60)} 分後`;
      if (r.el.textContent !== t) r.el.textContent = t;
    }
  };
  const tick = () => {
    const k = `${app.clock.date}|${Math.floor(app.clock.sec / 15)}|${app.liveState?.got}|${app.control.stopsKey()}|${app.data.liveOn}`;
    if (k !== sig) {
      sig = k;
      fill();
    } else count();
  };
  result.append(
    h('div.spot-head', {}, where, light),
    ways,
    h('div.filters', {}, h('label', {}, '只看 ', kinds)),
    list,
    h(
      'p.note',
      {},
      basis('official'),
      ' 停靠時刻。',
      basis('estimate'),
      ' 通過時刻、速度與車型，可能差一兩分鐘，拍車請提早準備。請站在月台或安全的地方，不要進入軌道範圍。',
    ),
  );
  app.open(
    '拍車助手',
    h(
      'div.spot',
      {},
      h('div.row', {}, input, h('button.second', { type: 'button', onclick: mine }, '用我的位置')),
      hits,
      recent,
      result,
    ),
    { id: 'spot', tick },
  );
  app.spot = (at, station) => {
    if (station) {
      set({ a: station });
      return true;
    }
    const r = nearestSpot(app, at),
      near = (40075016.686 * Math.cos((at[1] * Math.PI) / 180)) / (512 * 2 ** app.map.getZoom());
    if (r.m > near * 34) return false;
    set(r.spot);
    return true;
  };
  if (spot) pin(app, spot);
  tick();
  if (!spot && isPhone()) app.sheet(0);
}
/** Bearing of the line as it leaves one station for the next. */
const turnTo = (app: App, a: string, b: string) => {
  const { s, rev } = app.data.net.section.get(`${a}>${b}`)!,
    r = along(s.p, rev ? 0.98 : 0.02),
    k = rev ? -1 : 1;
  return (Math.atan2(r.q[0] * k * Math.cos((r.p[1] * Math.PI) / 180), r.q[1] * k) * 180) / Math.PI;
};

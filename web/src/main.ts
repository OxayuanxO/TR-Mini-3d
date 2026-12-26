import { askClock, nowMs } from './core/now.ts';
import { ZOOM } from '../../shared/config.ts';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import './ui/style.css';
import { $, h } from './core/dom.ts';
import { Clock, dateOf, msOf, shift, shortDate } from './core/clock.ts';
import { Data, KINDS, type Run } from './core/data.ts';
import { createMap, ISLAND, islandFit, put } from './map/map.ts';
import { MacroView } from './map/macro.ts';
import { place } from './map/place.ts';
import { CourseLine } from './map/course.ts';
import { TimeBar } from './ui/timebar.ts';
import { legend, searchBox, stationPanel } from './ui/panels.ts';
import { lateKey, lateMark } from './live/late.ts';
import { crossingPanel, titleOf } from './scene/crossing/panel.ts';
import type { Crossing } from '../../shared/crossing.ts';
import { trainPanel } from './ui/train.ts';
import { HoverTip } from './ui/hover.ts';
import { makeSheet } from './ui/sheet.ts';
import { kindInfo } from './core/data.ts';
import { NoLive } from './live/live.ts';
import { install as installCorrections } from './ui/correct.ts';
import { LiveControl } from './live/control.ts';
import { livePanel } from './live/settings.ts';
import { Diagram } from './ui/diagram.ts';
import { install as installYields, yieldPanel } from './ui/yields.ts';
import { compareHash, comparePanel } from './ui/compare.ts';
import { markOf, specialPanel } from './ui/special.ts';
import { tripHash, tripPanel } from './ui/trip.ts';
import { backGesture } from './core/back.ts';
import { pin, spotHash, spotPanel } from './ui/spot.ts';
import { aboutPanel } from './ui/about.ts';
import { noticeBar } from './live/notices.ts';
import { firstVisit, welcome } from './ui/welcome.ts';
import { applyTheme, dark, scene as colours } from './core/theme.ts';
import { Relief } from './map/relief.ts';
import { Sky } from './map/sky.ts';
import { Cab } from './ui/cab.ts';
import { lookMenu } from './ui/look.ts';
import { Here, svg } from './map/here.ts';
import { offline, startPwa } from './core/pwa.ts';

applyTheme();
import type { Micro } from './scene/micro.ts';
import { Departures } from './core/departures.ts';
import type { App } from './core/app.ts';
import { handheld, onPower, pause, power, sharpness, STILL } from './core/power.ts';
import type { Edge } from './scene/station/panel.ts';

const ui = $('#ui'),
  data = new Data(),
  clock = new Clock(),
  params = new URLSearchParams(location.hash.slice(1));
async function boot() {
  const loading = $('.loading');
  try {
    await data.load();
  } catch (e) {
    loading.textContent = `無法載入資料。${(e as Error).message}。請確認網路連線後重新整理。`;
    loading.classList.add('error');
    return;
  }
  loading.remove();

  const cam = params.get('v')?.split(',').map(Number),
    camera =
      cam?.length === 5 && cam.every(Number.isFinite)
        ? { center: [cam[0], cam[1]] as [number, number], zoom: cam[2], bearing: cam[3], pitch: cam[4] }
        : undefined;
  const d = params.get('d'),
    t = params.get('t');
  if (d && data.has(d)) {
    const [hh, mm, ss] = (t ?? '8:00').split(':').map(Number);
    clock.set(msOf(d, hh * 3600 + (mm || 0) * 60 + (ss || 0)));
  }
  let map: ReturnType<typeof createMap>;
  try {
    map = createMap(data.net, camera);
  } catch {
    ui.append(
      h(
        'div.loading.error',
        { role: 'alert' },
        h(
          'p',
          {},
          '這個瀏覽器沒有開啟 WebGL 2，畫不出地圖。',
          h('br'),
          '請開啟瀏覽器設定裡的「硬體加速」，或改用最新版的 Chrome、Edge、Firefox、Safari。',
        ),
      ),
    );
    return;
  }
  const busy = new Map<string, number>();
  for (const r of data.day(data.dates.at(-1)!).concat(data.day(data.dates[0])))
    if (r.kind !== 'local') for (const c of r.train.calls) if (!c.pass) busy.set(c.c, (busy.get(c.c) ?? 0) + 1);
  const macro = new MacroView($('#overlay'), map, data.net, busy);
  let panelTick: (() => void) | undefined,
    panelClose: (() => void) | undefined,
    panelId = '',
    crossing: Crossing | null = null,
    side: Edge | null = null;
  /** What a train or station was opened from, one step after another, to go back to. */ let trail: {
      id: string;
      text: string;
      go: () => void;
    }[] = [],
    shown: Run | null = null;
  const panel = h('aside.panel', { hidden: true }),
    toastEl = h('p.toast', { role: 'status', hidden: true });

  const isPhone = () => matchMedia('(max-width: 760px)').matches;
  /** Where the camera should look: the 3D train when it is shown, otherwise its place on the national line. */
  const centreOf = (a: ReturnType<Data['active']>[number]): [number, number] => {
    const s = app.micro?.shown.find((x) => x.a.run.key === a.run.key);
    if (!s) return place(data.net, a.run.train, a.where).p;
    // further out the middle of the train, close by its front; on a viaduct the aim is raised to the height of the train
    const f = 0.5 - 0.44 * Math.max(0, Math.min(1, (map.getZoom() - 16) / 2)),
      at = (k: 0 | 1 | 2) => s.head[k] + (s.tail[k] - s.head[k]) * f,
      lat = (Math.atan(Math.exp((0.5 - at(1)) * 2 * Math.PI)) * 360) / Math.PI - 90;
    const lift = ((at(2) + 2) * Math.tan((map.getPitch() * Math.PI) / 180)) / 111320,
      b = (map.getBearing() * Math.PI) / 180;
    return [at(0) * 360 - 180 + (lift * Math.sin(b)) / Math.cos((lat * Math.PI) / 180), lat + lift * Math.cos(b)];
  };
  /** Keeps what we follow in the part of the map that no panel covers. */
  const padding = () => {
    const small = isPhone(),
      open = !panel.hidden;
    return {
      top: 0,
      right: 0,
      left: open && !small ? 362 : 0,
      bottom:
        open && small && !diagram.open
          ? Math.min(parseFloat(panel.style.getPropertyValue('--sheet-h')) || panel.offsetHeight, innerHeight * 0.5)
          : 0,
    };
  }; // where the sheet is going, not where it is on its way there
  const fitTo = (pts: [number, number][]) => {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]),
      pad = padding(),
      now = map.getPadding();
    app.follow = false;
    flyUntil = performance.now() + 900;
    const told = document.querySelector('.notices:not([hidden])')?.getBoundingClientRect().bottom ?? 0; // the bar with TRA's notices covers the map too
    map.fitBounds(
      [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ],
      {
        padding: {
          top: Math.max(
            header.offsetHeight + 40,
            told + 28,
            isPhone() ? document.querySelector('.map-keys')!.getBoundingClientRect().bottom + 22 : 0,
          ),
          bottom: pad.bottom + (isPhone() ? 24 : 118) - now.bottom!,
          left: pad.left + 40 - now.left!,
          right: 60,
        },
        maxZoom: 13.5,
        pitch: 0,
        bearing: 0,
        duration: 850,
      },
    );
  };
  const cameFrom = (id: string) => {
    const [kind, code] = id.split(':'),
      run = shown,
      c = crossing,
      s = side,
      to = (text: string, go: () => void) => ({ id, text, go });
    return kind === 'crossing' && c
      ? to(titleOf(c), () => app.selectCrossing(c))
      : kind === 'platform' && s
        ? to(`${app.name(s.code)}站月台`, () => app.selectPlatform(s))
        : kind === 'station'
          ? to(`${app.name(code)}站`, () => app.selectStation(code))
          : kind === 'train' && run
            ? to(`${run.train.no} 次`, () => app.selectRun(run))
            : kind === 'trip'
              ? to('查詢結果', () => tripPanel(app))
              : kind === 'spot'
                ? to('拍車助手', () => spotPanel(app))
                : kind === 'special'
                  ? to('特殊車', () => specialPanel(app, diagram))
                  : kind === 'compare'
                    ? to('改點比較', () => comparePanel(app, diagram))
                    : null;
  };
  const app: App = {
    data,
    clock,
    map,
    live: new NoLive(),
    liveState: null,
    micro: null,
    due: null,
    control: null as unknown as LiveControl,
    sky: null as unknown as Sky,
    relief: null as unknown as Relief,
    ghost: null,
    pick: null,
    spot: null,
    selected: null,
    follow: false,
    hidden: new Set(),
    name: (c) => data.net.stations.get(c)?.n ?? c,
    delayOf: (r) => control.delayOf(r),
    selectRun(r, opts = {}) {
      if (opts.near) opts.fly = true;
      app.selected = r?.key ?? null;
      if (r === null || opts.fly) diagram.highlight.clear();
      if (!r) return;
      const sec = clock.sec + (r.date === clock.date ? 0 : 86400),
        on = sec >= r.train.start - 60 && sec <= r.train.end + 60;
      if (!on && opts.fly) {
        const t0 = r.train.calls[0].dep;
        clock.set(msOf(shift(r.date, t0 >= 86400 ? 1 : 0), (t0 % 86400) - 20));
        app.toast(`已跳到 ${r.train.no} 次發車前`);
      }
      if (opts.panel !== false) {
        trainPanel(app, r);
        shown = r;
      }
      if (opts.fly) {
        app.follow = true;
        const a = data.active(clock.date, clock.sec, app.delayOf).find((x) => x.run.key === r.key);
        if (a && opts.near) {
          const { q } = place(data.net, r.train, a.where),
            head = (Math.atan2(q[0] * Math.cos((map.getCenter().lat * Math.PI) / 180), q[1]) * 180) / Math.PI,
            ms = map.getZoom() > 15 ? 900 : 2200;
          flyUntil = performance.now() + ms + 50;
          map.flyTo({
            padding: padding(),
            center: centreOf(a),
            zoom: isPhone() ? 19.2 : 19.8,
            pitch: 66,
            bearing: head + 180 + 32,
            duration: ms,
          });
        } else if (a) {
          flyUntil = performance.now() + 750;
          map.easeTo({ padding: padding(), center: centreOf(a), zoom: Math.max(map.getZoom(), 11), duration: 700 });
        }
      }
    },
    selectStation(c, opts = {}) {
      app.follow = false;
      app.selected = null;
      stationPanel(app, c);
      if (opts.fly)
        map.flyTo({
          padding: padding(),
          center: data.net.stations.get(c)!.p,
          zoom: Math.max(map.getZoom(), 14),
          duration: 900,
        });
    },
    selectCrossing(c) {
      crossing = c;
      app.follow = false;
      app.selected = null;
      crossingPanel(app, c);
      showUp(c.p);
    },
    selectPlatform(e, at) {
      side = e;
      app.follow = false;
      app.selected = null;
      void import('./scene/station/panel.ts').then((m) => {
        if (side !== e) return;
        m.platformPanel(app, e, (x) => {
          side = x;
        });
        if (at) showUp(at);
      });
    },
    open(title, body, opts = {}) {
      const same = panelId !== '' && panelId === opts.id,
        inner = /^(train|station):/.test(opts.id ?? '');
      // a train or station opened from a search keeps a way back to it, and its route on the map
      const id = opts.id ?? '',
        from = !inner || same || !panelId ? null : cameFrom(panelId);
      trail = !inner ? [] : trail.at(-1)?.id === id ? trail.slice(0, -1) : from ? [...trail.slice(-9), from] : trail;
      const back = trail.at(-1);
      app.pick = app.spot = null;
      if (!inner && opts.id !== 'spot') pin(app, null);
      if (!inner && opts.id !== 'trip') app.route(null);
      if (!same) {
        const f = panelClose;
        panelClose = undefined;
        if (f && !opts.id?.startsWith('train:')) f();
      }
      panelId = opts.id ?? '';
      panelTick = opts.tick;
      panelClose = opts.onclose;
      panel.classList.toggle('wide', !!opts.wide);
      panel.replaceChildren(
        h(
          'header',
          {},
          back ? h('button.back', { type: 'button', onclick: back.go }, `‹ ${back.text}`) : '',
          h('h2', {}, title),
          h('button.close', { type: 'button', 'aria-label': '關閉', onclick: () => app.close() }, '×'),
        ),
        h('div.body', {}, body),
      );
      sheet.fresh(!same);
      panel.hidden = false;
      document.body.classList.add('has-panel');
    },
    close() {
      const f = panelClose;
      panelClose = panelTick = undefined;
      panelId = '';
      trail = [];
      app.pick = app.spot = null;
      pin(app, null);
      app.route(null);
      panel.hidden = true;
      document.body.classList.remove('has-panel');
      f?.();
    },
    frame(pts) {
      if (app.riding()) app.leave();
      app.selected = null;
      app.sheet(0);
      fitTo(pts);
    },
    route(legs, fit) {
      const lines = (legs ?? []).map(({ run, i, j }) => ({
        type: 'Feature' as const,
        properties: { color: kindInfo.get(run.kind)!.color },
        geometry: {
          type: 'MultiLineString' as const,
          coordinates: run.train.calls
            .slice(i, j)
            .map((c, k) => data.net.section.get(`${c.c}>${run.train.calls[i + k + 1].c}`)!.s.p),
        },
      }));
      if (!put(map, 'trip', lines)) {
        if (legs) map.once('idle', () => app.route(legs, fit));
        return;
      }
      if (fit && lines.length) fitTo(lines.flatMap((f) => f.geometry.coordinates.flat() as [number, number][]));
    },
    ride: (r) => cab.enter(r),
    riding: () => !!cab.run,
    leave: () => cab.leave(),
    showing: () => (panel.hidden ? '' : panelId),
    overview() {
      flyUntil = performance.now() + 950;
      const now = map.getPadding(),
        p = islandFit().padding;
      map.fitBounds(ISLAND, {
        padding: {
          top: p.top - now.top!,
          bottom: p.bottom - now.bottom!,
          left: p.left - now.left!,
          right: p.right - now.right!,
        },
        pitch: 0,
        bearing: 0,
        duration: 900,
      });
    },
    platformSpot: (code) =>
      app.micro?.platformSpot(code, (x, y) => {
        const hit = under(x, y, true);
        return !hit.train && !hit.station;
      }) ?? null,
    tour(more) {
      import('./ui/guide.ts')
        .then((m) => m.guide(app, () => trains, more))
        .catch((e: Error) => app.toast(`引導載入失敗：${e.message}`));
    },
    showCourse() {
      course.update(trains);
      const pts = course.points();
      if (pts.length) {
        app.sheet(0);
        fitTo(pts);
      }
    },
    sheet: (level) => sheet.set(level),
    gallery(id) {
      import('./ui/gallery.ts')
        .then((m) => m.openGallery(app, id))
        .catch((e: Error) => app.toast(`車輛圖鑑載入失敗：${e.message}`));
    },
    fly(to) {
      flyUntil = performance.now() + 1100;
      map.flyTo({ padding: padding(), ...to, duration: 1000 });
    },
    toast(text, ms = 3500) {
      toastEl.textContent = text;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.hidden = true;
      }, ms);
    },
  };
  const sheet = makeSheet(panel),
    course = new CourseLine(app),
    control = new LiveControl(app),
    diagram = new Diagram(app),
    notices = noticeBar(app);
  app.control = control;
  const sky = (app.sky = new Sky(app)),
    relief = (app.relief = new Relief(app, map)),
    cab = new Cab(app),
    here = new Here(app, padding);
  $('#overlay').after(here.el);
  installCorrections();
  installYields(app, diagram);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const bar = new TimeBar(clock, data);
  bar.daylight = () => sky.today();
  const lateOn = lateMark(app),
    late = lateKey(
      app,
      () => trains,
      lateOn,
      (on) => {
        macro.focus = on;
        dirty = true;
      },
    ),
    leg = legend(app, KINDS, () => specialPanel(app, diagram, 'tour'));
  macro.mark = (r) => markOf(app, r);
  macro.late = lateOn.of;
  const stale = dateOf(nowMs()) > shift(dateOf(Date.parse(data.status.lastFetch)), 1);
  const dataText = h('span', {});
  /** How new the timetable is, and, once it has run out, which day stands in for the one shown. */
  const showData = () => {
    const from = data.lent.get(clock.date),
      text = from
        ? `時刻表只到 ${shortDate(lastKnown)}，借用 ${shortDate(from)} 的班次`
        : `${offline() ? '離線中，' : ''}時刻表資料 ${data.status.published.slice(0, 10)}`;
    if (dataText.textContent !== text) {
      dataText.textContent = text;
      dataText.className = from || stale ? 'stale' : '';
    }
  };
  const modeText = h('span.mode-live', {}, app.live.label),
    mode = h(
      'div.mode',
      {},
      h('button', { type: 'button', title: '即時資料設定', onclick: () => livePanel(control) }, modeText),
      h(
        'button',
        { type: 'button', title: '資料來源與標示說明', onclick: () => aboutPanel(app) },
        h('span.mode-data', {}, dataText, '，非臺鐵官方'),
      ),
    );
  const lastKnown = data.dates.filter((x) => !data.lent.has(x)).at(-1)!;
  const showMode = () => {
    showData();
    const x = control.status();
    if (modeText.textContent !== x.text) modeText.textContent = x.text;
    modeText.classList.toggle('stale', x.warn);
  };
  control.onchange = showMode;
  const diagramBtn = h(
    'button.rest',
    {
      type: 'button',
      'aria-pressed': 'false',
      onclick: () => {
        nav.classList.remove('open');
        moreBtn.setAttribute('aria-expanded', 'false');
        diagram.toggle();
      },
    },
    '運行圖',
  );
  diagram.onchange = () => diagramBtn.setAttribute('aria-pressed', String(diagram.open));
  // on a phone four of them are folded away behind 更多
  const tool = (spec: 'button' | 'button.rest', text: string, f: () => void) =>
    h(
      spec,
      {
        type: 'button',
        onclick: () => {
          nav.classList.remove('open');
          moreBtn.setAttribute('aria-expanded', 'false');
          f();
        },
      },
      text,
    );
  const moreBtn = h(
    'button.more-tools',
    {
      type: 'button',
      'aria-expanded': 'false',
      onclick: () => moreBtn.setAttribute('aria-expanded', String(nav.classList.toggle('open'))),
    },
    '更多',
  );
  const nav: HTMLElement = h(
    'nav.tools',
    { 'aria-label': '時刻表工具' },
    tool('button', '乘車查詢', () => tripPanel(app)),
    diagramBtn,
    tool('button', '今日特殊車', () => specialPanel(app, diagram)),
    tool('button', '拍車助手', () => spotPanel(app)),
    tool('button.rest', '車輛圖鑑', () => app.gallery()),
    moreBtn,
    tool('button.rest', '待避與交會', () => yieldPanel(app, diagram)),
    tool('button.rest', '改點比較', () => comparePanel(app, diagram)),
  );
  const glass = h(
    'button.glass',
    {
      type: 'button',
      hidden: true,
      'aria-pressed': 'false',
      'aria-label': '地面透視',
      title: '地面透視：看地下的月台與隧道',
      onclick: () => {
        glassAuto = false;
        setGlass(!app.micro!.glass);
      },
    },
    svg(
      '',
      '0 0 24 24',
      '<path d="M12 3.6 3.6 8.4 12 13.2l8.4-4.8z" stroke-dasharray="2.6 3.4"/><path d="M3.6 14.6 12 19.4l8.4-4.8"/>',
    ),
  );
  let glassAuto = true,
    wasDeep = false,
    microLoading = false,
    labels: typeof import('./scene/microlabels.ts') | null = null;
  const setGlass = (on: boolean) => {
    if (!app.micro) return;
    app.micro.glass = on;
    glass.setAttribute('aria-pressed', String(on));
    for (const [id, prop, v] of [
      ['building', 'fill-opacity', on ? 0.15 : 0.9],
      ['road-minor', 'line-opacity', on ? 0.3 : 1],
      ['road-major', 'line-opacity', on ? 0.3 : 1],
    ] as const)
      if (map.getLayer(id)) map.setPaintProperty(id, prop, v);
  };
  /** The 3D code is only fetched once someone zooms in. */
  const loadMicro = async () => {
    if (microLoading || map.getZoom() < ZOOM.load || !map.getSource('spot')) return;
    microLoading = true;
    try {
      const [m, l] = await Promise.all([import('./scene/micro.ts'), import('./scene/microlabels.ts')]);
      labels = l;
      const layer: Micro = new m.Micro(data, data.rolling);
      map.addLayer(layer as never);
      map.addLayer(layer.top as never);
      app.micro = layer;
      {
        const due = (app.due = new Departures(app));
        layer.feed = (code, track) => due.at(code, track);
      }
      sky.onchange((l) => layer.light(l));
    } catch (e) {
      microLoading = false;
      app.toast(`3D 畫面載入失敗：${(e as Error).message}`);
    }
  };
  // the header wraps on narrower screens; what sits below it follows its real height
  const header = h('header.top', {}, h('h1', {}, '台鐵 Mini 3D'), searchBox(app), nav, lookMenu(app));
  new ResizeObserver(() =>
    document.body.style.setProperty('--head', `${Math.round(header.getBoundingClientRect().bottom)}px`),
  ).observe(header);
  ui.append(
    h('div.map-keys', {}, here.button, late.el, glass),
    header,
    notices.el,
    mode,
    leg.el,
    diagram.el,
    panel,
    cab.el,
    bar.el,
    toastEl,
  );
  if (!data.has(clock.date)) {
    clock.set(msOf(data.dates.at(-1)!, 8 * 3600));
    app.toast(`今天的時刻表還沒有資料，先顯示 ${shortDate(data.dates.at(-1)!)}`);
  }

  map.on('dragstart', () => {
    app.follow = false;
  });
  /** What a tap means, whatever of it is on top: a train's number, a station's name, the 3D train itself, then whatever is close by. */
  const under = (x: number, y: number, finger: boolean): ReturnType<MacroView['hit']> => {
    const plate = macro.plate(x, y, finger);
    if (plate) return { train: plate };
    const models = app.micro && map.getZoom() >= ZOOM.near ? app.micro : null,
      body = models && !macro.nameAt(x, y) ? models.pick(x, y) : null;
    if (body) return { train: body };
    const hit = macro.hit(x, y, finger);
    if (!models || hit.train || hit.named) return hit;
    if (hit.station && hit.away! > 11 && edgeAt(x, y)) hit.station = undefined; // on a platform its station's dot is always near
    const near = models.pick(x, y, finger ? 16 : 7);
    return near ? { train: near } : hit;
  };
  /** A picked train that the panel has just covered is brought back into sight. */
  const reveal = (a: ReturnType<Data['active']>[number]) => {
    if (!app.follow) showUp(centreOf(a));
  };
  const showUp = (at: [number, number]) => {
    const p = map.project(at),
      pad = padding(),
      box = map.getContainer();
    if (
      p.x > pad.left + 24 &&
      p.x < box.clientWidth - 24 &&
      p.y > header.offsetHeight + 30 &&
      p.y < box.clientHeight - pad.bottom - 24
    )
      return;
    flyUntil = performance.now() + 550;
    map.easeTo({ center: at, padding: pad, duration: 500 });
  };
  map.on('click', (e) => {
    if (cab.run) return;
    const finger = (e.originalEvent as PointerEvent).pointerType === 'touch';
    if (app.pick) {
      const { station } = macro.hit(e.point.x, e.point.y, finger, true);
      if (station) app.pick(station);
      return;
    }
    const hit = under(e.point.x, e.point.y, finger),
      gate = hit.train || hit.station ? null : gateAt(e.point.x, e.point.y);
    let edge: Edge | null;
    tip.hide();
    if (hit.train) {
      app.selectRun(hit.train.run);
      reveal(hit.train);
    } else if (app.spot?.([e.lngLat.lng, e.lngLat.lat], hit.station)) return;
    else if (hit.station) app.selectStation(hit.station);
    else if (gate) app.selectCrossing(gate);
    else if ((edge = edgeAt(e.point.x, e.point.y, finger))) app.selectPlatform(edge, [e.lngLat.lng, e.lngLat.lat]);
    else if (!panel.hidden && panelId.startsWith('train:')) app.close();
  });
  /** A platform, or the track beside one, from where they are wide enough to be meant. */
  const edgeAt = (x: number, y: number, finger = false): Edge | null =>
    app.micro && map.getZoom() >= 16 ? app.micro.edgeAt(x, y, finger ? 8 : 0) : null;
  const gateAt = (x: number, y: number) =>
    app.micro && map.getZoom() >= 15.5 ? app.micro.gates.pick(x, y, (p) => app.micro!.screen(p)) : null;
  const tip = new HoverTip(app, under);
  map.getContainer().after(tip.el);
  map.on('mousemove', (e) => {
    if (cab.run) return tip.hide();
    const hit = app.pick ? macro.hit(e.point.x, e.point.y, false, true) : under(e.point.x, e.point.y, false);
    const gate =
        !hit.train && !hit.station && !app.pick && !e.originalEvent.buttons ? gateAt(e.point.x, e.point.y) : null,
      edge =
        !hit.train && !hit.station && !gate && !app.pick && !app.spot && !e.originalEvent.buttons
          ? edgeAt(e.point.x, e.point.y)
          : null;
    map.getCanvas().style.cursor = hit.train || hit.station || gate || edge ? 'pointer' : '';
    if (gate) tip.gate(e.point.x, e.point.y, gate);
    else if (edge) tip.platform(e.point.x, e.point.y, edge);
    else tip.move(e.point.x, e.point.y, hit.train, e.originalEvent.buttons > 0);
  });
  map.on('mouseout', () => tip.hide());

  let repaintUntil = 0;
  map.on('sourcedata', () => {
    repaintUntil = performance.now() + 1500;
  }); // make sure late tiles appear even if the map thinks it is idle
  let lastSky = 0,
    lastUi = 0,
    lastHash = 0,
    flyUntil = 0,
    lastSim = 0;
  // Only redraw when something can be seen to move: the camera, a setting, or a train by at least a quarter of a pixel.
  /** `steering`: the camera is being moved along with a train, not by a hand. */
  let dirty = true,
    steering = false,
    lastDraw = 0,
    lastSig = '',
    trains: ReturnType<Data['active']> = [];
  map.on('move', () => {
    if (!steering) {
      dirty = true;
      wake();
    }
  });
  map.on('resize', () => {
    dirty = true;
  });
  void document.fonts.ready.then(() => {
    dirty = true;
  });
  // How long a picture may stay (power.ts): a phone gets fewer than a computer, and where nothing moves both get only as many as blinking lamps need. A phone
  // that was told to give all it has, and cannot draw sixty a second, draws an even thirty: forty with stumbles look worse.
  let halved = false,
    ridden = 0,
    slowSince = 0,
    stirred = 0,
    hand = 0,
    gap = 0,
    capped = false,
    mine = false;
  // While its names fade in and out the map asks for a picture on every beat of the screen. Riding along, ours come steadily anyway, and carry that with them.
  {
    const paint = map.triggerRepaint.bind(map);
    map.triggerRepaint = () => {
      if (mine || !capped) paint();
    };
  }
  const rest = (now: number) => {
    capped = false;
    const { micro } = app,
      along = !!cab.run || (app.follow && !!app.selected);
    if (!along) {
      ridden = 0;
      halved = false;
    } else {
      ridden ||= now;
      const pace = micro?.pace ?? 0;
      if (!handheld || halved || pace < 19.5 || now - ridden < 2500) slowSince = 0;
      else {
        slowSince ||= now;
        if (now - slowSince > 2000) halved = true;
      }
    }
    if (clock.ms === lastSim && !cab.run) return 1000;
    const zoom = map.getZoom();
    if (micro?.lively || micro?.busy) stirred = now;
    if (micro && zoom >= ZOOM.near && now - Math.max(stirred, hand) > 1200) return STILL;
    if (along) {
      const ms = now - hand < 400 ? 10 : halved ? 30 : pause(true); // looking around with a finger stays smooth
      capped = ms >= 30 && now - hand > 1500 && now > flyUntil && !micro?.busy;
      return ms;
    }
    const mpp = (40075016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** zoom);
    return Math.max(pause(false), Math.min(500, (250 * mpp) / (33 * clock.speed)));
  };
  /** Between two pictures that lie far apart the page sleeps, instead of asking sixty times a second whether it is time. A hand on the screen wakes it. */
  let nap: ReturnType<typeof setTimeout> | undefined,
    rested = false;
  const rise = () => {
      nap = undefined;
      rested = true;
      requestAnimationFrame(frame);
    },
    wake = () => {
      if (nap === undefined) return;
      clearTimeout(nap);
      rise();
    };
  const next = () => {
    const now = performance.now(),
      left = Math.min(lastDraw + gap, lastUi + 200) - now;
    if (
      left < 45 ||
      dirty ||
      now < flyUntil ||
      now < control.fadeUntil ||
      now < repaintUntil ||
      now - hand < 1500 ||
      app.micro?.busy ||
      app.micro?.stale ||
      app.micro?.pressing
    )
      requestAnimationFrame(frame);
    else nap = setTimeout(rise, left - 12);
  };
  for (const t of ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const)
    addEventListener(
      t,
      (e) => {
        if (t === 'pointermove' && !(e as PointerEvent).buttons) return;
        hand = performance.now();
        wake();
      },
      { capture: true, passive: true },
    );
  const sharp = () => {
    const to = sharpness(!!cab.run);
    if (app.micro) app.micro.finer(to);
    else if (map.getPixelRatio() !== to) map.setPixelRatio(to);
  };
  let sharpFor = '';
  onPower(() => {
    halved = false;
    dirty = true;
  });
  // Phones take the graphics card away from a page in the background. The map would come back without its railway, so the page starts afresh: the address holds the view.
  let lost = false;
  const again = () => {
    const last = Number(sessionStorage.getItem('tra-again') ?? 0);
    if (Date.now() - last < 30_000) {
      app.toast('這台裝置的顯示資源不足，請關閉其他分頁後重新整理', 60_000);
      return;
    }
    sessionStorage.setItem('tra-again', String(Date.now()));
    location.reload();
  };
  map.on('webglcontextlost', () => {
    if (lost) return;
    lost = true;
    const back = () => {
      if (!document.hidden) setTimeout(again, 400);
    };
    if (document.hidden) document.addEventListener('visibilitychange', back, { once: true });
    else back();
  });
  const frame = (now: number) => {
    if (lost) return;
    clock.tick(now);
    control.frame(now);
    app.micro?.watch(now, rested);
    rested = false;
    {
      const k = `${power()}${!!cab.run}${!!app.micro}`;
      if (k !== sharpFor) {
        sharpFor = k;
        sharp();
      }
    }
    if (now - lastSky > 120) {
      lastSky = now;
      if (sky.update()) dirty = true;
    }
    const sig = `${app.selected}|${app.follow}|${[...app.hidden]}|${dark()}|${app.ghost?.date}${app.ghost?.runs.length}|${data.rolling.version}|${diagram.open}|${cab.run?.key}`;
    gap = rest(now);
    if (
      dirty ||
      sig !== lastSig ||
      (!capped && (app.micro?.stale || app.micro?.pressing)) ||
      now < flyUntil ||
      now < control.fadeUntil ||
      now - lastDraw >= gap
    ) {
      const forced = dirty || sig !== lastSig || !!app.micro?.stale;
      dirty = false;
      lastSig = sig;
      lastDraw = now;
      scene(now, forced);
    }
    if (diagram.open) diagram.frame(trains);
    if (now - lastUi > 200) {
      lastUi = now;
      if (now < repaintUntil) map.triggerRepaint();
      bar.update();
      showMode();
      notices.update();
      panelTick?.();
      cab.tick();
      tip.tick();
      if (cab.run || app.follow) here.release();
      else here.tick();
      const c = new Map<string, number>();
      for (const a of trains) {
        c.set(a.run.kind, (c.get(a.run.kind) ?? 0) + 1);
        if (markOf(app, a.run)) c.set('special', (c.get('special') ?? 0) + 1);
      }
      leg.update(c);
      late.update();
      macro.shade =
        app.selected && !cab.run
          ? [
              ...document.querySelectorAll(
                '.top > *, .map-keys button, .notices, .panel, .maplibregl-ctrl-group, .maplibregl-ctrl-attrib, .legend, .mode',
              ),
            ].flatMap((e) => {
              const b = e.getBoundingClientRect();
              return b.width ? [{ x0: b.left - 3, y0: b.top - 3, x1: b.right + 3, y1: b.bottom + 3 }] : [];
            })
          : [];
    }
    if (now - lastHash > 1500) {
      lastHash = now;
      saveHash();
    }
    next();
  };
  const scene = (now: number, forced: boolean) => {
    mine = true;
    try {
      picture(now, forced);
    } finally {
      mine = false;
    }
  };
  const picture = (now: number, forced: boolean) => {
    trains = data.active(clock.date, clock.sec, app.delayOf);
    const moved = clock.ms !== lastSim,
      dt = Math.min(60, Math.abs(clock.ms - lastSim) / 1000);
    lastSim = clock.ms;
    steering = true;
    if (cab.run)
      cab.steer(
        trains.find((x) => x.run.key === cab.run!.key),
        now,
      );
    else if (app.follow && app.selected && now > flyUntil) {
      const a = trains.find((x) => x.run.key === app.selected);
      if (a) map.jumpTo({ center: centreOf(a), padding: padding() });
      else app.follow = false;
    }
    steering = false;
    const zoom = map.getZoom(),
      { micro } = app,
      ghosts = app.ghost?.date === clock.date ? data.moving(app.ghost.runs, clock.sec) : [];
    void loadMicro();
    macro.cabin = !!cab.run;
    if (!cab.run) relief.update(null, false, !!micro?.glass);
    course.update(trains);
    macro.course =
      course.now && course.marks
        ? { marks: course.marks, passes: course.passes, color: colours.kinds[course.now.run.kind] }
        : null;
    if (micro) {
      micro.course = course.now;
      micro.update(trains, (r) => data.tracks(r).k, app.selected, app.hidden, dt, ghosts);
      const { deep } = micro;
      if (deep !== wasDeep) {
        wasDeep = deep;
        glassAuto = true;
      } // a choice by hand holds until the railway goes below the ground or comes up
      glass.hidden = zoom < ZOOM.near;
      if (glassAuto && zoom >= ZOOM.near && deep !== micro.glass) setGlass(deep);
      macro.draw(
        trains,
        app.selected,
        app.hidden,
        1,
        zoom >= ZOOM.near ? new Set(micro.shown.map((x) => x.a.run.key)) : undefined,
        zoom >= ZOOM.near ? [] : ghosts,
      );
      if (zoom >= ZOOM.near) {
        labels!.microLabels(app, micro, macro);
        if (moved || forced || micro.pressing || app.follow) map.triggerRepaint();
      }
    } else macro.draw(trains, app.selected, app.hidden, 1, undefined, ghosts);
  };
  /** The camera in the address. While the map follows the blue dot it keeps the view from before, or a shared link would tell where its sender is. */
  let view = params.get('v') ?? '';
  const saveHash = () => {
    const c = map.getCenter(),
      q = new URLSearchParams();
    if (!clock.live) {
      q.set('d', clock.date);
      q.set('t', new Date(clock.ms + 288e5).toISOString().slice(11, 19));
    }
    if (!here.follow)
      view = [
        c.lng.toFixed(5),
        c.lat.toFixed(5),
        map.getZoom().toFixed(2),
        map.getBearing().toFixed(0),
        map.getPitch().toFixed(0),
      ].join(',');
    if (!cab.run && view) q.set('v', view);
    if (app.selected && !app.selected.includes('#') && panelId !== 'spot' && panelId !== 'compare')
      q.set('train', app.selected.split('/')[1]);
    else if (panelId.startsWith('station:')) q.set('station', panelId.slice(8));
    const way = panelId === 'trip' ? tripHash() : '';
    if (way) q.set('trip', way);
    if (panelId === 'spot' && spotHash()) q.set('spot', spotHash());
    if (panelId === 'compare' && compareHash()) q.set('diff', compareHash());
    if (diagram.open) q.set('g', diagram.axis.id);
    if (cab.run) q.set('cab', cab.seat ? (cab.seat > 0 ? 'L' : 'R') : '1');
    history.replaceState(null, '', `#${q.toString().replaceAll('%2C', ',').replaceAll('%3A', ':')}`);
  };
  addEventListener('hashchange', () => location.reload()); // only fires for links typed or pasted; our own updates use replaceState
  const tr = params.get('train'),
    st = params.get('station');
  if (tr) {
    const r: Run | undefined = data.pick(clock.date, clock.sec, tr, app.delayOf);
    if (r && params.get('cab'))
      map.once('load', () => cab.enter(r, params.get('cab') === 'L' ? 1 : params.get('cab') === 'R' ? -1 : 0));
    else if (r) app.selectRun(r);
  } else if (st && data.net.stations.has(st)) app.selectStation(st);
  else if (params.get('trip')) tripPanel(app, params.get('trip')!);
  else if (params.get('open') === 'trip') tripPanel(app);
  else if (params.get('open') === 'special') specialPanel(app, diagram);
  else if (params.get('open') === 'spot') spotPanel(app);
  else if (params.get('spot')) {
    spotPanel(app, params.get('spot')!);
    map.once('load', () => spotPanel(app));
  } else if (params.get('diff')) {
    const [x, y] = params.get('diff')!.split('-');
    comparePanel(app, diagram, x, y);
  }
  if (!panel.hidden) map.jumpTo({ center: map.getCenter(), padding: padding() }); // a shared link keeps its subject in the part no panel covers
  const g = params.get('g');
  if (g) {
    diagram.setAxis(g);
    diagram.toggle(true);
    diagram.setAxis(g, true);
  }
  // Esc closes the panel; the back gesture of a phone goes back one step, and leaves the page only when nothing is open.
  const stepBack = (step: boolean) => {
    if (cab.run) cab.leave();
    else if (nav.classList.contains('open')) nav.classList.remove('open');
    else if (!panel.hidden) {
      const b = step ? trail.at(-1) : undefined;
      if (b) b.go();
      else app.close();
    } else if (step && !diagram.el.hidden) diagram.toggle(false);
  };
  const backKey = backGesture(
    () => !!cab.run || nav.classList.contains('open') || !panel.hidden || !diagram.el.hidden,
    () => stepBack(true),
    [document.body, nav, panel, diagram.el],
  );
  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (!backKey.on) stepBack(false);
      return;
    }
    if (t.matches('input, select, textarea')) return;
    if (cab.run && cab.turn(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      header.querySelector('input')!.focus();
    } else if (e.key === ' ' && !t.matches('button, summary, a')) {
      e.preventDefault();
      clock.toggle();
    }
  });
  Object.assign(window, { __app: app, __macro: macro, __diagram: diagram, __here: here, __cab: cab });
  void askClock();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void askClock();
  });
  void control.init().then(() => {
    if (params.has('guide')) app.tour(params.get('guide') === '2');
    else if (firstVisit()) welcome(app, control);
    startPwa(app, control.local);
  });
  requestAnimationFrame(frame);
}
void boot();

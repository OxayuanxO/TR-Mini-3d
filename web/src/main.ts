import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import './ui/css/index.css';
import { ZOOM } from '../../shared/config.ts';
import { askClock } from './core/now.ts';
import { $, h } from './core/dom.ts';
import { Clock, msOf, shift, shortDate } from './core/clock.ts';
import { Data, kindInfo } from './core/data.ts';
import { isPhone } from './core/frame.ts';
import { asks, cameraOf, clockOf, openLink, saver } from './core/link.ts';
import { Pace } from './core/pace.ts';
import { startPwa } from './core/pwa.ts';
import { revive } from './core/revive.ts';
import { backGesture } from './core/back.ts';
import { applyTheme, dark, scene as colours } from './core/theme.ts';
import type { App } from './core/app.ts';
import { Camera } from './map/camera.ts';
import { CourseLine } from './map/course.ts';
import { Here } from './map/here.ts';
import { MacroView } from './map/macro.ts';
import { createMap, put } from './map/map.ts';
import { Relief } from './map/relief.ts';
import { Sky } from './map/sky.ts';
import { Taps } from './map/taps.ts';
import { LiveControl } from './live/control.ts';
import { freshness } from './live/fresh.ts';
import { lateKey, lateMark } from './live/late.ts';
import { noticeBar } from './live/noticebar.ts';
import { livePanel } from './live/settings.ts';
import { crossingPanel } from './scene/crossing/panel.ts';
import { Models } from './scene/start.ts';
import { Cab } from './ui/cab.ts';
import { install as installCorrections } from './ui/correct.ts';
import { Diagram } from './ui/diagram.ts';
import { hubPanel } from './ui/hub.ts';
import { sieve, stepKeys } from './ui/keys.ts';
import { lookMenu } from './ui/look.ts';
import { navBar } from './ui/nav.ts';
import { Pages } from './ui/pages.ts';
import { searchBox } from './ui/search.ts';
import { markOf, specialPanel } from './ui/special.ts';
import { stationPanel } from './ui/station.ts';
import { stationsPanel } from './ui/stations.ts';
import { TimeBar } from './ui/timebar.ts';
import { trainPanel } from './ui/train.ts';
import { tripPanel } from './ui/trip.ts';
import { firstVisit, welcome } from './ui/welcome.ts';
import { install as installYields } from './ui/yields.ts';

applyTheme();
const ui = $('#ui'),
  data = new Data(),
  clock = new Clock(),
  NO_WEBGL =
    '這個瀏覽器沒有開啟 WebGL 2，畫不出地圖。請開啟瀏覽器設定裡的「硬體加速」，或改用最新版的 Chrome、Edge、Firefox、Safari。';
/** What covers the names on the map. */
const COVERS = '.search, .keys .key, .notices, .panel, .maplibregl-ctrl-attrib';

/** How many kinds of train call at a station: the busier its name, the sooner it is written on the map. */
const busyStations = () => {
  const busy = new Map<string, number>();
  for (const r of data.day(data.dates.at(-1)!).concat(data.day(data.dates[0])))
    if (r.kind !== 'local') for (const c of r.train.calls) if (!c.pass) busy.set(c.c, (busy.get(c.c) ?? 0) + 1);
  return busy;
};
/** The parts of the app that other modules use through App; those that need the App themselves are put in as they are made. */
function makeApp(map: App['map']) {
  const toastEl = h('p.toast', { role: 'status', hidden: true });
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const app = {
    data,
    clock,
    map,
    liveState: null,
    micro: null,
    due: null,
    ghost: null,
    pick: null,
    spot: null,
    selected: null,
    follow: false,
    hidden: new Set(),
    // 1001 is the ticketing code of 臺北 for trains around the island
    name: (c) => data.net.stations.get(c)?.n ?? (c === '1001' ? '臺北' : c),
    delayOf: (r) => app.control.delayOf(r),
    selectRun(r, opts = {}) {
      if (opts.near) opts.fly = true;
      app.selected = r?.key ?? null;
      if (r === null || opts.fly) app.diagram.highlight.clear();
      if (!r) return;
      const sec = clock.sec + (r.date === clock.date ? 0 : 86400);
      if (opts.fly && (sec < r.train.start - 60 || sec > r.train.end + 60)) {
        const t0 = r.train.calls[0].dep;
        clock.set(msOf(shift(r.date, t0 >= 86400 ? 1 : 0), (t0 % 86400) - 20));
        app.toast(`已跳到 ${r.train.no} 次發車前`);
      }
      if (opts.panel !== false) {
        trainPanel(app, r);
        pages.run = r;
      }
      if (!opts.fly) return;
      app.follow = true;
      const a = data.active(clock.date, clock.sec, app.delayOf).find((x) => x.run.key === r.key);
      if (a) camera.train(a, !!opts.near);
    },
    selectStation(c, opts = {}) {
      app.follow = false;
      app.selected = null;
      stationPanel(app, c);
      if (opts.fly) app.fly({ center: data.net.stations.get(c)!.p, zoom: Math.max(map.getZoom(), 14) });
    },
    selectCrossing(c) {
      pages.crossing = c;
      app.follow = false;
      app.selected = null;
      crossingPanel(app, c);
      camera.reveal(c.p);
    },
    selectPlatform(e, at) {
      pages.edge = e;
      app.follow = false;
      app.selected = null;
      void import('./scene/station/panel.ts').then((m) => {
        if (pages.edge !== e) return;
        m.platformPanel(app, e, (x) => {
          pages.edge = x;
        });
        if (at) camera.reveal(at);
      });
    },
    open: (...a) => pages.open(...a),
    close: () => pages.close(),
    showing: () => (pages.shown ? pages.id : ''),
    sheet: (level) => pages.sheet.set(level),
    frame(pts) {
      if (app.riding()) app.leave();
      app.selected = null;
      app.sheet(0);
      camera.fit(pts);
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
      } else if (fit && lines.length)
        camera.fit(lines.flatMap((f) => f.geometry.coordinates.flat() as [number, number][]));
    },
    overview: () => camera.overview(),
    fly: (to) => camera.fly(to),
    tour(more) {
      import('./ui/guide.ts')
        .then((m) => m.guide(app, more))
        .catch((e: Error) => app.toast(`引導載入失敗：${e.message}`));
    },
    gallery(id) {
      import('./ui/gallery.ts')
        .then((m) => m.openGallery(app, id))
        .catch((e: Error) => app.toast(`車輛圖鑑載入失敗：${e.message}`));
    },
    toast(text, ms = 3500) {
      toastEl.textContent = text;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.hidden = true;
      }, ms);
    },
  } as App;
  const pages = new Pages(app),
    camera = new Camera(app, pages);
  return { app, pages, camera, toastEl };
}
function run(map: App['map']) {
  const { app, pages, camera, toastEl } = makeApp(map),
    macro = new MacroView($('#overlay'), map, data.net, busyStations());
  let trains: ReturnType<Data['active']> = [];
  app.active = () => trains;
  const course = new CourseLine(app),
    control = (app.control = new LiveControl(app)),
    diagram = (app.diagram = new Diagram(app)),
    sky = (app.sky = new Sky(app)),
    relief = (app.relief = new Relief(app, map)),
    cab = new Cab(app),
    here = new Here(app, camera.padding),
    models = new Models(app),
    taps = new Taps(app, macro, camera),
    lost = revive(app);
  app.ride = (r) => cab.enter(r);
  app.riding = () => !!cab.run;
  app.leave = () => cab.leave();
  app.platformSpot = (code) =>
    app.micro?.platformSpot(code, (x, y) => {
      const hit = taps.under(x, y, true);
      return !hit.train && !hit.station;
    }) ?? null;
  app.showCourse = () => {
    course.update(trains);
    const pts = course.points();
    if (!pts.length) return;
    app.sheet(0);
    camera.fit(pts);
  };
  installCorrections();
  installYields(app, diagram);

  const pace = new Pace(app, () => camera.until, frame),
    notices = noticeBar(app),
    bar = new TimeBar(clock, data, freshness(app), () => livePanel(control)),
    lateOn = lateMark(app),
    late = lateKey(
      app,
      () => trains,
      lateOn,
      (on) => {
        macro.focus = on;
        pace.dirty = true;
      },
    ),
    kinds = sieve(app, () => specialPanel(app, diagram, 'tour')),
    save = saver(app, here, cab),
    /** On a phone the diagram fills the screen, so a page opened from below takes its place. */
    clear = (f: () => void) => () => {
      if (cab.run) cab.leave();
      if (isPhone()) diagram.toggle(false);
      f();
    },
    nav = navBar(app, {
      map: () => {
        diagram.toggle(false);
        if (pages.shown) app.close();
        else if (!app.selected) app.overview();
      },
      trip: clear(() => tripPanel(app)),
      stations: clear(() => stationsPanel(app)),
      hub: clear(() => hubPanel(app)),
    }),
    search = searchBox(app);
  bar.daylight = () => sky.today();
  control.onchange = () => bar.update();
  macro.mark = (r) => markOf(app, r);
  macro.late = lateOn.of;
  $('#overlay').after(here.el);
  ui.append(
    nav.el,
    search,
    notices.el,
    h('div.keys', {}, ...stepKeys(app), here.button, late.el, kinds.el, models.key, lookMenu(app)),
    diagram.el,
    pages.el,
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

  let lastSky = 0,
    lastSig = '',
    lastMs = 0;
  function frame(now: number, rested: boolean) {
    if (lost()) return;
    const { micro } = app;
    clock.tick(now);
    control.frame(now);
    micro?.watch(now, rested);
    pace.sharp();
    if (now - lastSky > 120) {
      lastSky = now;
      if (sky.update()) pace.dirty = true;
    }
    const sig = `${app.selected}|${app.follow}|${[...app.hidden]}|${dark()}|${app.ghost?.date}${app.ghost?.runs.length}|${data.rolling.version}|${diagram.open}|${cab.run?.key}`,
      gap = pace.rest(now);
    if (
      pace.dirty ||
      sig !== lastSig ||
      (!pace.capped && (micro?.stale || micro?.pressing)) ||
      now < camera.until ||
      now < control.fadeUntil ||
      now - pace.lastDraw >= gap
    ) {
      const forced = pace.dirty || sig !== lastSig || !!micro?.stale;
      lastSig = sig;
      pace.draw(now, () => picture(now, forced));
    }
    if (diagram.open) diagram.frame(trains);
    if (now - pace.lastUi > 200) {
      pace.lastUi = now;
      if (now < pace.repaintUntil) map.triggerRepaint();
      panels();
    }
    save(now);
    pace.next();
  }
  /** Everything beside the map, five times a second. */
  const panels = () => {
    bar.update();
    notices.update();
    nav.update();
    pages.update();
    cab.tick();
    taps.tip.tick();
    if (cab.run || app.follow) here.release();
    else here.tick();
    const c = new Map<string, number>();
    for (const { run } of trains) {
      c.set(run.kind, (c.get(run.kind) ?? 0) + 1);
      if (markOf(app, run)) c.set('special', (c.get('special') ?? 0) + 1);
    }
    kinds.update(c);
    late.update();
    macro.shade =
      app.selected && !cab.run
        ? [...document.querySelectorAll(COVERS)].flatMap((e) => {
            const b = e.getBoundingClientRect();
            return b.width ? [{ x0: b.left - 3, y0: b.top - 3, x1: b.right + 3, y1: b.bottom + 3 }] : [];
          })
        : [];
  };
  const picture = (now: number, forced: boolean) => {
    trains = data.active(clock.date, clock.sec, app.delayOf);
    const moved = clock.ms !== lastMs,
      dt = Math.min(60, Math.abs(clock.ms - lastMs) / 1000),
      find = (key: string) => trains.find((x) => x.run.key === key);
    lastMs = clock.ms;
    pace.steering = true;
    if (cab.run) cab.steer(find(cab.run.key), now);
    else if (app.follow && app.selected && now > camera.until) {
      const a = find(app.selected);
      if (a) map.jumpTo({ center: camera.of(a), padding: camera.padding() });
      else app.follow = false;
    }
    pace.steering = false;
    const zoom = map.getZoom(),
      { micro } = app,
      close = zoom >= ZOOM.near,
      ghosts = app.ghost?.date === clock.date ? data.moving(app.ghost.runs, clock.sec) : [];
    void models.load();
    macro.cabin = !!cab.run;
    if (!cab.run) relief.update(null, false, !!micro?.glass);
    course.update(trains);
    macro.course =
      course.now && course.marks
        ? { marks: course.marks, passes: course.passes, color: colours.kinds[course.now.run.kind] }
        : null;
    if (!micro) return macro.draw(trains, app.selected, app.hidden, 1, undefined, ghosts);
    micro.course = course.now;
    micro.update(trains, (r) => data.tracks(r).k, app.selected, app.hidden, dt, ghosts);
    models.ground(zoom);
    const own = close ? new Set(micro.shown.map((x) => x.a.run.key)) : undefined;
    macro.draw(trains, app.selected, app.hidden, 1, own, close ? [] : ghosts);
    if (!close) return;
    models.names(macro);
    if (moved || forced || micro.pressing || app.follow) map.triggerRepaint();
  };

  openLink(app, cab);
  if (pages.shown) map.jumpTo({ center: map.getCenter(), padding: camera.padding() }); // a shared link keeps its subject in the part no page covers
  // Esc closes the page; the back gesture of a phone goes back one step, and leaves the site only when nothing is open.
  const stepBack = (step: boolean) => {
      if (cab.run) cab.leave();
      else if (pages.shown) {
        if (step) pages.back();
        else app.close();
      } else if (step) diagram.toggle(false);
    },
    backKey = backGesture(
      () => !!cab.run || pages.shown || diagram.open,
      () => stepBack(true),
      [document.body, pages.el, diagram.el],
    );
  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (!backKey.on) stepBack(false);
    } else if (t.matches('input, select, textarea')) return;
    else if (cab.run && cab.turn(e.key)) e.preventDefault();
    else if (e.key === '/') {
      e.preventDefault();
      search.querySelector('input')!.focus();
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
  control.init();
  if (asks('guide') !== null) app.tour(asks('guide') === '2');
  else if (firstVisit()) welcome(app, control);
  startPwa(app);
  requestAnimationFrame((t) => frame(t, false));
}
async function boot() {
  const loading = $('.loading'),
    fail = (text: string) => {
      loading.textContent = text;
      loading.classList.add('error');
      ui.append(loading);
    };
  try {
    await data.load();
  } catch (e) {
    return fail(`無法載入資料。${(e as Error).message}。請確認網路連線後重新整理。`);
  }
  clockOf(clock, data);
  let map: App['map'];
  try {
    map = createMap(data.net, cameraOf());
  } catch {
    return fail(NO_WEBGL);
  }
  loading.remove();
  run(map);
}
void boot();

import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import './style.css';
import { $, h } from './dom.ts';
import { Clock, dateOf, msOf, shift, shortDate } from './clock.ts';
import { Data, getJson, KINDS, type Run } from './data.ts';
import { createMap } from './map.ts';
import { MacroView } from './macro.ts';
import { place } from './place.ts';
import { TimeBar } from './timebar.ts';
import { legend, searchBox, stationPanel, trainPanel } from './panels.ts';
import { NoLive } from './live.ts';
import { install as installCorrections } from './correct.ts';
import { LiveControl } from './livepanel.ts';
import { Diagram } from './diagram.ts';
import { install as installYields, yieldPanel } from './yields.ts';
import { comparePanel, specialPanel } from './compare.ts';
import { tripPanel } from './trip.ts';
import { aboutPanel } from './about.ts';
import { noticeBar } from './notices.ts';
import { firstVisit, welcome } from './welcome.ts';
import { applyTheme, dark, onTheme, setTheme } from './theme.ts';

applyTheme();
import type { Formation, Micro } from './micro.ts';
import type { App } from './app.ts';

const ui = $('#ui'), data = new Data(), clock = new Clock(), params = new URLSearchParams(location.hash.slice(1));
async function boot() {
  const loading = h('p.loading', { role: 'status' }, '正在載入全台時刻表與路網'); ui.append(loading);
  try { await data.load(); } catch (e) { loading.textContent = `無法載入資料。${(e as Error).message}。請確認網路連線後重新整理。`; loading.classList.add('error'); return; }
  loading.remove();

  const cam = params.get('v')?.split(',').map(Number), camera = cam?.length === 5 && cam.every(Number.isFinite) ? { center: [cam[0], cam[1]] as [number, number], zoom: cam[2], bearing: cam[3], pitch: cam[4] } : undefined;
  const d = params.get('d'), t = params.get('t');
  if (d && data.has(d)) { const [hh, mm, ss] = (t ?? '8:00').split(':').map(Number); clock.set(msOf(d, hh * 3600 + (mm || 0) * 60 + (ss || 0))); }
  const map = createMap(data.net, camera), busy = new Map<string, number>();
  for (const r of data.day(data.dates.at(-1)!).concat(data.day(data.dates[0]))) if (r.kind !== 'local') for (const c of r.train.calls) if (!c.pass) busy.set(c.c, (busy.get(c.c) ?? 0) + 1);
  const macro = new MacroView($('#overlay'), map, data.net, busy);
  let panelTick: (() => void) | undefined, panelClose: (() => void) | undefined, panelId = '';
  const panel = h('aside.panel', { hidden: true }), toastEl = h('p.toast', { role: 'status', hidden: true });

  /** Where the camera should look: the 3D train when it is shown, otherwise its place on the national line. */
  const centreOf = (a: ReturnType<Data['active']>[number]): [number, number] => { const s = app.micro?.shown.find((x) => x.a.run.key === a.run.key); return s ? [s.mid[0] * 360 - 180, (Math.atan(Math.exp((0.5 - s.mid[1]) * 2 * Math.PI)) * 360) / Math.PI - 90] : place(data.net, a.run.train, a.where).p; };
  /** Keeps what we follow in the part of the map that no panel covers. */
  const padding = () => { const small = innerWidth <= 760, open = !panel.hidden; return { top: 0, right: 0, left: open && !small ? 362 : 0, bottom: open && small && !diagram.open ? innerHeight * 0.46 : 0 }; };
  const app: App = {
    data, clock, map, live: new NoLive(), liveState: null, micro: null, control: null as unknown as LiveControl, ghost: null, selected: null, follow: false, hidden: new Set(),
    name: (c) => data.net.stations.get(c)?.n ?? c,
    delayOf: (r) => control.delayOf(r),
    selectRun(r, opts = {}) {
      app.selected = r?.key ?? null; if (r === null || opts.fly) diagram.highlight.clear();
      if (!r) return;
      const sec = clock.sec + (r.date === clock.date ? 0 : 86400), on = sec >= r.train.start - 60 && sec <= r.train.end + 60;
      if (!on && opts.fly) { const t0 = r.train.calls[0].dep; clock.set(msOf(shift(r.date, t0 >= 86400 ? 1 : 0), (t0 % 86400) - 20)); app.toast(`已跳到 ${r.train.no} 次發車前`); }
      if (opts.panel !== false) trainPanel(app, r);
      if (opts.fly) { app.follow = true; const a = data.active(clock.date, clock.sec, app.delayOf).find((x) => x.run.key === r.key); if (a) { flyUntil = performance.now() + 750; map.easeTo({ padding: padding(), center: centreOf(a), zoom: Math.max(map.getZoom(), 11), duration: 700 }); } }
    },
    selectStation(c, opts = {}) { app.follow = false; app.selected = null; stationPanel(app, c); if (opts.fly) map.flyTo({ padding: padding(), center: data.net.stations.get(c)!.p, zoom: Math.max(map.getZoom(), 14), duration: 900 }); },
    open(title, body, opts = {}) {
      const same = panelId !== '' && panelId === opts.id;
      if (!same) { const f = panelClose; panelClose = undefined; if (f && !opts.id?.startsWith('train:')) f(); }
      panelId = opts.id ?? ''; panelTick = opts.tick; panelClose = opts.onclose;
      panel.classList.toggle('wide', !!opts.wide);
      panel.replaceChildren(h('header', {}, h('h2', {}, title), h('button.close', { type: 'button', 'aria-label': '關閉', onclick: () => app.close() }, '×')), h('div.body', {}, body));
      panel.hidden = false; document.body.classList.add('has-panel');
    },
    close() { const f = panelClose; panelClose = panelTick = undefined; panelId = ''; panel.hidden = true; document.body.classList.remove('has-panel'); f?.(); },
    fly(to) { flyUntil = performance.now() + 1100; map.flyTo({ padding: padding(), ...to, duration: 1000 }); },
    toast(text) { toastEl.textContent = text; toastEl.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3500); },
  };
  const control = new LiveControl(app), diagram = new Diagram(app), notices = noticeBar(app);
  app.control = control;
  installCorrections(); installYields(app, diagram);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const bar = new TimeBar(clock, data), leg = legend(app, KINDS);
  const stale = dateOf(Date.now()) > shift(dateOf(Date.parse(data.status.lastFetch)), 1);
  const modeText = h('span.mode-live', {}, app.live.label), mode = h('div.mode', {}, h('button', { type: 'button', title: '即時資料設定', onclick: () => control.panel() }, modeText),
    h('button', { type: 'button', title: '資料來源與標示說明', onclick: () => aboutPanel(app) }, h(stale ? 'span.stale' : 'span', {}, `時刻表資料 ${data.status.published.slice(0, 10)}`), '，非臺鐵官方'));
  const showMode = () => { const x = control.status(); if (modeText.textContent !== x.text) modeText.textContent = x.text; modeText.classList.toggle('stale', x.warn); };
  control.onchange = showMode;
  const diagramBtn = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => diagram.toggle() }, '運行圖');
  diagram.onchange = () => diagramBtn.setAttribute('aria-pressed', String(diagram.open));
  const nav = h('nav.tools', { 'aria-label': '時刻表工具' }, diagramBtn, h('button', { type: 'button', onclick: () => yieldPanel(app, diagram) }, '待避與交會'), h('button', { type: 'button', onclick: () => specialPanel(app, diagram) }, '今日異動'), h('button', { type: 'button', onclick: () => comparePanel(app, diagram) }, '改點比較'), h('button', { type: 'button', onclick: () => tripPanel(app) }, '乘車查詢'));
  const glass = h('button.glass', { type: 'button', hidden: true, 'aria-pressed': 'false', onclick: () => { glassAuto = false; setGlass(!app.micro!.glass); } }, '地面透視');
  let glassAuto = true, microLoading = false, labels: typeof import('./microlabels.ts') | null = null;
  const setGlass = (on: boolean) => {
    if (!app.micro) return;
    app.micro.glass = on; glass.setAttribute('aria-pressed', String(on));
    for (const [id, prop, v] of [['building', 'fill-opacity', on ? 0.15 : 0.9], ['road-minor', 'line-opacity', on ? 0.3 : 1], ['road-major', 'line-opacity', on ? 0.3 : 1]] as const) if (map.getLayer(id)) map.setPaintProperty(id, prop, v);
  };
  /** The 3D code is only fetched once someone zooms in. */
  const loadMicro = async () => {
    if (microLoading || map.getZoom() < 13 || !map.isStyleLoaded()) return;
    microLoading = true;
    try {
      const [m, l, forms] = await Promise.all([import('./micro.ts'), import('./microlabels.ts'), getJson<{ byKind: Record<string, Formation> }>('formations.json')]);
      labels = l; const layer: Micro = new m.Micro(data, forms as never);
      map.addLayer(layer as never); app.micro = layer;
    } catch (e) { microLoading = false; app.toast(`3D 畫面載入失敗：${(e as Error).message}`); }
  };
    const themeBtn = h('button.theme', { type: 'button', title: '深色模式', 'aria-label': '深色模式', 'aria-pressed': String(dark()), onclick: () => setTheme(dark() ? 'light' : 'dark') }, '◐');
  onTheme((d) => { themeBtn.setAttribute('aria-pressed', String(d)); });
  // the header wraps on narrower screens; what sits below it follows its real height
  const header = h('header.top', {}, h('h1', {}, '台鐵 Mini 3D'), searchBox(app), nav, themeBtn);
  new ResizeObserver(() => document.body.style.setProperty('--head', `${Math.round(header.getBoundingClientRect().bottom)}px`)).observe(header);
  ui.append(glass, header, notices.el, mode, leg.el, diagram.el, panel, bar.el, toastEl);
  if (!data.has(clock.date)) { clock.set(msOf(data.dates.at(-1)!, 8 * 3600)); app.toast(`今天的時刻表還沒有資料，先顯示 ${shortDate(data.dates.at(-1)!)}`); }

  map.on('dragstart', () => { app.follow = false; });
  map.on('click', (e) => {
    const hit = macro.hit(e.point.x, e.point.y);
    if (hit.train) app.selectRun(hit.train.run); else if (hit.station) app.selectStation(hit.station); else if (!panel.hidden && panelId.startsWith('train:')) app.close();
  });
  map.on('mousemove', (e) => { const hit = macro.hit(e.point.x, e.point.y); map.getCanvas().style.cursor = hit.train || hit.station ? 'pointer' : ''; });

  let repaintUntil = 0;
  map.on('sourcedata', () => { repaintUntil = performance.now() + 1500; }); // make sure late tiles appear even if the map thinks it is idle
  let lastUi = 0, lastHash = 0, flyUntil = 0, lastSim = 0;
  const frame = (now: number) => {
    clock.tick(now); control.frame(now);
    const trains = data.active(clock.date, clock.sec, app.delayOf);
    if (app.follow && app.selected && now > flyUntil) { const a = trains.find((x) => x.run.key === app.selected); if (a) map.jumpTo({ center: centreOf(a), padding: padding() }); else app.follow = false; }
    const zoom = map.getZoom(), { micro } = app, ghosts = app.ghost?.date === clock.date ? data.moving(app.ghost.runs, clock.sec) : [];
    void loadMicro();
    if (micro) {
      const moved = clock.ms !== lastSim, dt = Math.min(60, Math.abs(clock.ms - lastSim) / 1000); lastSim = clock.ms;
      micro.update(trains, (r) => data.tracks(r).k, app.selected, app.hidden, dt, ghosts);
      const deep = (micro.zones.get(micro.nearest)?.f.platforms ?? []).some((p) => p.z < -3) && micro.nearestKm < 1.5;
      glass.hidden = zoom < 14; if (glassAuto && zoom >= 14 && deep !== micro.glass) setGlass(deep);
      macro.draw(trains, app.selected, app.hidden, 1, zoom >= 14 ? new Set(micro.shown.map((x) => x.a.run.key)) : undefined, zoom >= 14 ? [] : ghosts);
      if (zoom >= 14) { labels!.microLabels(app, micro, macro); if (moved || micro.busy || app.follow) map.triggerRepaint(); }
    } else macro.draw(trains, app.selected, app.hidden, 1, undefined, ghosts);
    if (diagram.open) diagram.frame(trains);
    if (now - lastUi > 200) { lastUi = now; if (now < repaintUntil) map.triggerRepaint(); bar.update(); showMode(); notices.update(); panelTick?.(); const c = new Map<string, number>(); for (const a of trains) c.set(a.run.kind, (c.get(a.run.kind) ?? 0) + 1); leg.update(c); }
    if (now - lastHash > 1500) { lastHash = now; saveHash(); }
    requestAnimationFrame(frame);
  };
  const saveHash = () => {
    const c = map.getCenter(), q = new URLSearchParams();
    if (!clock.live) { q.set('d', clock.date); q.set('t', new Date(clock.ms + 288e5).toISOString().slice(11, 19)); }
    q.set('v', [c.lng.toFixed(5), c.lat.toFixed(5), map.getZoom().toFixed(2), map.getBearing().toFixed(0), map.getPitch().toFixed(0)].join(','));
    if (app.selected && !app.selected.includes('#')) q.set('train', app.selected.split('/')[1]);
    else if (panelId.startsWith('station:')) q.set('station', panelId.slice(8));
    if (diagram.open) q.set('g', diagram.axis.id);
    history.replaceState(null, '', `#${q.toString().replaceAll('%2C', ',').replaceAll('%3A', ':')}`);
  };
  addEventListener('hashchange', () => location.reload()); // only fires for links typed or pasted; our own updates use replaceState
  const tr = params.get('train'), st = params.get('station');
  if (tr) { const r: Run | undefined = data.find(clock.date, tr) ?? data.find(shift(clock.date, -1), tr); if (r) app.selectRun(r); } else if (st && data.net.stations.has(st)) app.selectStation(st);
  if (!panel.hidden) map.jumpTo({ center: map.getCenter(), padding: padding() }); // a shared link keeps its subject in the part no panel covers
  const g = params.get('g'); if (g) { diagram.setAxis(g); diagram.toggle(true); }
  Object.assign(window, { __app: app, __macro: macro, __diagram: diagram });
  void control.init().then(() => { if (firstVisit()) welcome(app, control); });
  requestAnimationFrame(frame);
}
void boot();

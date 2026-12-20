// The view from the driver's cab, with what a driver wants to know: speed, the next stop, and how the train is doing.
import { LngLat } from 'maplibre-gl';
import { h } from './dom.ts';
import { basis, type App } from './app.ts';
import { iconSvg } from './macro.ts';
import { place } from './place.ts';
import type { Active, Run } from './data.ts';
import { hms } from '../../shared/engine.ts';
import { doingOf, waitsOf } from './doing.ts';

const FAR = 45, EYE = 2.85, DOWN = 3.4, TOP = 160, FOV = 36.87;
const lngLat = (p: [number, number, number]): [number, number] => [p[0] * 360 - 180, (Math.atan(Math.exp((0.5 - p[1]) * 2 * Math.PI)) * 360) / Math.PI - 90];
const HANDLERS = ['dragPan', 'dragRotate', 'scrollZoom', 'doubleClickZoom', 'touchZoomRotate', 'touchPitch', 'keyboard', 'boxZoom'] as const;
const svg = (tag: string, attrs: Record<string, string | number>) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
/** Speedometer: a dial from 0 to 160 km/h. */
function dial() {
  const turn = (v: number) => -120 + (Math.min(TOP, v) / TOP) * 240, at = (v: number, r: number) => { const a = ((turn(v) - 90) * Math.PI) / 180; return [60 + r * Math.cos(a), 60 + r * Math.sin(a)]; }, el = svg('svg', { viewBox: '0 0 120 106', class: 'dial', 'aria-hidden': 'true' });
  for (let v = 0; v <= TOP; v += 10) { const big = v % 40 === 0, [x1, y1] = at(v, 54), [x2, y2] = at(v, big ? 45 : 49); el.append(svg('line', { x1, y1, x2, y2, class: big ? 'big' : '' })); if (big) { const [x, y] = at(v, 35), t = svg('text', { x, y: y + 3.4 }); t.textContent = String(v); el.append(t); } }
  const needle = svg('path', { d: 'M58.6 62 60 14 61.4 62Z', class: 'needle' }); el.append(needle, svg('circle', { cx: 60, cy: 60, r: 4.5, class: 'hub' }));
  return { el, set(v: number) { needle.setAttribute('transform', `rotate(${turn(v)} 60 60)`); } };
}

export class Cab {
  run: Run | null = null;
  private app: App; private look = { yaw: 0, tilt: 0, held: false, at: 0 }; private last = 0; private gone = 0;
  private town = ''; private shut = false;
  private gauge = dial(); private speed = h('b.no.kmh', {}); private title = h('p.cab-title', {}); private next = h('p.cab-next', {}); private away = h('p.cab-away', {}); private state = h('p.cab-state', { role: 'status' }); private then = h('p.cab-then', {}); private track = h('div.cab-track', {});
  el = h('section.cab', { hidden: true, 'aria-label': '駕駛室' }, h('div.cab-speed', {}, this.gauge.el as unknown as Node, h('p', {}, this.speed, h('span', {}, '公里／時'), basis('estimate'))), h('div.cab-info', {}, this.title, this.next, this.away, this.track, this.then, this.state),
    h('div.cab-keys', {}, h('button.primary', { type: 'button', onclick: () => this.leave() }, '離開駕駛室'), h('p', {}, '拖曳可轉頭看兩側')));
  constructor(app: App) {
    this.app = app; let x = 0, y = 0; const box = app.map.getCanvasContainer();
    box.addEventListener('pointerdown', (e) => { if (!this.run) return; this.look.held = true; x = e.clientX; y = e.clientY; box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', (e) => { if (!this.run || !this.look.held) return; const k = 70 / Math.min(innerWidth, 900); this.look.yaw = Math.max(-100, Math.min(100, this.look.yaw - (e.clientX - x) * k)); this.look.tilt = Math.max(-1, Math.min(22, this.look.tilt - (e.clientY - y) * k * 0.5)); x = e.clientX; y = e.clientY; });
    for (const t of ['pointerup', 'pointercancel'] as const) box.addEventListener(t, () => { this.look.held = false; this.look.at = performance.now(); });
  }
  enter(run: Run) {
    const { app } = this, { map } = app;
    if (app.control.cancelled(run) || app.control.ended(run)) { app.toast(`${run.train.no} 次${app.control.cancelled(run) ? '今天停駛' : '已經提前結束'}，沒有駕駛室畫面`); return; }
    app.selectRun(run, { fly: true, panel: false }); map.stop(); app.close(); app.selected = run.key; app.follow = false; this.run = run; this.gone = 0; this.look = { yaw: 0, tilt: 0, held: false, at: 0 };
    if (app.clock.speed > 10) app.clock.setSpeed(1);
    map.setMaxPitch(88); map.setCenterClampedToGround(false); map.setVerticalFieldOfView(innerHeight > innerWidth ? 62 : 48); for (const k of HANDLERS) map[k].disable();
    if (app.micro) app.micro.cabin = run.key; document.body.classList.add('cab-on'); this.el.hidden = false; app.map.resize(); this.tick(); (this.el.querySelector('.cab-keys button') as HTMLElement).focus({ preventScroll: true });
  }
  /** Back outside, next to the train if it is still running. */
  leave(say?: string) {
    const { app, run } = this, { map } = app; if (!run) return; this.run = null; if (app.micro) app.micro.cabin = null; document.body.classList.remove('cab-on'); this.el.hidden = true; map.resize();
    this.houses(null, false); const at = map.getCenter(), bearing = map.getBearing(); for (const k of HANDLERS) map[k].enable();
    map.setCenterClampedToGround(true); map.setVerticalFieldOfView(FOV); map.jumpTo({ center: at, zoom: 18.2, pitch: 60, bearing: bearing + 150 }); map.setMaxPitch(75);
    if (say) app.toast(say); const on = app.data.active(app.clock.date, app.clock.sec, app.delayOf).some((x) => x.run.key === run.key); if (on) app.selectRun(run, { near: true }); else app.selectRun(run);
  }
  /** Puts the camera behind the windscreen. Called for every picture while riding. */
  steer(a: Active | undefined, now: number) {
    const { app, look } = this, { map } = app, dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (!a) { if (!this.gone) this.gone = now; else if (now - this.gone > 600) { const r = this.run!, done = app.control.cancelled(r) || app.control.ended(r); this.leave(done ? `${r.train.no} 次已取消，後面不再行駛` : `已抵達終點${app.name(r.train.calls.at(-1)!.c)}`); } return; } this.gone = 0;
    if (app.micro) app.micro.cabin = a.run.key; if (!look.held && now - look.at > 2500) { const k = Math.exp(-dt * 2.2); look.yaw *= k; look.tilt *= k; }
    const sight = app.micro?.ahead(a, app.data.tracks(a.run).k, FAR) ?? null, flat = sight ? null : place(app.data.net, a.run.train, a.where), eye = sight ? lngLat(sight.eye) : flat!.p, z = sight ? Math.max(0, sight.eye[2]) : 0, cos = Math.cos((eye[1] * Math.PI) / 180);
    const to = sight ? lngLat(sight.aim) : [eye[0] + flat!.q[0], eye[1] + flat!.q[1]], slope = sight ? Math.atan2(sight.aim[2] - sight.eye[2], FAR) : 0, heading = Math.atan2((to[0] - eye[0]) * cos, to[1] - eye[1]) + (look.yaw * Math.PI) / 180, down = ((DOWN + look.tilt) * Math.PI) / 180 - slope;
    this.houses(a, !!sight && sight.under > 0.5 && sight.out > 280);
    // aim at the ground ahead, so that the map has a centre to work with
    const reach = Math.max(12, Math.min(90, EYE / Math.tan(Math.max(0.03, down)))), aim = new LngLat(eye[0] + (Math.sin(heading) * reach) / (111320 * cos), eye[1] + (Math.cos(heading) * reach) / 110800), high = EYE + z;
    map.jumpTo({ ...map.calculateCameraOptionsFromTo(new LngLat(eye[0], eye[1]), high, aim, high - Math.tan(Math.max(0.03, down)) * reach), padding: { top: 0, bottom: 0, left: 0, right: 0 } });
  }
  /** Houses beside the line ahead. Those the tracks run through (stations, mostly) are left out, or they would block the view. */
  private houses(a: Active | null, deep: boolean) {
    const { map } = this.app; if (!map.getLayer('building-3d')) return; const show = !!a && !deep; if (show !== this.shut) { this.shut = show; map.setLayoutProperty('building-3d', 'visibility', show ? 'visible' : 'none'); } if (!a) { this.town = ''; return; }
    const { calls } = a.run.train, i = a.where.kind === 'run' ? a.where.from : a.where.at, key = `${a.run.key}${i}`; if (key === this.town) return; this.town = key;
    const line = calls.slice(Math.max(0, i - 1), i + 3).flatMap((c, k, l) => (k ? [this.app.data.net.section.get(`${l[k - 1].c}>${c.c}`)!.s.p] : [])); map.setFilter('building-3d', ['>', ['distance', { type: 'MultiLineString', coordinates: line }], 13] as never);
  }
  /** Fills in the dashboard, five times a second. */
  tick() {
    const { app, run } = this; if (!run) return; const a = app.data.active(app.clock.date, app.clock.sec, app.delayOf).find((x) => x.run.key === run.key), { calls } = run.train, last = calls.at(-1)!;
    this.title.replaceChildren(iconSvg(run.kind, 18), h('b.no', {}, run.train.no), ` 往${app.name(last.c)}`); if (!a) return;
    const w = a.where, i = w.kind === 'run' ? w.from : w.at, m = w.kind === 'run' ? calls[i].m + (calls[i + 1].m - calls[i].m) * w.frac : calls[i].m, c = app.control, cut = c.cutAt(run), still = c.held(run) || c.unsure(run) > 0 || c.stuckNow(run), v = w.kind === 'run' && !still ? w.speed * 3.6 : 0;
    this.speed.textContent = String(Math.round(v)); this.gauge.set(v);
    const standing = w.kind === 'stop' && !calls[i].hold, nexts = calls.map((x, k) => ({ x, k })).filter(({ x, k }) => !x.pass && k > i), n = nexts[0], prev = calls.slice(0, i + 1).findLastIndex((x) => !x.pass), off = (k: number) => cut >= 0 && k >= cut, late = c.lateMinutes(run) * 60, when = (k: number) => hms(calls[k].arr + late);
    if (standing) { const left = Math.round((calls[i].dep - a.t) / 5) * 5; this.next.replaceChildren(h('span', {}, '停靠'), app.name(calls[i].c)); this.away.textContent = i === calls.length - 1 ? '終點站' : still ? '等待中' : left > 90 ? `${hms(calls[i].dep + late)} 開車` : left > 0 ? `${left} 秒後開車` : '準備開車'; }
    else if (n) { const d = calls[n.k].m - m, s = calls[n.k].arr - a.t; this.next.replaceChildren(h('span', {}, '下一站'), app.name(n.x.c)); this.away.textContent = off(n.k) ? '這一站起取消' : `還有 ${d >= 1000 ? `${(d / 1000).toFixed(1)} 公里` : `${Math.round(d / 10) * 10} 公尺`}${still ? '，到站時間未定' : c.openAt(run, n.k) ? '，前方路線不通' : `，${when(n.k)} 到${s < 90 ? `，${Math.max(0, Math.round(s / 5) * 5)} 秒後` : ''}`}`; }
    const from = standing ? i : Math.max(0, prev), to = n?.k ?? i, A = calls[from].m, B = calls[to].m; this.track.style.setProperty('--done', `${B > A ? Math.max(0, Math.min(100, ((m - A) / (B - A)) * 100)) : 0}%`);
    const rest = (standing ? nexts : nexts.slice(1)).slice(0, 2); this.then.textContent = rest.length ? `再來 ${rest.map(({ x, k }) => `${app.name(x.c)} ${off(k) ? '停駛' : still ? '' : c.openAt(run, k) ? '時間未定' : when(k)}`.trim()).join('，')}` : '';
    const quiet = c.silentText(run), min = c.lateMinutes(run), text = cut > 0 ? `${app.name(calls[cut].c)}起取消，只開到${app.name(calls[nexts.filter(({ k }) => k < cut).at(-1)?.k ?? i].c)}${min > 0 ? `，晚 ${min} 分` : ''}` : quiet ? `${quiet}，位置為推估` : c.held(run) ? '前方路線受阻，停車等待，位置為推估' : c.unsure(run) ? `臺鐵看板 ${c.unsure(run)} 分鐘沒有更新，先停在這裡` : c.stuckNow(run) ? `停在原地，晚 ${min} 分` : c.reported(run) ? (min > 0 ? `晚 ${min} 分` : '準點') : '', let_ = waitsOf(app, run, doingOf(app, run))[0], all = [text, let_?.text.join('')].filter(Boolean).join('。');
    this.state.textContent = all; this.state.hidden = !all; this.state.classList.toggle('bad', cut > 0 || !!quiet || still || min > 0);
  }
}

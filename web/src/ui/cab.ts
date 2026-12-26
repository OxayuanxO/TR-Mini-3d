// Riding along inside a train. From the driver's cab: the line ahead, with speed, the next stop, and how the train is doing.
// From a passenger's window: the car around one's seat (ride/), what passes outside, and the display that tells the next stop (pids/).
import { LngLat } from 'maplibre-gl';
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import { iconSvg } from '../map/macro.ts';
import { place } from '../map/place.ts';
import type { Active, Run } from '../core/data.ts';
import { lean, lift, roll } from '../../../shared/cant.ts';
import { hms } from '../../../shared/model/engine.ts';
import { doingOf, waitsOf } from '../core/doing.ts';
import type { Pids } from '../scene/pids/index.ts';

const FAR = 45,
  EYE = 2.85,
  DOWN = 3.4,
  TOP = 160,
  FOV = 36.87,
  /** Where a passenger looks at first: degrees from straight ahead, and down. */ ASIDE = 56,
  LOW = 1.5;
type Seat = 1 | -1 | 0;
const lngLat = (p: [number, number, number]): [number, number] => [
  p[0] * 360 - 180,
  (Math.atan(Math.exp((0.5 - p[1]) * 2 * Math.PI)) * 360) / Math.PI - 90,
];
const HANDLERS = [
  'dragPan',
  'dragRotate',
  'scrollZoom',
  'doubleClickZoom',
  'touchZoomRotate',
  'touchPitch',
  'keyboard',
  'boxZoom',
] as const;
const svg = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
/** Speedometer: a dial from 0 to 160 km/h. */
function dial() {
  const turn = (v: number) => -120 + (Math.min(TOP, v) / TOP) * 240,
    at = (v: number, r: number) => {
      const a = ((turn(v) - 90) * Math.PI) / 180;
      return [60 + r * Math.cos(a), 60 + r * Math.sin(a)];
    },
    el = svg('svg', { viewBox: '0 0 120 106', class: 'dial', 'aria-hidden': 'true' });
  for (let v = 0; v <= TOP; v += 10) {
    const big = v % 40 === 0,
      [x1, y1] = at(v, 54),
      [x2, y2] = at(v, big ? 45 : 49);
    el.append(svg('line', { x1, y1, x2, y2, class: big ? 'big' : '' }));
    if (big) {
      const [x, y] = at(v, 35),
        t = svg('text', { x, y: y + 3.4 });
      t.textContent = String(v);
      el.append(t);
    }
  }
  const needle = svg('path', { d: 'M58.6 62 60 14 61.4 62Z', class: 'needle' });
  el.append(needle, svg('circle', { cx: 60, cy: 60, r: 4.5, class: 'hub' }));
  return {
    el,
    set(v: number) {
      needle.setAttribute('transform', `rotate(${turn(v)} 60 60)`);
    },
  };
}

export class Cab {
  run: Run | null = null;
  private app: App;
  private look = { yaw: 0, tilt: 0, held: false, at: 0 };
  private last = 0;
  private gone = 0;
  /** 0 in the driver's cab, 1 at a window on the left, -1 on the right. */ seat: Seat = 0;
  private pids: Pids | null = null;
  private asked = false;
  /** Whether one already looks at the middle of the window, or has turned one's head. */ private aimed = false;
  private board = h('div.cab-board', { hidden: true }, h('p.note', {}));
  private modes: HTMLButtonElement[] = [];
  private swap = h('button.second.cab-swap', {
    type: 'button',
    hidden: true,
    onclick: () => this.sit(this.seat > 0 ? -1 : 1),
  }) as HTMLButtonElement;
  private gauge = dial();
  private speed = h('b.no.kmh', {});
  private title = h('p.cab-title', {});
  private next = h('p.cab-next', {});
  private away = h('p.cab-away', {});
  private state = h('p.cab-state', { role: 'status' });
  private then = h('p.cab-then', {});
  private track = h('div.cab-track', {});
  el = h(
    'section.cab',
    { hidden: true, 'aria-label': '車內視角' },
    this.board,
    h(
      'div.cab-speed',
      {},
      this.gauge.el as unknown as Node,
      h('p', {}, this.speed, h('span', {}, '公里／時'), basis('estimate')),
    ),
    h('div.cab-info', {}, this.title, this.next, this.away, this.track, this.then, this.state),
    h(
      'div.cab-keys',
      {},
      h(
        'div.tabs.cab-modes',
        { role: 'group', 'aria-label': '坐在哪裡' },
        ...(this.modes = [
          ['駕駛艙', 0],
          ['乘客窗', 1],
        ].map(
          ([t, s]) =>
            h(
              'button',
              {
                type: 'button',
                'aria-pressed': 'false',
                onclick: () => {
                  if (!s !== !this.seat) this.sit(s as Seat);
                },
              },
              t as string,
            ) as HTMLButtonElement,
        )),
      ),
      this.swap,
      h('button.primary', { type: 'button', onclick: () => this.leave() }, '離開車內'),
      h('p', {}, '拖曳可轉頭'),
    ),
  );
  constructor(app: App) {
    this.app = app;
    let x = 0,
      y = 0;
    const box = app.map.getCanvasContainer();
    box.addEventListener('pointerdown', (e) => {
      if (!this.run) return;
      this.look.held = true;
      x = e.clientX;
      y = e.clientY;
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', (e) => {
      if (!this.run || !this.look.held) return;
      const k = 70 / Math.min(innerWidth, 900);
      this.nod(-(e.clientX - x) * k, -(e.clientY - y) * k * 0.5);
      x = e.clientX;
      y = e.clientY;
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      box.addEventListener(t, () => {
        this.look.held = false;
        this.look.at = performance.now();
      });
  }
  /** Turns the head by so many degrees to the right and down. A passenger can look all round, a driver keeps to the line. */
  private nod(right: number, down: number) {
    const { look } = this,
      yaw = look.yaw + right,
      tilt = look.tilt + down;
    if (this.seat) {
      look.yaw = ((yaw + 540) % 360) - 180;
      look.tilt = Math.max(-35, Math.min(50, tilt));
    } else {
      look.yaw = Math.max(-100, Math.min(100, yaw));
      look.tilt = Math.max(-1, Math.min(22, tilt));
    }
  }
  /** The same with the arrow keys. */
  turn(key: string): boolean {
    const d = (
      { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] } as Record<
        string,
        [number, number]
      >
    )[key];
    if (!d) return false;
    this.aimed = true;
    this.nod(...d);
    this.look.at = performance.now();
    return true;
  }
  enter(run: Run, seat: Seat = this.seat) {
    const { app } = this,
      { map } = app;
    if (app.control.cancelled(run) || app.control.ended(run)) {
      app.toast(`${run.train.no} 次${app.control.cancelled(run) ? '今天停駛' : '已經提前結束'}，沒有車內畫面`);
      return;
    }
    app.selectRun(run, { fly: true, panel: false });
    map.stop();
    app.close();
    app.selected = run.key;
    app.follow = false;
    this.run = run;
    this.gone = 0;
    if (app.clock.speed > 10) app.clock.setSpeed(1);
    map.setCenterClampedToGround(false);
    this.sit(seat);
    for (const k of HANDLERS) map[k].disable();
    if (app.micro) app.micro.cabin = run.key;
    document.body.classList.add('cab-on');
    this.el.hidden = false;
    app.map.resize();
    this.tick();
    this.modes[seat ? 1 : 0].focus({ preventScroll: true });
  }
  /** Changes places: to the driver's cab, or to a window on the left or right. */
  sit(seat: Seat) {
    const { map } = this.app,
      tall = innerHeight > innerWidth;
    this.seat = seat;
    this.aimed = false;
    this.look = { yaw: -seat * ASIDE, tilt: seat ? LOW : 0, held: false, at: 0 };
    map.setMaxPitch(seat ? 150 : 88);
    map.setVerticalFieldOfView(seat ? (tall ? 74 : 60) : tall ? 62 : 48);
    this.el.classList.toggle('cab-window', !!seat);
    this.modes.forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === !!seat)));
    this.swap.hidden = !seat;
    this.swap.textContent = seat > 0 ? '改看右側' : '改看左側';
    this.board.hidden = !seat || !this.pids;
    if (seat && !this.pids && !this.asked) {
      this.asked = true;
      void import('../scene/pids/index.ts').then(
        ({ Pids }) => {
          this.pids = new Pids(this.app);
          this.board.prepend(this.pids.canvas);
          new ResizeObserver(() => this.pids!.fit(this.board.clientWidth)).observe(this.board);
          this.board.hidden = !this.seat;
        },
        () => {
          this.asked = false;
          this.app.toast('旅客資訊顯示器載入失敗，請檢查網路');
        },
      );
    }
  }
  /** Back outside, next to the train if it is still running. */
  leave(say?: string) {
    const { app, run } = this,
      { map } = app;
    if (!run) return;
    this.run = null;
    if (app.micro) {
      app.micro.cabin = null;
      app.micro.seat = 0;
    }
    document.body.classList.remove('cab-on');
    this.el.hidden = true;
    map.resize();
    this.houses(null, false);
    const at = map.getCenter(),
      bearing = map.getBearing();
    for (const k of HANDLERS) map[k].enable();
    map.setCenterClampedToGround(true);
    map.setVerticalFieldOfView(FOV);
    map.jumpTo({ center: at, zoom: 18.2, pitch: 60, bearing: bearing + 150, roll: 0 });
    map.setMaxPitch(75);
    if (say) app.toast(say);
    const on = app.data.active(app.clock.date, app.clock.sec, app.delayOf).some((x) => x.run.key === run.key);
    if (on) app.selectRun(run, { near: true });
    else app.selectRun(run);
  }
  /** Puts the camera behind the windscreen. Called for every picture while riding. */
  steer(a: Active | undefined, now: number) {
    const { app, look } = this,
      { map } = app,
      dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!a) {
      if (!this.gone) this.gone = now;
      else if (now - this.gone > 600) {
        const r = this.run!,
          done = app.control.cancelled(r) || app.control.ended(r);
        this.leave(done ? `${r.train.no} 次已取消，後面不再行駛` : `已抵達終點${app.name(r.train.calls.at(-1)!.c)}`);
      }
      return;
    }
    this.gone = 0;
    if (app.micro) {
      app.micro.cabin = a.run.key;
      app.micro.seat = this.seat;
    }
    if (this.seat && this.beside(a, now)) return;
    if (!look.held && now - look.at > 2500) {
      const k = Math.exp(-dt * 2.2);
      look.yaw *= k;
      look.tilt *= k;
    }
    const sight = app.micro?.ahead(a, app.data.tracks(a.run).k, FAR) ?? null,
      flat = sight ? null : place(app.data.net, a.run.train, a.where),
      eye = sight ? lngLat(sight.eye) : flat!.p,
      z = sight ? Math.max(0, sight.eye[2]) : 0,
      cos = Math.cos((eye[1] * Math.PI) / 180);
    const to = sight ? lngLat(sight.aim) : [eye[0] + flat!.q[0], eye[1] + flat!.q[1]],
      slope = sight ? Math.atan2(sight.aim[2] - sight.eye[2], FAR) : 0,
      heading = Math.atan2((to[0] - eye[0]) * cos, to[1] - eye[1]) + (look.yaw * Math.PI) / 180,
      turn = (look.yaw * Math.PI) / 180,
      bank = sight ? roll(sight.cant) : 0,
      down = ((DOWN + look.tilt) * Math.PI) / 180 - slope + bank * Math.sin(turn);
    if (bank) {
      const side = lean(sight!.cant, EYE),
        along = heading - turn;
      eye[0] -= (Math.cos(along) * side) / (111320 * cos);
      eye[1] += (Math.sin(along) * side) / 110800;
    } // the cab leans with the track in curves
    this.houses(a, !!sight && sight.under > 0.5 && sight.out > 280);
    // aim at the ground ahead, so that the map has a centre to work with
    const reach = Math.max(12, Math.min(90, EYE / Math.tan(Math.max(0.03, down)))),
      aim = new LngLat(
        eye[0] + (Math.sin(heading) * reach) / (111320 * cos),
        eye[1] + (Math.cos(heading) * reach) / 110800,
      ),
      high = EYE + z + lift(sight?.cant ?? 0);
    map.jumpTo({
      ...map.calculateCameraOptionsFromTo(
        new LngLat(eye[0], eye[1]),
        high,
        aim,
        high - Math.tan(Math.max(0.03, down)) * reach,
      ),
      roll: (bank * Math.cos(turn) * 180) / Math.PI,
      padding: { top: 0, bottom: 0, left: 0, right: 0 },
    });
  }
  /** Puts the camera where the passenger's eyes are. False while the tracks are not here yet: until then the view is that from the cab. */
  private beside(a: Active, now: number): boolean {
    const { app, look } = this,
      { map } = app,
      s = app.micro?.seated(a, app.data.tracks(a.run).k);
    if (!s) return false;
    const room = app.micro!.inside?.room;
    if (look.held) this.aimed = true;
    if (room && !this.aimed) {
      this.aimed = true;
      look.yaw = -this.seat * room.aim;
    }
    const e = s.turn.elements,
      yaw = (-look.yaw * Math.PI) / 180,
      tilt = (look.tilt * Math.PI) / 180,
      to = (x: number, y: number, z: number) => [0, 1, 2].map((i) => e[i] * x + e[4 + i] * y + e[8 + i] * z);
    // the direction of the eyes and that to their right, from the car to the ground; the car leans and climbs, and the picture with it
    const D = to(Math.cos(yaw) * Math.cos(tilt), Math.sin(yaw) * Math.cos(tilt), -Math.sin(tilt)),
      R = to(Math.sin(yaw), -Math.cos(yaw), 0),
      b = Math.atan2(D[0], D[1]),
      up = [-Math.sin(b) * D[2], -Math.cos(b) * D[2], Math.sin(b) * D[0] + Math.cos(b) * D[1]],
      turn = Math.atan2(-(R[0] * up[0] + R[1] * up[1] + R[2] * up[2]), R[0] * Math.cos(b) - R[1] * Math.sin(b));
    const eye = lngLat(s.at),
      cos = Math.cos((eye[1] * Math.PI) / 180),
      high = s.at[2] + Math.max(0, -s.track[2]),
      reach = 20,
      aim = new LngLat(eye[0] + (D[0] * reach) / (111320 * cos), eye[1] + (D[1] * reach) / 110800);
    this.houses(a, s.under > 0.5 && s.out > 280);
    map.jumpTo({
      ...map.calculateCameraOptionsFromTo(new LngLat(eye[0], eye[1]), high, aim, high + D[2] * reach),
      roll: (turn * 180) / Math.PI,
      padding: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    if (this.pids && this.seat) {
      this.pids.update(a, s, this.seat, app.micro!.inside, now);
      const p = this.board.lastElementChild!;
      if (p.textContent !== this.pids.note) p.textContent = this.pids.note;
    }
    return true;
  }
  /** Houses beside the line, see relief.ts. */
  private houses(a: Active | null, deep: boolean) {
    this.app.relief?.update(a, deep, false);
  }
  /** Fills in the dashboard, five times a second. */
  tick() {
    const { app, run } = this;
    if (!run) return;
    const a = app.data.active(app.clock.date, app.clock.sec, app.delayOf).find((x) => x.run.key === run.key),
      { calls } = run.train,
      last = calls.at(-1)!;
    this.title.replaceChildren(iconSvg(run.kind, 18), h('b.no', {}, run.train.no), ` 往${app.name(last.c)}`);
    if (!a) return;
    const w = a.where,
      i = w.kind === 'run' ? w.from : w.at,
      m = w.kind === 'run' ? calls[i].m + (calls[i + 1].m - calls[i].m) * w.frac : calls[i].m,
      c = app.control,
      cut = c.cutAt(run),
      still = c.held(run) || c.unsure(run) > 0 || c.stuckNow(run),
      v = w.kind === 'run' && !still ? w.speed * 3.6 : 0;
    this.speed.textContent = String(Math.round(v));
    this.gauge.set(v);
    const standing = w.kind === 'stop' && !calls[i].hold,
      nexts = calls.map((x, k) => ({ x, k })).filter(({ x, k }) => !x.pass && k > i),
      n = nexts[0],
      prev = calls.slice(0, i + 1).findLastIndex((x) => !x.pass),
      off = (k: number) => cut >= 0 && k >= cut,
      late = c.lateMinutes(run) * 60,
      when = (k: number) => hms(calls[k].arr + late);
    if (standing) {
      const left = Math.round((calls[i].dep - a.t) / 5) * 5;
      this.next.replaceChildren(h('span', {}, '停靠'), app.name(calls[i].c));
      this.away.textContent =
        i === calls.length - 1
          ? '終點站'
          : still
            ? '等待中'
            : left > 90
              ? `${hms(calls[i].dep + late)} 開車`
              : left > 0
                ? `${left} 秒後開車`
                : '準備開車';
    } else if (n) {
      const d = calls[n.k].m - m,
        s = calls[n.k].arr - a.t;
      this.next.replaceChildren(h('span', {}, '下一站'), app.name(n.x.c));
      this.away.textContent = off(n.k)
        ? '這一站起取消'
        : `還有 ${d >= 1000 ? `${(d / 1000).toFixed(1)} 公里` : `${Math.round(d / 10) * 10} 公尺`}${still ? '，到站時間未定' : c.openAt(run, n.k) ? '，前方路線不通' : `，${when(n.k)} 到${s < 90 ? `，${Math.max(0, Math.round(s / 5) * 5)} 秒後` : ''}`}`;
    }
    const from = standing ? i : Math.max(0, prev),
      to = n?.k ?? i,
      A = calls[from].m,
      B = calls[to].m;
    this.track.style.setProperty('--done', `${B > A ? Math.max(0, Math.min(100, ((m - A) / (B - A)) * 100)) : 0}%`);
    const rest = (standing ? nexts : nexts.slice(1)).slice(0, 2);
    this.then.textContent = rest.length
      ? `再來 ${rest.map(({ x, k }) => `${app.name(x.c)} ${off(k) ? '停駛' : still ? '' : c.openAt(run, k) ? '時間未定' : when(k)}`.trim()).join('，')}`
      : '';
    const quiet = c.silentText(run),
      min = c.lateMinutes(run),
      text =
        cut > 0
          ? `${app.name(calls[cut].c)}起取消，只開到${app.name(calls[nexts.filter(({ k }) => k < cut).at(-1)?.k ?? i].c)}${min > 0 ? `，晚 ${min} 分` : ''}`
          : quiet
            ? `${quiet}，位置為推估`
            : c.held(run)
              ? '前方路線受阻，停車等待，位置為推估'
              : c.unsure(run)
                ? `臺鐵看板 ${c.unsure(run)} 分鐘沒有更新，先停在這裡`
                : c.stuckNow(run)
                  ? `停在原地，晚 ${min} 分`
                  : c.reported(run)
                    ? min > 0
                      ? `晚 ${min} 分`
                      : '準點'
                    : '',
      let_ = waitsOf(app, run, doingOf(app, run))[0],
      all = [text, let_?.text.join('')].filter(Boolean).join('。');
    this.state.textContent = all;
    this.state.hidden = !all;
    this.state.classList.toggle('bad', cut > 0 || !!quiet || still || min > 0);
    this.pids?.canvas.setAttribute('aria-label', `車內顯示器，${this.next.textContent}`);
  }
}

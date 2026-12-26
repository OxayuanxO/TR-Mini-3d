// 車輛圖鑑: every set the site can draw, to turn round and look at up close, with its formation and today's trains.
import { headKey } from './parts.ts';
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { hms } from '../../../shared/model/engine.ts';
import { dark } from '../core/theme.ts';
import { fullName } from '../core/rolling.ts';
import { depot } from '../scene/cars/depot.ts';
import { Fleet } from '../scene/cars/fleet.ts';
import { carMaterial, makeLook, setNight } from '../scene/cars/material.ts';
import { isEngine, numbers, ROLE, STOCK, type Lod } from '../scene/cars/stock.ts';
import { lengthOf, strip, unitsOf } from './sprites.ts';

const FOV = 30,
  still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The stage: a train on a piece of track that can be turned with a finger, the mouse or the arrow keys. */
class Stage {
  readonly canvas = h('canvas.stage', {
    tabIndex: 0,
    'aria-label': '3D 模型。拖動旋轉，滾輪或兩指縮放，左右鍵換車廂。',
  });
  private r = new WebGLRenderer({ canvas: this.canvas, antialias: true });
  private scene = new Scene();
  private cam = new PerspectiveCamera(FOV, 1, 0.5, 900);
  private look = makeLook();
  private fleet: Fleet;
  private sun = new DirectionalLight('#ffffff', 2.1);
  private sky = new AmbientLight('#ffffff', 1.75);
  private ground = new MeshLambertMaterial();
  private bed = new MeshLambertMaterial();
  private wood = new MeshLambertMaterial();
  private steel = new MeshLambertMaterial();
  private units: { id: string; flip: boolean; x: number }[] = [];
  private half = 10;
  private dirty = true;
  private loop = 0;
  private off: () => void;
  private ro: ResizeObserver;
  private now = { x: 0, yaw: 35, pitch: 9, dist: 34 };
  private want = { x: 0, yaw: 35, pitch: 9, dist: 34 };
  private m = new Matrix4();
  private n = new Matrix4();
  onpick: (i: number) => void = () => {};
  index = 0;
  night = false;
  constructor() {
    const d = depot(),
      { scene } = this;
    this.fleet = new Fleet(scene, d, carMaterial(this.look, d.letters), d.faint);
    this.off = d.onready(() => {
      this.dirty = true;
    });
    this.sun.position.set(0.5, -0.8, 1.3);
    this.cam.up.set(0, 0, 1);
    scene.add(this.sun, this.sky);
    const floor = new Mesh(new PlaneGeometry(1600, 1600), this.ground),
      bed = new Mesh(new BoxGeometry(700, 3.1, 0.3), this.bed);
    floor.position.z = -0.62;
    bed.position.z = -0.46;
    scene.add(floor, bed);
    const ties = new InstancedMesh(new BoxGeometry(0.24, 2.1, 0.16), this.wood, 1000);
    for (let i = 0; i < 1000; i++) ties.setMatrixAt(i, this.m.makeTranslation((i - 500) * 0.65, 0, -0.24));
    scene.add(ties);
    for (const y of [-0.5685, 0.5685]) {
      const rail = new Mesh(new BoxGeometry(700, 0.065, 0.15), this.steel);
      rail.position.set(0, y, -0.085);
      scene.add(rail);
    }
    this.light(dark());
    this.gestures();
    this.ro = new ResizeObserver(() => {
      this.dirty = true;
    });
    this.ro.observe(this.canvas);
    const step = () => {
      this.loop = requestAnimationFrame(step);
      this.draw();
    };
    step();
  }
  light(night: boolean) {
    this.night = night;
    setNight(this.look, night ? 1 : 0);
    this.sun.intensity = night ? 0.55 : 2.1;
    this.sky.intensity = night ? 0.62 : 1.75;
    this.scene.background = new Color(night ? '#0c1519' : '#dfe8e9');
    this.ground.color.set(night ? '#27353b' : '#cfdad9');
    this.bed.color.set('#a5a9a3');
    this.wood.color.set('#7d8280');
    this.steel.color.set('#5c666b');
    this.dirty = true;
  }
  show(cars: { id: string; flip: boolean }[]) {
    const len = cars.reduce((n, u) => n + STOCK[u.id].len, 0);
    let x = len / 2;
    this.half = len / 2;
    this.units = cars.map((u) => {
      const w = STOCK[u.id].len,
        at = x - w / 2;
      x -= w;
      return { ...u, x: at };
    });
    this.index = 0;
    this.want = { x: this.units[0].x + 1.5, yaw: 35, pitch: 9, dist: Math.max(30, STOCK[cars[0].id].len * 1.7) };
    this.now = { ...this.want, x: this.want.x - (still() ? 0 : 5) };
    this.dirty = true;
  }
  car(i: number) {
    this.index = Math.max(0, Math.min(this.units.length - 1, i));
    const u = this.units[this.index],
      end = this.index === this.units.length - 1;
    this.want.x = u.x;
    this.want.yaw = this.index === 0 ? 35 : end ? 145 : 62;
    this.onpick(this.index);
  }
  view(kind: 'front' | 'side' | 'above') {
    const u = this.units[this.index];
    this.want = {
      x: u.x + (kind === 'front' ? STOCK[u.id].len / 2 - 1 : 0),
      yaw: kind === 'front' ? 8 : 90,
      pitch: kind === 'above' ? 58 : 4,
      dist: kind === 'front' ? 15 : ((STOCK[u.id].len * 1.45) / Math.min(1.6, Math.max(0.6, this.cam.aspect))) * 1.25,
    };
  }
  private gestures() {
    const c = this.canvas,
      at = new Map<number, { x: number; y: number }>();
    let span = 0;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      span = 0;
    });
    c.addEventListener('pointermove', (e) => {
      const was = at.get(e.pointerId);
      if (!was) return;
      const dx = e.clientX - was.x,
        dy = e.clientY - was.y,
        perPx = (2 * this.now.dist * Math.tan((FOV * Math.PI) / 360)) / c.clientHeight;
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (at.size === 1 && !e.shiftKey && e.buttons !== 2) {
        this.want.yaw -= dx * 0.35;
        this.want.pitch = Math.max(1, Math.min(85, this.want.pitch + dy * 0.28));
      } else {
        const [p, q] = [...at.values()],
          s = q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
        if (s && span) this.reach(span / s);
        span = s;
        this.slide((-dx / at.size) * perPx);
      }
      Object.assign(this.now, { yaw: this.want.yaw, pitch: this.want.pitch, dist: this.want.dist, x: this.want.x });
      this.dirty = true;
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      c.addEventListener(t, (e) => {
        at.delete(e.pointerId);
        span = 0;
      });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.reach(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0035));
      },
      { passive: false },
    );
    c.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === 'ArrowLeft') this.car(this.index - 1);
      else if (k === 'ArrowRight') this.car(this.index + 1);
      else if (k === 'ArrowUp' || k === '+') this.reach(0.85);
      else if (k === 'ArrowDown' || k === '-') this.reach(1.18);
      else return;
      e.preventDefault();
    });
  }
  private reach(f: number) {
    this.want.dist = Math.max(6, Math.min(Math.max(60, this.half * 4), this.want.dist * f));
  }
  private slide(d: number) {
    const s = Math.sin((this.want.yaw * Math.PI) / 180);
    this.want.x = Math.max(
      -this.half,
      Math.min(this.half, this.want.x + d * (s >= 0 ? 1 : -1) * Math.max(0.35, Math.abs(s))),
    );
  }
  private draw() {
    const { now, want, canvas: c } = this,
      k = still() ? 1 : 0.16;
    let far = 0;
    for (const key of ['x', 'yaw', 'pitch', 'dist'] as const) {
      const d = want[key] - now[key];
      far = Math.max(far, Math.abs(d));
      now[key] = Math.abs(d) < 0.004 ? want[key] : now[key] + d * k;
    }
    if ((!this.dirty && far < 0.004) || !c.clientWidth) return;
    this.dirty = false;
    const w = c.clientWidth,
      hh = c.clientHeight,
      dpr = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) {
      this.r.setPixelRatio(dpr);
      this.r.setSize(w, hh, false);
    }
    this.cam.aspect = w / hh;
    this.cam.updateProjectionMatrix();
    const yaw = (now.yaw * Math.PI) / 180,
      pitch = (now.pitch * Math.PI) / 180,
      z = 1.9,
      cam = this.cam;
    cam.position.set(
      now.x + Math.cos(yaw) * Math.cos(pitch) * now.dist,
      -Math.sin(yaw) * Math.cos(pitch) * now.dist,
      z + Math.sin(pitch) * now.dist,
    );
    cam.lookAt(now.x, 0, z);
    this.look.eye.value.copy(cam.position);
    this.fleet.begin();
    this.units.forEach((u, i) => {
      const d = Math.max(4, Math.hypot(cam.position.x - u.x, cam.position.y, cam.position.z) - STOCK[u.id].len / 2),
        px = (20 * hh * dpr) / (2 * d * Math.tan((FOV * Math.PI) / 360)),
        lod: Lod = px > 130 ? 0 : px > 40 ? 1 : 2,
        m = this.m.makeRotationZ(u.flip ? Math.PI : 0).setPosition(u.x, 0, 0),
        first = i === 0,
        last = i === this.units.length - 1;
      if (
        this.fleet.car(
          u.id,
          lod,
          false,
          m,
          first && !u.flip ? 1 : last && u.flip ? 2 : 0,
          first && u.flip ? 1 : last && !u.flip ? 2 : 0,
        ) === 0
      )
        for (const x of STOCK[u.id].at) this.fleet.bogie(u.id, false, this.n.makeTranslation(x, 0, 0).premultiply(m));
    });
    this.fleet.end();
    this.r.render(this.scene, cam);
  }
  close() {
    cancelAnimationFrame(this.loop);
    this.off();
    this.ro.disconnect();
    this.fleet.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
  }
}

let last = 'emu3000';
export function openGallery(app: App, id?: string) {
  document.querySelector('dialog.gallery')?.remove();
  const { rolling } = app.data;
  if (id && rolling.sets[id]) last = id;
  const stage = new Stage(),
    list = h('div.sets', { role: 'group', 'aria-label': '選擇車輛' }),
    formation = h('div.formation'),
    info = h('div.set-info'),
    which = h('p.note', { 'aria-live': 'polite' }),
    buttons = new Map<string, HTMLButtonElement>();
  const today = new Map<string, Run[]>();
  for (const r of app.data.day(app.clock.date)) {
    const k = rolling.of(r).id;
    (today.get(k) ?? today.set(k, []).get(k)!).push(r);
  }
  const close = () => dialog.close();
  const choose = (k: string) => {
    last = k;
    const set = rolling.sets[k],
      units = unitsOf(set),
      scale = 6.5;
    for (const [x, b] of buttons) b.setAttribute('aria-pressed', String(x === k));
    buttons.get(k)!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    stage.show(units);
    let x = 0;
    const nums = numbers(set.cars, set.nums),
      coaches = nums.filter(Boolean).length,
      label = (i: number) =>
        [nums[i] ? `第 ${nums[i]} 車` : isEngine(units[i].id) ? '機車' : '', ROLE[units[i].id]]
          .filter(Boolean)
          .join('，');
    const marks = units.map((u, i) => {
      const w = STOCK[u.id].len * scale,
        b = h(
          'button.car',
          {
            type: 'button',
            'aria-label': label(i),
            title: label(i),
            style: `left:${x}px;width:${w}px`,
            onclick: () => stage.car(i),
          },
          units.length > 1 ? nums[i] : '',
        );
      x += w;
      return b;
    });
    const pick = (i: number, quiet = false) => {
      marks.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
      which.textContent = units.length > 1 ? label(i) : '';
      if (!quiet)
        marks[i].scrollIntoView({ block: 'nearest', inline: 'center', behavior: still() ? 'auto' : 'smooth' });
    };
    stage.onpick = pick;
    formation.replaceChildren(
      h('div.formation-in', { style: `width:${Math.ceil(x)}px` }, strip(set, Math.ceil(x), scale, 0), ...marks),
    );
    formation.scrollLeft = 0;
    pick(0, true);
    const runs = (today.get(k) ?? []).sort((a, b) => a.train.start - b.train.start),
      next = runs.filter((r) => r.train.end > app.clock.sec),
      some = (next.length ? next : runs).slice(0, 10);
    info.replaceChildren(
      h('h3', {}, fullName(set)),
      h('p', {}, set.text),
      which,
      h(
        'p.note',
        {},
        `${coaches && coaches < units.length ? `${coaches} 節客車，含機車${set.cars.some((c) => c.includes('van-')) ? '與行李車' : ''}共 ${units.length} 輛` : `${units.length} 節`}，約 ${Math.round(lengthOf(set))} 公尺`,
      ),
      runs.length
        ? h(
            'p.note',
            {},
            `這天有 ${runs.length} 班以這款車表示 `,
            basis(
              runs.some((r) => {
                const c = rolling.of(r);
                return c.tone || c.src === 'estimate';
              })
                ? 'estimate'
                : 'official',
            ),
            runs.length > some.length ? `，現在在跑和接下來的 ${some.length} 班，依發車時刻：` : '：',
          )
        : h('p.note', {}, '這天的時刻表沒有班次使用這款車。想看它上路，可以在任何一班車的面板按「依據與更換」。'),
      h(
        'div.next',
        {},
        ...some.map((r) =>
          h(
            'button.chip',
            {
              type: 'button',
              onclick: () => {
                close();
                app.selectRun(r, { near: true });
              },
            },
            h('b.no', {}, r.train.no),
            ` ${hms(r.train.calls[0].dep)} ${app.name(r.train.calls[0].c)}`,
          ),
        ),
      ),
    );
  };
  const groups = [...new Set(Object.values(rolling.sets).map((s) => s.group))];
  list.append(
    ...groups.flatMap((g) => [
      h('h3', {}, g),
      ...Object.entries(rolling.sets)
        .filter(([, s]) => s.group === g)
        .map(([k, s]) => {
          const b = h(
            'button.set',
            { type: 'button', 'aria-pressed': 'false', onclick: () => choose(k) },
            strip(s, 208, 4),
            h('span', {}, fullName(s)),
          );
          buttons.set(k, b);
          return b;
        }),
    ]),
  );
  const night = h(
    'button',
    {
      type: 'button',
      'aria-pressed': String(stage.night),
      onclick: () => {
        stage.light(!stage.night);
        night.setAttribute('aria-pressed', String(stage.night));
      },
    },
    '夜間',
  );
  const dialog = h(
    'dialog.gallery',
    {
      'aria-labelledby': 'gallery-title',
      onclose: () => {
        stage.close();
        dialog.remove();
      },
    },
    h(
      'header',
      {},
      h('h2', { id: 'gallery-title' }, '車輛圖鑑'),
      headKey('button.close', 'close', '關閉', close),
    ),
    h(
      'div.gallery-in',
      {},
      list,
      h(
        'div.show',
        {},
        h(
          'div.stage-box',
          {},
          stage.canvas,
          h(
            'div.tabs',
            { role: 'group', 'aria-label': '視角' },
            ...(
              [
                ['front', '車頭'],
                ['side', '側面'],
                ['above', '車頂'],
              ] as const
            ).map(([v, t]) => h('button', { type: 'button', onclick: () => stage.view(v) }, t)),
            night,
          ),
        ),
        formation,
        info,
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  choose(last);
}

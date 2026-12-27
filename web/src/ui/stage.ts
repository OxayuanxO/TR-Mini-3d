// The stage of the 車輛圖鑑: one set on a piece of track, to turn round, look at from the front, the side or above, and light up.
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
import { dark } from '../core/theme.ts';
import { depot } from '../scene/cars/depot.ts';
import { Fleet } from '../scene/cars/fleet.ts';
import { carMaterial, makeLook, setNight } from '../scene/cars/material.ts';
import { isEngine, numbers, ROLE, STOCK, type Lod } from '../scene/cars/stock.ts';
import { h } from '../core/dom.ts';
import { lengthOf, strip, unitsOf } from './sprites.ts';

const FOV = 30,
  still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The stage: a train on a piece of track that can be turned with a finger, the mouse or the arrow keys. */
export class Stage {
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

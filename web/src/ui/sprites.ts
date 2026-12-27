// Side views of cars, drawn once each and kept: for formation strips and the small pictures in lists. Car 1 is on the left.
import { AmbientLight, DirectionalLight, Matrix4, Mesh, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { depot } from '../scene/cars/depot.ts';
import { carMaterial, makeLook } from '../scene/cars/material.ts';
import { STOCK, type Lod } from '../scene/cars/stock.ts';
import type { StockSet } from '../core/rolling.ts';

/** Pixels per metre, and the height covered: from just below the rail to a raised pantograph. */
const PPM = 14,
  LOW = -0.15,
  TALL = 5.5;
export const unitsOf = (set: StockSet) => set.cars.map((c) => ({ id: c.replace('!', ''), flip: c[0] === '!' }));
export const lengthOf = (set: StockSet) => unitsOf(set).reduce((n, u) => n + STOCK[u.id].len, 0);

const done = new Map<string, HTMLCanvasElement>(),
  waiting = new Map<string, Set<() => void>>();
let stage: { r: WebGLRenderer; scene: Scene; cam: OrthographicCamera; mat: ReturnType<typeof carMaterial> } | null =
    null,
  off: (() => void) | null = null;
const studio = () => {
  if (stage) return stage;
  const r = new WebGLRenderer({ antialias: true, alpha: true }),
    scene = new Scene(),
    cam = new OrthographicCamera(),
    look = makeLook(),
    sun = new DirectionalLight('#ffffff', 2),
    d = depot();
  look.eye.value.set(0, 400, 40);
  sun.position.set(0.4, 1, 1.1);
  scene.add(new AmbientLight('#ffffff', 1.9), sun);
  r.setPixelRatio(1);
  r.setClearColor(0, 0);
  return (stage = { r, scene, cam, mat: carMaterial(look, d.letters) });
};
function shoot(id: string, flip: boolean, lod: Lod): HTMLCanvasElement | null {
  const d = depot(),
    car = STOCK[id],
    body = d.exact(id, lod),
    kind = lod === 0 ? car.bogie : null,
    gear = kind ? d.bogie(kind) : null;
  if (!body || (kind && !gear)) return null;
  const { r, scene, cam, mat } = studio(),
    w = Math.ceil(car.len * PPM),
    h = Math.ceil(TALL * PPM),
    turn = new Matrix4().makeRotationZ(flip ? Math.PI : 0),
    parts = [
      new Mesh(body, mat),
      ...(gear
        ? car.at.map((x) => {
            const m = new Mesh(gear, mat);
            m.position.x = x;
            return m;
          })
        : []),
    ];
  for (const m of parts) {
    m.updateMatrix();
    m.matrix.premultiply(turn);
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    scene.add(m);
  }
  cam.left = -car.len / 2;
  cam.right = car.len / 2;
  cam.bottom = LOW;
  cam.top = LOW + TALL;
  cam.near = 1;
  cam.far = 80;
  cam.up.set(0, 0, 1);
  cam.position.set(0, 40, 0);
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();
  r.setSize(w, h, false);
  r.render(scene, cam);
  scene.remove(...parts);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(r.domElement, 0, 0);
  return c;
}
/** The picture of a car if it is ready; otherwise `later` is called once it is. */
export function sprite(id: string, flip: boolean, lod: Lod, later: () => void): HTMLCanvasElement | null {
  const key = `${id}/${flip}/${lod}`,
    hit = done.get(key) ?? shoot(id, flip, lod);
  if (hit) {
    done.set(key, hit);
    return hit;
  }
  (waiting.get(key) ?? waiting.set(key, new Set()).get(key)!).add(later);
  off ??= depot().onready(() => {
    for (const [k, fs] of [...waiting]) {
      const [i, f, l] = k.split('/'),
        c = shoot(i, f === 'true', +l as Lod);
      if (c) {
        done.set(k, c);
        waiting.delete(k);
        for (const g of fs) g();
      }
    }
  });
  return null;
}
/** Draws a set from car 1 on into a canvas that is `width` CSS pixels wide, at `scale` pixels per metre. Fills in as cars are ready. */
export function strip(set: StockSet, width: number, scale: number, lod: Lod = 1): HTMLCanvasElement {
  const c = document.createElement('canvas'),
    dpr = Math.min(devicePixelRatio || 1, 2),
    h = Math.ceil(TALL * scale);
  c.width = Math.round(width * dpr);
  c.height = Math.round(h * dpr);
  c.style.width = `${width}px`;
  c.style.height = `${h}px`;
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.imageSmoothingQuality = 'high';
  let x = 0;
  for (const u of unitsOf(set)) {
    const at = x,
      w = STOCK[u.id].len * scale;
    x += w;
    if (at > width) break;
    const put = () => {
      const s = sprite(u.id, u.flip, lod, put);
      if (s) {
        g.clearRect(at, 0, w, h);
        g.drawImage(s, at, 0, w, h);
      } else {
        g.fillStyle = 'rgba(128,146,152,.22)';
        g.fillRect(at + 1, h * 0.3, w - 2, h * 0.5);
      }
    };
    put();
  }
  return c;
}

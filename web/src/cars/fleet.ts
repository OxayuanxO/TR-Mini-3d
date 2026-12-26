// Draws many cars at once: one instanced mesh per car type and level of detail, growing when more are needed.
import {
  CanvasTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { Depot } from './depot.ts';
import { STOCK, type Lod } from './stock.ts';

interface Pool {
  mesh: InstancedMesh;
  ends: InstancedBufferAttribute | null;
  n: number;
  cap: number;
  geo: BufferGeometry;
  mat: Material;
}
const share = (g: BufferGeometry) => {
  const c = new BufferGeometry();
  c.setIndex(g.index);
  for (const [k, a] of Object.entries(g.attributes)) c.setAttribute(k, a);
  return c;
};
const blob = () => {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.filter = 'blur(5px)';
  g.fillStyle = '#000';
  g.fillRect(7, 8, 114, 16);
  if (!g.filter || g.filter === 'none') {
    g.clearRect(0, 0, 128, 32);
    for (let i = 0; i < 8; i++) {
      g.globalAlpha = 0.13;
      g.fillRect(3 + i, 3 + i, 122 - 2 * i, 26 - 2 * i);
    }
  }
  return new CanvasTexture(c);
};
export class Fleet {
  private pools = new Map<string, Pool>();
  private shade = new MeshBasicMaterial({
    map: blob(),
    color: '#000000',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private flat = new PlaneGeometry(1, 1);
  private m = new Matrix4();
  cars = 0;
  private root: Object3D;
  private depot: Depot;
  private paint: Material;
  private faint: Material;
  constructor(root: Object3D, depot: Depot, paint: Material = depot.paint, faint: Material = depot.faint) {
    this.root = root;
    this.depot = depot;
    this.paint = paint;
    this.faint = faint;
  }
  private pool(key: string, geo: BufferGeometry, mat: Material, lamps: boolean): Pool {
    let p = this.pools.get(key);
    if (p && p.n < p.cap && p.geo === geo) return p;
    const cap = p && p.geo === geo ? p.cap * 2 : 16,
      g = share(geo),
      ends = lamps ? new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage) : null;
    if (ends) g.setAttribute('ends', ends);
    const mesh = new InstancedMesh(g, mat, cap);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    const q: Pool = { mesh, ends, n: p?.n ?? 0, cap, geo, mat };
    if (p) {
      mesh.instanceMatrix.array.set(p.mesh.instanceMatrix.array.subarray(0, p.n * 16));
      if (ends && p.ends) (ends.array as Float32Array).set((p.ends.array as Float32Array).subarray(0, p.n * 4));
      this.drop(p);
    }
    if (mat === this.shade) mesh.renderOrder = -1;
    this.root.add(mesh);
    this.pools.set(key, q);
    return q;
  }
  private drop(p: Pool) {
    this.root.remove(p.mesh);
    p.mesh.dispose();
  }
  begin() {
    for (const p of this.pools.values()) p.n = 0;
    this.cars = 0;
  }
  private push(p: Pool, m: Matrix4, a = 0, b = 0, deep = 0, doors = 0) {
    p.mesh.setMatrixAt(p.n, m);
    if (p.ends) p.ends.setXYZW(p.n, a, b, deep, doors);
    p.n++;
  }
  /** Adds a car. `a` and `b` say what the lamps at its front and rear show: 0 dark, 1 white, 2 red, 3 only the light bar, with the headlights off. `deep` is 1 in a tunnel, where the windows are always lit. `doors` from -1 (right side open) to 1 (left side open). Returns the level of detail drawn, or null while it is being built. */
  car(id: string, lod: Lod, faint: boolean, m: Matrix4, a: number, b: number, deep = 0, doors = 0): Lod | null {
    const x = this.depot.car(id, lod);
    if (!x) return null;
    this.push(
      this.pool(`${id}/${x.lod}${faint ? '/faint' : ''}`, x.g, faint ? this.faint : this.paint, true),
      m,
      a,
      b,
      deep,
      doors,
    );
    this.cars++;
    if (!faint && x.lod < 2)
      this.push(
        this.pool('shade', this.flat, this.shade, false),
        this.m
          .makeScale(STOCK[id].len + 1, 4.1, 1)
          .setPosition(0, 0, -0.16)
          .premultiply(m),
      );
    return x.lod;
  }
  bogie(id: string, faint: boolean, m: Matrix4) {
    const k = STOCK[id].bogie,
      g = k && this.depot.bogie(k);
    if (g) this.push(this.pool(`bogie/${k}${faint ? '/faint' : ''}`, g, faint ? this.faint : this.paint, true), m);
  }
  dispose() {
    for (const p of this.pools.values()) this.drop(p);
    this.pools.clear();
    this.shade.map?.dispose();
    this.shade.dispose();
    this.flat.dispose();
  }
  end() {
    for (const [key, p] of this.pools) {
      p.mesh.count = p.n;
      p.mesh.visible = p.n > 0;
      if (!p.n) {
        if (p.cap > 64) {
          this.drop(p);
          this.pools.delete(key);
        }
        continue;
      }
      const i = p.mesh.instanceMatrix;
      i.clearUpdateRanges();
      i.addUpdateRange(0, p.n * 16);
      i.needsUpdate = true;
      if (p.ends) {
        p.ends.clearUpdateRanges();
        p.ends.addUpdateRange(0, p.n * 4);
        p.ends.needsUpdate = true;
      }
    }
  }
}

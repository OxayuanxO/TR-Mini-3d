// Light from the front of trains after dark: a pool of light on the track ahead and a glow around the lamps.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  type Object3D,
} from 'three';

const MOST = 120,
  REACH = 62,
  WIDE = 12;
const beam = () => {
  const W = 512,
    H = 256,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!,
    px = g.createImageData(W, H); // fine enough that its slanting edges do not show steps
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W,
        v = Math.abs(((y + 0.5) * 2) / H - 1),
        half = 0.14 + 0.84 * u,
        edge = Math.max(0, 1 - (v / half) ** 2) ** 1.4,
        fall = Math.min(1, u * 9) * (1 - u) ** 1.6,
        i = (y * W + x) * 4,
        k = Math.round(255 * edge * fall);
      px.data.set([k, k, k, 255], i);
    }
  g.putImageData(px, 0, 0);
  const t = new CanvasTexture(c);
  t.anisotropy = 8;
  return t;
};
const halo = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!,
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.18, '#bbb');
  r.addColorStop(0.5, '#333');
  r.addColorStop(1, '#000');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
};
export class Lamps {
  private cone: InstancedMesh;
  private dots: Points;
  private spot: PointsMaterial;
  private n = 0;
  private k = 0;
  private m = new Matrix4();
  private shift = new Matrix4().makeTranslation(REACH / 2, 0, 0);
  private tint = new Color();
  private lamp = new Color('#ffe9c4');
  private rear = new Color('#ff2a30');
  constructor(root: Object3D) {
    const flat = new PlaneGeometry(REACH, WIDE);
    flat.translate(0, 0, 0.34);
    this.cone = new InstancedMesh(
      flat,
      new MeshBasicMaterial({
        map: beam(),
        color: '#ffffff',
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
      MOST,
    );
    this.cone.instanceMatrix.setUsage(DynamicDrawUsage);
    this.cone.frustumCulled = false;
    this.cone.setColorAt(0, this.lamp);
    this.cone.renderOrder = 2;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(MOST * 6), 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(new Float32Array(MOST * 6), 3).setUsage(DynamicDrawUsage));
    this.spot = new PointsMaterial({
      map: halo(),
      size: 20,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
    });
    this.dots = new Points(g, this.spot);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    root.add(this.cone, this.dots);
  }
  begin() {
    this.n = this.k = 0;
  }
  /** A train's front: `nose` is a frame whose origin is the point between the lamps at rail level, x forward. `power` 0 to 1. */
  front(nose: Matrix4, power: number, halo = true) {
    if (power < 0.03 || this.n >= MOST) return;
    this.cone.setMatrixAt(this.n, this.m.multiplyMatrices(nose, this.shift));
    this.cone.setColorAt(this.n++, this.tint.copy(this.lamp).multiplyScalar(0.46 * power));
    if (halo) this.glow(nose, 0.5, this.lamp, power);
  }
  tail(nose: Matrix4, power: number) {
    if (power >= 0.03) this.glow(nose, -0.5, this.rear, power * 0.7);
  }
  private glow(f: Matrix4, off: number, c: Color, power: number) {
    if (this.k >= MOST * 2) return;
    const e = f.elements,
      p = this.dots.geometry.getAttribute('position') as BufferAttribute,
      q = this.dots.geometry.getAttribute('color') as BufferAttribute,
      z = 1.5;
    p.setXYZ(this.k, e[0] * off + e[8] * z + e[12], e[1] * off + e[9] * z + e[13], e[2] * off + e[10] * z + e[14]);
    q.setXYZ(this.k++, c.r * power, c.g * power, c.b * power);
  }
  end(px: number) {
    this.cone.count = this.n;
    this.cone.visible = this.n > 0;
    this.cone.instanceMatrix.needsUpdate = true;
    if (this.cone.instanceColor) this.cone.instanceColor.needsUpdate = true;
    const g = this.dots.geometry;
    g.setDrawRange(0, this.k);
    this.dots.visible = this.k > 0;
    for (const a of ['position', 'color']) (g.getAttribute(a) as BufferAttribute).needsUpdate = true;
    this.spot.size = Math.max(9, Math.min(46, px * 2.4));
  }
}

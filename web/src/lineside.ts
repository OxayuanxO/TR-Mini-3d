// What passes by the cab window: overhead line masts and wires in the open, lamps and ribs in tunnels. Their places are made up, only their rhythm is real.
import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, CustomBlending, DynamicDrawUsage, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, OneMinusSrcAlphaFactor, SrcAlphaFactor, TorusGeometry, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type P3 = [number, number, number];
const SPAN = 50, RIB = 12, LAMP = 24, SEEN = 620, IN = 340;
const box = (w: number, d: number, h: number, x: number, y: number, z: number) => { const g = new BoxGeometry(w, d, h); g.translate(x, y, z); return g; };
export interface Way { /** Point in metres around the view, at metres along the train's way. */ at: (s: number) => P3; /** Where the train's front is. */ s: number; /** Stop points near by, where there are platforms instead of masts. */ stops: number[]; /** Where each leg begins, so that masts stay put when the train moves on to the next. */ zeros: number[]; wired: boolean }
export class Lineside {
  private root: Object3D; private masts: InstancedMesh; private ribs: InstancedMesh; private lamps: InstancedMesh; private wire: LineSegments; private gloom: Mesh; private m = new Matrix4(); private c = new Color();
  private steel = new MeshLambertMaterial({ color: '#7f8b90' }); private line = new LineBasicMaterial({ color: '#4b575c', transparent: true, opacity: 0.85 });
  constructor(root: Object3D) {
    this.root = root;
    const mast = mergeGeometries([box(0.24, 0.24, 7.4, 0, 2.9, 3.7), box(0.1, 3.1, 0.1, 0, 1.4, 6.5), box(0.07, 2.6, 0.07, 0, 1.55, 5.45), box(0.08, 0.08, 1.15, 0, 0.1, 6)])!;
    this.masts = new InstancedMesh(mast, this.steel, 40); this.ribs = new InstancedMesh(new TorusGeometry(7.2, 0.28, 4, 18, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff' }), 80); this.lamps = new InstancedMesh(mergeGeometries([box(1.3, 0.12, 0.16, 0, 5.2, 3.6), box(1.3, 0.12, 0.16, 0, -5.2, 3.6)])!, new MeshBasicMaterial({ color: '#ffffff' }), 40);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(400 * 3), 3).setUsage(DynamicDrawUsage)); this.wire = new LineSegments(g, this.line);
    this.gloom = new Mesh(new BoxGeometry(1600, 1600, 1600), new MeshBasicMaterial({ color: '#0a0d0f', side: BackSide, opacity: 0, depthWrite: false, depthTest: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor })) /* blended by hand, so that it is still drawn before everything solid */; this.gloom.renderOrder = -50;
    for (const x of [this.masts, this.ribs, this.lamps]) { x.instanceMatrix.setUsage(DynamicDrawUsage); x.setColorAt(0, this.c.set('#fff')); } for (const x of [this.masts, this.ribs, this.lamps, this.wire, this.gloom]) { x.frustumCulled = false; x.visible = false; root.add(x); }
  }
  hide() { for (const x of [this.masts, this.ribs, this.lamps, this.wire, this.gloom]) x.visible = false; }
  /** `under` is how far the eye is inside a tunnel, 0 to 1. */
  draw(w: Way, eye: P3, under: number, night: number) {
    const put = (mesh: InstancedMesh, gap: number, reach: number, want: (p: P3) => boolean, tone?: (d: number) => string, clear = 0) => {
      let n = 0; const most = mesh.instanceMatrix.count;
      w.zeros.forEach((z, i) => { const end = w.zeros[i + 1] ?? Infinity; for (let s = z + Math.max(0, Math.ceil((w.s - 12 - z) / gap)) * gap; s < Math.min(end, w.s + reach) && n < most; s += gap) { if (w.stops.some((x) => Math.abs(x - s) < clear)) continue; const p = w.at(s), q = w.at(s + 2); if (!want(p)) continue; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, c = (q[0] - p[0]) / l, e = (q[1] - p[1]) / l; mesh.setMatrixAt(n, this.m.set(c, -e, 0, p[0], e, c, 0, p[1], 0, 0, 1, p[2], 0, 0, 0, 1)); if (tone) mesh.setColorAt(n, this.c.set(tone(s - w.s))); n++; } });
      mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; if (tone && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    const open = (p: P3) => p[2] > -0.8, shut = (p: P3) => p[2] < -2.2; this.masts.visible = this.wire.visible = false;
    if (w.wired) {
      put(this.masts, SPAN, SEEN, open, undefined, 190); this.steel.color.set('#7f8b90').multiplyScalar(1 - 0.35 * night); this.line.color.set(night > 0.5 ? '#7d8d94' : '#4b575c');
      const pos = this.wire.geometry.getAttribute('position') as BufferAttribute; let n = 0, last: P3 | null = null;
      for (let s = w.s - 4; s < w.s + SEEN && n < 396; s += 12.5) { const p = w.at(s); if (last && open(p) && open(last)) for (const h of [5.4, 6.55]) { pos.setXYZ(n++, last[0], last[1], last[2] + h); pos.setXYZ(n++, p[0], p[1], p[2] + h); } last = p; }
      pos.needsUpdate = true; this.wire.geometry.setDrawRange(0, n); this.wire.visible = n > 0;
    }
    const fade = (d: number, a: number) => { const v = Math.max(0.1, a * Math.exp(-Math.max(0, d) / 110)); return `rgb(${Math.round(255 * v)},${Math.round(250 * v)},${Math.round(236 * v)})`; };
    put(this.ribs, RIB, IN, shut, (d) => fade(d, 0.34), 200); put(this.lamps, LAMP, IN, shut, (d) => fade(d * 0.45, 1));
    this.gloom.visible = under > 0; (this.gloom.material as MeshBasicMaterial).opacity = under; this.gloom.position.set(eye[0], eye[1], eye[2]);
  }
}

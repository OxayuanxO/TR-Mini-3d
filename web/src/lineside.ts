// What passes by the cab window: overhead line masts and wires. Their places are made up, only their rhythm is real. Tunnels are built in tunnel.ts.
import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, CustomBlending, DynamicDrawUsage, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, OneMinusSrcAlphaFactor, SrcAlphaFactor, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type P3 = [number, number, number];
const SPAN = 50, SEEN = 620;
const box = (w: number, d: number, h: number, x: number, y: number, z: number) => { const g = new BoxGeometry(w, d, h); g.translate(x, y, z); return g; };
export interface Way { /** Point in metres around the view, at metres along the train's way. */ at: (s: number) => P3; /** Where the train's front is. */ s: number; /** Stop points near by, where there are platforms instead of masts. */ stops: number[]; /** Where each leg begins, so that masts stay put when the train moves on to the next. */ zeros: number[]; wired: boolean; /** What is over the track at a place, see Roof in zone.ts. */ roof: (s: number) => number }
export class Lineside {
  private root: Object3D; private masts: InstancedMesh; private wire: LineSegments; private gloom: Mesh; private m = new Matrix4(); private c = new Color();
  private steel = new MeshLambertMaterial({ color: '#7f8b90' }); private line = new LineBasicMaterial({ color: '#4b575c', transparent: true, opacity: 0.85 });
  constructor(root: Object3D) {
    this.root = root;
    const mast = mergeGeometries([box(0.24, 0.24, 7.4, 0, 2.9, 3.7), box(0.1, 3.1, 0.1, 0, 1.4, 6.5), box(0.07, 2.6, 0.07, 0, 1.55, 5.45), box(0.08, 0.08, 1.15, 0, 0.1, 6)])!;
    this.masts = new InstancedMesh(mast, this.steel, 40);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(400 * 3), 3).setUsage(DynamicDrawUsage)); this.wire = new LineSegments(g, this.line);
    this.gloom = new Mesh(new BoxGeometry(1600, 1600, 1600), new MeshBasicMaterial({ color: '#0a0d0f', side: BackSide, opacity: 0, depthWrite: false, depthTest: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor })) /* blended by hand, so that it is still drawn before everything solid */; this.gloom.renderOrder = -50;
    for (const x of [this.masts]) { x.instanceMatrix.setUsage(DynamicDrawUsage); x.setColorAt(0, this.c.set('#fff')); } for (const x of [this.masts, this.wire, this.gloom]) { x.frustumCulled = false; x.visible = false; root.add(x); }
  }
  hide() { for (const x of [this.masts, this.wire, this.gloom]) x.visible = false; }
  /** `under` is how much of the sky is shut out, 0 to 1. */
  draw(w: Way, eye: P3, under: number, night: number) {
    const put = (mesh: InstancedMesh, gap: number, reach: number, want: (s: number) => boolean, tone?: (d: number) => string, clear = 0) => {
      let n = 0; const most = mesh.instanceMatrix.count;
      w.zeros.forEach((z, i) => { const end = w.zeros[i + 1] ?? Infinity; for (let s = z + Math.max(0, Math.ceil((w.s - 12 - z) / gap)) * gap; s < Math.min(end, w.s + reach) && n < most; s += gap) { if (w.stops.some((x) => Math.abs(x - s) < clear)) continue; const p = w.at(s), q = w.at(s + 2); if (!want(s)) continue; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, c = (q[0] - p[0]) / l, e = (q[1] - p[1]) / l; mesh.setMatrixAt(n, this.m.set(c, -e, 0, p[0], e, c, 0, p[1], 0, 0, 1, p[2], 0, 0, 0, 1)); if (tone) mesh.setColorAt(n, this.c.set(tone(s - w.s))); n++; } });
      mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; if (tone && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    const open = (s: number) => w.roof(s) === 0; this.masts.visible = this.wire.visible = false;
    if (w.wired) {
      put(this.masts, SPAN, SEEN, open, undefined, 190); this.steel.color.set('#7f8b90').multiplyScalar(1 - 0.35 * night); this.line.color.set(night > 0.5 ? '#7d8d94' : '#4b575c');
      const pos = this.wire.geometry.getAttribute('position') as BufferAttribute; let n = 0, last: P3 | null = null, was = 2;
      for (let s = w.s - 4; s < w.s + SEEN && n < 396; s += 12.5) { const p = w.at(s), over = w.roof(s), high = (k: number) => (k === 1 || k === 4 ? [5.02, 5.42] : [5.4, 6.55]); if (last && over !== 2 && was !== 2) for (const i of [0, 1]) { pos.setXYZ(n++, last[0], last[1], last[2] + high(was)[i]); pos.setXYZ(n++, p[0], p[1], p[2] + high(over)[i]); } last = p; was = over; } // a box has its own
      pos.needsUpdate = true; this.wire.geometry.setDrawRange(0, n); this.wire.visible = n > 0;
    }
    this.gloom.visible = under > 0; (this.gloom.material as MeshBasicMaterial).opacity = under; this.gloom.position.set(eye[0], eye[1], eye[2]);
  }
}

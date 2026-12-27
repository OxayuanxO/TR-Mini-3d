// Draws the inside of the car around a passenger, over the picture of the map. The picture is taken with the map's own camera, only that the eye is held still in the car:
// what is near stays steady to the pixel, whatever the map's rounding does. Light comes from the lamps in the ceiling, the sky in the windows, and the sun, which throws the shape of the windows on seats and floor.
import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  CanvasTexture,
  Color,
  CustomBlending,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Matrix4,
  type WebGLRenderer,
} from 'three';
import { buildRoom, type Room } from './room.ts';

const NEAR = 0.04,
  FAR = 60;
const shared = /* glsl */ `
uniform vec3 eye; uniform vec3 tone; uniform vec4 box; uniform vec4 room; uniform float day; uniform float lampY; uniform sampler2D mask; uniform vec3 sky;
varying vec3 p; varying vec3 n; varying vec3 c; varying vec2 k;
float hole(vec2 q) { vec2 u = vec2((q.x - box.x) / (box.y - box.x), (q.y - box.z) / (box.w - box.z)); return u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0 ? 0.0 : texture2D(mask, u).r; }
vec3 lin(vec3 a) { return pow(a, vec3(2.2)); }
/** How bright the lamps are in a mirror at p that shows direction r. */
float gleam(vec3 a, vec3 r, float rough) { if (r.z < 0.04) return 0.0; vec3 q = a + r * ((box.w - a.z) / r.z); if (q.x < room.x || q.x > room.y) return 0.0; float l = (abs(q.y) - lampY) / (0.07 + rough); return exp(-l * l) * 0.09 / (0.07 + rough); }`;
const vertex = /* glsl */ `attribute vec3 color; attribute vec2 mat; uniform vec2 open; varying vec3 p; varying vec3 n; varying vec3 c; varying vec2 k;
void main() { p = position; p.x += mat.y * (p.y > 0.0 ? open.x : open.y); n = normal; c = color; k = mat; gl_Position = projectionMatrix * vec4(p, 1.0); }`;
const solid = /* glsl */ `${shared}
uniform vec3 sun; uniform vec3 sunC; uniform float rows; uniform float power; uniform float cove;
float hash(vec2 a) { return fract(sin(dot(a, vec2(127.1, 311.7))) * 43758.5453); }
float grain(vec2 a) { vec2 i = floor(a), f = fract(a); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 N = normalize(n), V = normalize(p - eye); if (dot(N, V) > 0.0) N = -N; float h = clamp((p.z - box.z) / (box.w - box.z), 0.0, 1.0), kind = floor(k.x + 0.5), far = distance(p, eye); vec3 a = lin(c), light = vec3(0.0);
  if (kind == 3.0) { gl_FragColor = vec4(mix(tone, vec3(1.0), 0.5), 1.0); return; }
  for (int i = 0; i < 2; i++) { vec2 d = vec2((i == 0 ? lampY : -lampY) - p.y, box.w + 0.1 - p.z); float r = length(d); light += lin(tone) * power * max(0.0, dot(N.yz, d / r) * 0.75 + 0.3) * 0.4 / (0.55 + r); }
  // light from the sky: the nearer window more, and only where there are windows
  float soft = textureLod(mask, vec2(clamp((p.x - box.x) / (box.y - box.x), 0.0, 1.0), 0.55), 5.0).r;
  for (int i = 0; i < 2; i++) { vec3 d = vec3(0.0, (i == 0 ? room.z : -room.z) - p.y, room.w - p.z); float r = length(d); light += sky * day * (0.35 + soft) * max(0.0, dot(N, d / r) * 0.8 + 0.25) * 0.3 / (0.4 + r * r); }
  if (cove > 0.5 && N.z < 0.0) light += lin(tone) * power * 0.55 * -N.z; // lamps hidden above the racks shine on the ceiling, which lights the room
  light += (lin(tone) * power * (0.2 + 0.12 * cove) + sky * day * 0.07) * (0.85 - 0.4 * N.z);
  float shut = mix(0.34, 1.0, smoothstep(0.0, 0.34, h + (rows > 0.5 ? 0.0 : 0.16) + 0.5 * (1.0 - smoothstep(0.1, 0.5, abs(p.y))))); if (N.z < -0.6 && h < 0.4) shut *= 0.55; light *= shut;
  if (sunC.r > 0.0 && abs(sun.y) > 0.03) { float t = (sign(sun.y) * room.z - p.y) / sun.y; vec3 q = p + sun * t; light += sunC * hole(q.xz) * max(0.0, dot(N, sun)) * (rows > 0.5 ? mix(0.25, 1.0, smoothstep(0.08, 0.36, h)) : 1.0); }
  vec3 R = reflect(V, N); float edge = pow(1.0 - max(0.0, -dot(V, N)), 4.0);
  if (kind == 1.0) { vec2 w = abs(N.y) > 0.6 ? p.xz : abs(N.x) > 0.6 ? p.yz : p.xy; float g = grain(w * 330.0) * 0.6 + grain(w * 90.0) * 0.4; a *= 1.0 + (g - 0.5) * 0.42 * exp(-far * 0.7); a += a * edge * 0.5; }
  else if (kind == 2.0) { float g = grain(p.xy * 260.0); a *= 1.0 + (g - 0.5) * 0.5 * exp(-far * 0.5); a += lin(tone) * power * gleam(p, R, 0.05 + far * 0.012) * (0.05 + 0.5 * edge) * shut; }
  else if (kind == 4.0) { float g = grain(vec2(p.x * 9.0 + p.y * 9.0, p.z * 700.0)); a = a * (0.62 + 0.45 * clamp(R.z * 0.5 + 0.5, 0.0, 1.0)) * (1.0 + (g - 0.5) * 0.12 * exp(-far * 0.6)); a += lin(tone) * power * gleam(p, R, 0.22) * 0.32; }
  else if (kind == 5.0) a += lin(tone) * power * gleam(p, R, 0.16) * (0.015 + 0.22 * edge);
  vec3 o = a * light; float hi = max(o.r, max(o.g, o.b)); if (hi > 0.6) o *= (0.6 + 0.4 * (1.0 - exp(-(hi - 0.6) / 0.4))) / hi; gl_FragColor = vec4(pow(min(o, vec3(1.0)), vec3(1.0 / 2.2)), 1.0);
}`;
const pane = /* glsl */ `${shared}
uniform vec3 wall; uniform vec3 seat; uniform float power; uniform float rows;
void main() {
  vec3 V = normalize(p - eye), N = vec3(0.0, p.y > 0.0 ? -1.0 : 1.0, 0.0), R = reflect(V, N); float s = -sign(p.y), face = abs(dot(V, N)), f = 0.085 + 0.75 * pow(1.0 - face, 5.0);
  // what the window mirrors: the other side of the car, its windows, the ceiling with its lamps, the seats
  float tw = (s * room.z - p.y) / R.y, tz = R.z > 0.0 ? (box.w - p.z) / R.z : (box.z - p.z) / R.z; vec3 o; vec3 q = p + R * min(tw, tz);
  if (tz < tw) o = R.z > 0.0 ? lin(vec3(0.93)) * 0.42 + lin(tone) * gleam(p, R, 0.03) : lin(seat) * 0.12; else { vec2 u = vec2((q.x - box.x) / (box.y - box.x), (q.z - box.z) / (box.w - box.z)); float w = u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0 ? 0.0 : textureLod(mask, u, 2.4).r; // a little out of focus, for one looks at what is outside
    o = mix(lin(wall) * (0.35 + 0.3 * (q.z - box.z) / (box.w - box.z)), sky * day * 0.8, w); if (q.z < box.z + 1.2) o = mix(o, lin(seat) * 0.3, rowsAt(q)); }
  if (q.x < room.x || q.x > room.y) o = lin(wall) * 0.25;
  vec3 r = o * f * power; gl_FragColor = vec4(pow(r, vec3(1.0 / 2.2)) * mix(0.52, 0.07, day), 0.05 + 0.2 * (1.0 - day));
}`.replace(
  'void main',
  `/** The seats on the other side as one sees them from here: backs one behind the other, or one long bench. */
float rowsAt(vec3 q) { float h = q.z - box.z, x = (fract(q.x / 0.98) - 0.5) * 0.98 + (h - 0.45) * 0.25, low = smoothstep(0.05, -0.05, h - (rows > 0.5 ? 0.62 : 0.88)); return rows > 0.5 ? max(low, smoothstep(0.03, -0.03, abs(x) - 0.09) * smoothstep(0.04, -0.04, h - 1.14)) : low; }
void main`,
);
/** What is around the car at the moment. Directions are in the car: forwards, to the left, up. */
export interface Around {
  /** Towards the sun. */ sun: [number, number, number];
  /** How much of it comes in, 0 to 1, and how low it stands. */ shine: number;
  low: number;
  /** Daylight outside, 0 to 1. */ day: number;
  /** Doors: how far open on the left and on the right. */ open: [number, number];
}

export class Inside {
  readonly room: Room;
  private scene = new Scene();
  private camera = new Camera();
  private boards: { c: HTMLCanvasElement; t: CanvasTexture; side: 1 | -1 | 0 }[] = [];
  private u;
  /** `shape` is width over height of the display; 0 when the train has none. */
  constructor(id: string, flip: boolean, shape: number) {
    const r = (this.room = buildRoom(id, flip, shape || 9)),
      { size, look } = r,
      pad = 0.4,
      x0 = size.from - pad,
      x1 = size.to + pad,
      W = 2048,
      H = 256,
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    for (const w of r.panes)
      if (w.side > 0) {
        const X = (x: number) => ((x - x0) / (x1 - x0)) * W,
          Z = (z: number) => ((z - size.floor) / (size.ceil - size.floor)) * H;
        g.beginPath();
        g.roundRect(X(w.x0), Z(w.z0), X(w.x1) - X(w.x0), Z(w.z1) - Z(w.z0), 12);
        g.fill();
      }
    const mask = new CanvasTexture(c);
    mask.flipY = false;
    mask.minFilter = LinearMipmapLinearFilter;
    mask.magFilter = LinearFilter;
    mask.generateMipmaps = true;
    const col = (h: string) => {
      const k = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
      return new Vector3(k[0], k[1], k[2]);
    };
    this.u = {
      eye: { value: new Vector3() },
      tone: { value: col(look.tone ?? '#f7faff') },
      box: { value: [x0, x1, size.floor, size.ceil] },
      room: {
        value: [
          size.from,
          size.to,
          size.wide,
          (Math.max(...r.panes.map((w) => w.z1)) + Math.min(...r.panes.map((w) => w.z0))) / 2,
        ],
      },
      day: { value: 1 },
      lampY: { value: size.lamp },
      mask: { value: mask },
      sky: { value: new Vector3(0.86, 0.94, 1) },
      sun: { value: new Vector3(0, 0, 1) },
      sunC: { value: new Vector3() },
      rows: { value: look.rows ? 1 : 0 },
      cove: { value: look.lamps === 'cove' ? 1 : 0 },
      power: { value: 1 },
      open: { value: new Vector2() },
      wall: { value: col(look.wall) },
      seat: { value: col(look.seat) },
    };
    const mesh = (s: Room['solid']) => {
      const b = new BufferGeometry();
      b.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3));
      b.setAttribute(
        'normal',
        new BufferAttribute(new Int8Array(s.nor.map((v) => Math.round(Math.max(-1, Math.min(1, v)) * 127))), 3, true),
      );
      b.setAttribute('color', new BufferAttribute(new Uint8Array(s.col.map((v) => Math.round(v * 255))), 3, true));
      b.setAttribute('mat', new BufferAttribute(new Float32Array(s.mat), 2));
      s.pos = s.nor = s.col = s.mat = [];
      return b;
    };
    const add = (b: BufferGeometry, m: ShaderMaterial | MeshBasicMaterial, order: number) => {
      const o = new Mesh(b, m);
      o.frustumCulled = false;
      o.renderOrder = order;
      this.scene.add(o);
    };
    add(
      mesh(r.solid),
      new ShaderMaterial({ uniforms: this.u, vertexShader: vertex, fragmentShader: solid, side: DoubleSide }),
      0,
    );
    add(
      mesh(r.glass),
      new ShaderMaterial({
        uniforms: this.u,
        vertexShader: vertex,
        fragmentShader: pane,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
      1,
    );
    if (shape)
      for (const s of [1, -1, 0] as const) {
        // displays over the doors on one side show the same picture; so do all others
        const list = r.screens.filter((x) => (x.face[1] ? (x.at[1] > 0 ? 1 : -1) : 0) === s);
        if (!list.length) continue;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const t = new CanvasTexture(canvas);
        t.colorSpace = SRGBColorSpace;
        t.minFilter = LinearMipmapLinearFilter;
        t.anisotropy = 8;
        const pos: number[] = [],
          uv: number[] = [];
        for (const x of list) {
          const [a, b_] = x.face,
            l = Math.hypot(a, b_),
            R = [-b_ / l, a / l, 0],
            [fx, fy, fz] = x.face,
            U = [fy * R[2] - fz * R[1], fz * R[0] - fx * R[2], fx * R[1] - fy * R[0]],
            q = (i: number, j: number) => {
              pos.push(...[0, 1, 2].map((d) => x.at[d] + R[d] * i * x.w * 0.5 + U[d] * j * x.h * 0.5));
              uv.push((i + 1) / 2, (j + 1) / 2);
            };
          q(-1, -1);
          q(1, -1);
          q(1, 1);
          q(-1, -1);
          q(1, 1);
          q(-1, 1);
        }
        const g_ = new BufferGeometry();
        g_.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
        g_.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
        add(g_, new MeshBasicMaterial({ map: t, side: DoubleSide, color: new Color(1, 1, 1) }), 0);
        this.boards.push({ c: canvas, t, side: s });
      }
  }
  /** The displays in the room, to be drawn on; call `shown` after changing one. */
  get displays() {
    return this.boards;
  }
  shown(b: { t: CanvasTexture; c: HTMLCanvasElement }) {
    const i = b.t.userData as { w?: number };
    if (i.w !== b.c.width) {
      i.w = b.c.width;
      b.t.dispose();
    }
    b.t.needsUpdate = true;
  }
  /** `m` takes metres on the ground to the picture, `turn` the car's directions to those on the ground, `eye` is where the passenger's eyes are in the car. */
  draw(renderer: WebGLRenderer, m: Matrix4, turn: Matrix4, eye: [number, number, number], a: Around) {
    const P = this.camera.projectionMatrix.multiplyMatrices(m, turn),
      e = P.elements,
      w = Math.hypot(m.elements[3], m.elements[7], m.elements[11]),
      A = (FAR + NEAR) / (FAR - NEAR),
      B = (-2 * FAR * NEAR) / (FAR - NEAR);
    for (const r of [0, 1, 3]) e[12 + r] = -(e[r] * eye[0] + e[4 + r] * eye[1] + e[8 + r] * eye[2]);
    for (let c = 0; c < 4; c++) e[c * 4 + 2] = e[c * 4 + 3] * A;
    e[14] += B * w;
    const { u } = this;
    u.eye.value.set(...eye);
    u.day.value = a.day;
    u.open.value.set(...a.open);
    u.sun.value.set(...a.sun);
    u.sunC.value.set(1, 0.95 - 0.3 * a.low, 0.86 - 0.5 * a.low).multiplyScalar(1.5 * a.shine);
    u.power.value = 1.32 - 0.32 * a.day;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as ShaderMaterial).dispose();
      }
    });
    this.u.mask.value.dispose();
    for (const b of this.boards) b.t.dispose();
  }
}

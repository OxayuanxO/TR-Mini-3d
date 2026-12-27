// Lights on platforms that come and go: the red row along the edge and the green departure light. Drawn as soft dots, all in one go.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Points,
  PointsMaterial,
  Vector2,
  type Object3D,
  type Vector3,
} from 'three';
const MOST = 2400;
const dot = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!,
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.3, 'rgba(255,255,255,0.95)');
  r.addColorStop(0.46, 'rgba(255,255,255,0.4)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
};
export class Signs {
  private dots: Points;
  private n = 0;
  private px = { value: 1 };
  private ratio = { value: 1 };
  /** Pixels per metre at which a light starts to show, and at which it is fully there: far away ones fade instead of staying on as dots. */ private far =
    { value: new Vector2(0.55, 0.95) };
  private red = new Color('#ff2416');
  private green = new Color('#12e07a');
  constructor(root: Object3D, eye: { value: Vector3 }) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(MOST * 3), 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage));
    g.setAttribute('wide', new BufferAttribute(new Float32Array(MOST), 1).setUsage(DynamicDrawUsage));
    const m = new PointsMaterial({
      map: dot(),
      size: 1,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
    });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { px: this.px, ratio: this.ratio, far: this.far, eye });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          'attribute float wide; uniform float px, ratio; uniform vec2 far; uniform vec3 eye;\n#include <common>',
        )
        // pulled towards the viewer by its own radius, so that the floor it lies in does not cut it in half
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nfloat metre = px / gl_Position.w, big = clamp(metre * wide, wide > 0.8 ? 8.0 : 4.5, 40.0) * ratio; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(transformed + normalize(eye - transformed) * min(0.9, 0.12 + 0.6 * big / ratio / metre), 1.0); float near = smoothstep(far.x, far.y, metre); vColor.a *= near; if (near < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
        )
        .replace('gl_PointSize = size;', 'gl_PointSize = big;');
    };
    m.customProgramCacheKey = () => 'sign';
    this.dots = new Points(g, m);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 4;
    root.add(this.dots);
  }
  begin() {
    this.n = 0;
  }
  add(x: number, y: number, z: number, colour: 'red' | 'green', power = 1) {
    if (this.n >= MOST) return;
    const g = this.dots.geometry,
      c = this[colour];
    (g.getAttribute('position') as BufferAttribute).setXYZ(this.n, x, y, z);
    (g.getAttribute('color') as BufferAttribute).setXYZW(this.n, c.r, c.g, c.b, power);
    (g.getAttribute('wide') as BufferAttribute).setX(this.n++, colour === 'red' ? 0.62 : 0.95);
  }
  /** Has to follow every `begin`, or the lights of the last picture stay on. `px` is pixels per metre times depth at the middle of the map. */
  end(px: number, ratio: number, cab = false) {
    this.far.value.set(cab ? 1.5 : 0.55, cab ? 3 : 0.95);
    this.px.value = px;
    this.ratio.value = ratio;
    const g = this.dots.geometry;
    g.setDrawRange(0, this.n);
    this.dots.visible = this.n > 0;
    if (this.n)
      for (const k of ['position', 'color', 'wide']) {
        const a = g.getAttribute(k) as BufferAttribute;
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.n * a.itemSize);
        a.needsUpdate = true;
      }
  }
  get count() {
    return this.n;
  }
}

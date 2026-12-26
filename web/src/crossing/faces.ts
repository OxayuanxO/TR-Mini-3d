// The boards with words: flat pictures from the sign sheet, laid just in front of the parts that carry them.
import { BufferAttribute, BufferGeometry, Vector3, type Matrix4 } from 'three';
import { BOARD, CLOTH, LIMIT, PANEL, STOP, WARN25 } from './parts.ts';
import { uvOf, type Face } from './sheet.ts';

/** A picture `w` by `h` metres around (x, y, z), facing +X, or -X when `back`. */
export interface Put {
  f: Face | [number, number, number, number];
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  back?: boolean;
}
const WHOLE: Put['f'] = [0, 0, 1, 1],
  panel = (f: Face): Put[] => [{ f, x: PANEL.x + 0.004, y: 0, z: PANEL.z, w: PANEL.w, h: PANEL.h }];
export const FACES = {
  notice: [{ f: 'notice', x: 0.03, y: 0.46, z: 1.62, w: 0.42, h: 0.84 }],
  look: [{ f: 'look', x: 0.075, y: 0, z: STOP.look.z, w: STOP.look.w, h: STOP.look.h }],
  volts: [
    { f: 'warn', x: 0.07, y: 0, z: STOP.warn.z, w: STOP.warn.w, h: STOP.warn.h },
    { f: 'bolt', x: 0.095, y: 0, z: STOP.bolt.z, w: STOP.bolt.r * 2, h: STOP.bolt.r * 2 },
  ],
  warn: [
    { f: 'tri', x: 0.06, y: 0, z: WARN25.z, w: WARN25.side, h: WARN25.side * 0.9 },
    { f: 'under', x: 0.06, y: 0, z: WARN25.plate.z, w: WARN25.plate.w, h: WARN25.plate.h },
  ],
  near: [{ f: 'near', x: 0.07, y: 0, z: 2.5, w: 0.42, h: 0.84 }],
  cloth: [
    { f: 'cloth', x: 0.205, y: 0, z: -0.05 - CLOTH.h / 2, w: CLOTH.w, h: CLOTH.h },
    { f: 'cloth', x: 0.2, y: 0, z: -0.05 - CLOTH.h / 2, w: CLOTH.w, h: CLOTH.h, back: true },
  ],
  name: [{ f: WHOLE, x: 0.06, y: 0, z: BOARD.z, w: BOARD.w, h: BOARD.h }],
  limit: [{ f: WHOLE, x: 0.24, y: 0, z: 0, w: LIMIT, h: LIMIT }],
  right: panel('right'),
  left: panel('left'),
  both: panel('both'),
} satisfies Record<string, Put[]>;
export class Boards {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  private v = new Vector3();
  add(list: readonly Put[], m?: Matrix4): this {
    for (const { f, x, y, z, w, h, back } of list) {
      const [u0, v0, u1, v1] = typeof f === 'string' ? uvOf(f) : f,
        n = this.pos.length / 3,
        s = back ? -1 : 1,
        put = (a: number[], v: Vector3) => {
          a.push(v.x, v.y, v.z);
        };
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        this.v.set(x, y + (a * s * w) / 2, z + (b * h) / 2);
        if (m) this.v.applyMatrix4(m);
        put(this.pos, this.v);
        this.v.set(s, 0, 0);
        if (m) this.v.transformDirection(m);
        put(this.nor, this.v);
      }
      this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    return this;
  }
  get empty() {
    return !this.idx.length;
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.idx);
    return g;
  }
}

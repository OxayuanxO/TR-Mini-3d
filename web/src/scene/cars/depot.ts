// Keeps finished cars. Asks the worker for what is missing and offers the best it has until then.
import {
  BufferAttribute,
  BufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Texture,
} from 'three';
import { letterSheet, version } from './glyphs.ts';
import { carMaterial, makeLook } from './material.ts';
import type { BogieKind } from './gear.ts';
import type { Raw } from './kit.ts';
import { raw, type Lod } from './stock.ts';

export function wrap(r: Raw): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(r.position, 3));
  g.setAttribute('normal', new BufferAttribute(r.normal, 4, true));
  g.setAttribute('color', new BufferAttribute(r.color, 4, true));
  g.setAttribute('fx', new BufferAttribute(r.fx, 4, true));
  g.setAttribute('uv', new BufferAttribute(r.uv, 2, true));
  g.setIndex(new BufferAttribute(r.index, 1));
  return g;
}
class Depot {
  readonly letters = new Texture();
  readonly look = makeLook();
  readonly paint = carMaterial(this.look, this.letters);
  readonly faint = carMaterial(this.look, this.letters, true);
  private got = new Map<string, BufferGeometry>();
  private asked = new Set<string>();
  private heard = new Set<() => void>();
  private worker: Worker | null = null;
  private seen = 0;
  private queue: string[] = [];
  private timer = 0;
  constructor() {
    const t = this.letters;
    t.colorSpace = SRGBColorSpace;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = 4;
    t.flipY = false;
    t.generateMipmaps = true;
    // a single white pixel until the first lettering arrives
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 1, 1);
    t.image = c;
    t.needsUpdate = true;
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<{ key: string; r: Raw; letters: ImageBitmap | null }>) => {
        if (data.letters) this.sheet(data.letters);
        this.keep(data.key, data.r);
      };
      this.worker.onerror = () => {
        this.worker = null;
        this.queue.push(...[...this.asked].filter((k) => !this.got.has(k)));
        this.soon();
      };
    } catch {
      this.worker = null;
    }
  }
  private sheet(image: ImageBitmap | HTMLCanvasElement) {
    const old = this.letters.image as unknown;
    this.letters.dispose();
    this.letters.image = image as never;
    this.letters.needsUpdate = true;
    if (typeof ImageBitmap !== 'undefined' && old instanceof ImageBitmap) old.close();
  }
  private keep(key: string, r: Raw) {
    this.got.set(key, wrap(r));
    for (const f of this.heard) f();
  }
  /** Without a worker: one car at a time, between frames. */
  private soon() {
    if (this.timer || !this.queue.length) return;
    this.timer = setTimeout(() => {
      this.timer = 0;
      const key = this.queue.shift()!;
      this.keep(key, raw(key));
      if (version !== this.seen) {
        this.seen = version;
        this.sheet(letterSheet() as HTMLCanvasElement);
      }
      this.soon();
    }, 30) as unknown as number;
  }
  private ask(key: string): BufferGeometry | null {
    const g = this.got.get(key);
    if (g) return g;
    if (!this.asked.has(key)) {
      this.asked.add(key);
      if (this.worker) this.worker.postMessage(key);
      else {
        this.queue.push(key);
        this.soon();
      }
    }
    return null;
  }
  onready(f: () => void) {
    this.heard.add(f);
    return () => {
      this.heard.delete(f);
    };
  }
  bogie(kind: BogieKind) {
    return this.ask(`bogie:${kind}`);
  }
  exact(id: string, lod: Lod) {
    return this.ask(`${id}/${lod}`);
  }
  /** The wanted level of detail, or the nearest one that is ready. The simplest level is always fetched first. */
  car(id: string, lod: Lod): { g: BufferGeometry; lod: Lod } | null {
    const far = lod === 2 ? null : this.ask(`${id}/2`),
      g = this.ask(`${id}/${lod}`);
    if (g) return { g, lod };
    for (const l of (lod === 0 ? [1, 2] : lod === 1 ? [2, 0] : [1, 0]) as Lod[]) {
      const x = l === 2 ? far : this.got.get(`${id}/${l}`);
      if (x) return { g: x, lod: l };
    }
    return null;
  }
}
let one: Depot | null = null;
export const depot = () => (one ??= new Depot());
export type { Depot };

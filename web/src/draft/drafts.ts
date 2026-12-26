// The page's side of the worker that works out the tracks. What comes back waits here until the next picture is made. Where there is no worker, or it fails, the page does the work itself.
import type { Zone } from '../zone.ts';
import type { Bench } from './bench.ts';
import { nothing, type Result, type Task } from './shape.ts';
import type { Order, Reply } from './worker.ts';

interface Open {
  t: Task;
  z: Zone;
  done: (r: Result) => void;
}
export class Drafts {
  private worker: Worker | null = null;
  private bench: Bench | null = null;
  private open = new Map<number, Open>();
  private n = 0;
  private inbox: (() => void)[] = [];
  /** Something has come in: a new picture is worth making. */ onready: () => void = () => {};
  private none = typeof Worker === 'undefined';
  private used = 0;
  private start(): Worker | null {
    if (this.none || this.worker) return this.worker;
    try {
      const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
      w.onmessage = ({ data }: MessageEvent<Reply>) => {
        const o = this.open.get(data.n);
        if (!o) return;
        if ('r' in data) this.come(data.n, data.r);
        else {
          console.warn(data.error);
          void this.here(data.n, o);
        }
      };
      w.onerror = () => {
        this.worker = null;
        this.none = true;
        for (const [n, o] of this.open) void this.here(n, o);
      };
    } catch {
      this.none = true;
    }
    return this.worker;
  }
  /** Lets the worker go when nothing has been asked of it for `ms`, with all the memory it holds: whatever is asked for says all it needs to know, so a new one can go on. */
  rest(now: number, ms: number) {
    if (this.worker && !this.open.size && now - this.used > ms) {
      this.worker.terminate();
      this.worker = null;
    }
  }
  ask(t: Task, z: Zone, done: (r: Result) => void) {
    const n = ++this.n,
      o = { t, z, done };
    this.used = performance.now();
    this.open.set(n, o);
    const w = this.start();
    if (w) w.postMessage({ n, task: t } satisfies Order);
    else void this.here(n, o);
  }
  /** A station went away: nothing more is wanted of it. */
  drop(id: number) {
    for (const [n, o] of this.open) if (o.t.id === id) this.open.delete(n);
    this.bench?.drop(id);
    this.worker?.postMessage({ drop: id } satisfies Order);
  }
  private async here(n: number, o: Open) {
    const fail = (e: unknown) => {
      console.error(e);
      this.come(n, nothing(o.t));
    };
    try {
      const { Bench } = await import('./bench.ts');
      if (!this.open.has(n)) return;
      (this.bench ??= new Bench()).add(o.t, o.z, (r) => this.come(n, r), fail);
      this.onready();
    } catch (e) {
      fail(e);
    }
  }
  private come(n: number, r: Result) {
    const o = this.open.get(n);
    if (!o) return;
    this.open.delete(n);
    this.inbox.push(() => o.done(r));
    this.onready();
  }
  /** Does the page have work of its own, or something that came in? */
  get due() {
    return !(this.bench?.idle ?? true) || this.inbox.length > 0;
  }
  /** Hands out what has come in, after working on it for so many milliseconds if that falls to the page. */
  take(ms: number) {
    if (this.bench && !this.bench.idle) this.bench.run(ms);
    for (const f of this.inbox.splice(0)) f();
  }
}

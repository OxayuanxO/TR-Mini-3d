// Works off what is asked for, the most urgent first and a few milliseconds at a time: in the worker, or on the page where there is none.
import type { Zone } from '../zone.ts';
import { Draft } from './draft.ts';
import type { Result, Task } from './shape.ts';

/** Rails under the eye come before the inside of a tunnel, and that before stations and wires further off. */
const RANK: Record<Task['do'], number> = { near: 0, inner: 1, base: 2, line: 3 };
interface Job {
  t: Task;
  go: Generator<undefined, Result>;
  done: (r: Result) => void;
  fail: (e: unknown) => void;
}

export class Bench {
  private drafts = new Map<number, Draft>();
  private jobs: Job[] = [];
  add(t: Task, z: Zone, done: Job['done'], fail: Job['fail']) {
    let d = this.drafts.get(t.id);
    if (!d) this.drafts.set(t.id, (d = new Draft(z, t.own, t.patch)));
    this.jobs.push({ t, go: d.go(t), done, fail });
  }
  drop(id: number) {
    this.drafts.delete(id);
    this.jobs = this.jobs.filter((j) => j.t.id !== id);
  }
  get idle() {
    return !this.jobs.length;
  }
  run(ms: number) {
    const end = performance.now() + ms;
    while (this.jobs.length) {
      const j = this.jobs.reduce((a, b) => (RANK[b.t.do] < RANK[a.t.do] ? b : a)),
        gone = () => {
          this.jobs.splice(this.jobs.indexOf(j), 1);
        };
      try {
        const r = j.go.next();
        if (r.done) {
          gone();
          j.done(r.value);
        }
      } catch (e) {
        gone();
        j.fail(e);
      }
      if (performance.now() > end) return;
    }
  }
}

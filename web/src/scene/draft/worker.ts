// Works out the tracks beside the page. It reads the station files itself: they are in the browser's store by the time it is asked.
import { getJson } from '../../core/http.ts';
import { Zone, type StationFile } from '../zone.ts';
import { Bench } from './bench.ts';
import type { Result, Task } from './shape.ts';

export type Order = { n: number; task: Task } | { drop: number };
export type Reply = { n: number; r: Result } | { n: number; error: string };
const page = self as unknown as {
  postMessage(m: Reply, t?: Transferable[]): void;
  onmessage: ((e: MessageEvent<Order>) => void) | null;
};
const bench = new Bench(),
  zones = new Map<string, Promise<Zone>>(),
  codes = new Map<number, string>(),
  gone = new Set<number>(),
  beat = new MessageChannel();
let awake = false;
const zone = (c: string) => {
  let z = zones.get(c);
  if (!z) {
    z = getJson<StationFile>(`stations/${c}.json`).then((f) => new Zone(f));
    zones.set(c, z);
    z.catch(() => zones.delete(c));
  }
  return z;
};
/** Large lists of numbers change hands instead of being copied. */
const lists = (x: unknown, out: Transferable[] = []): Transferable[] => {
  if (ArrayBuffer.isView(x)) out.push(x.buffer as ArrayBuffer);
  else if (Array.isArray(x)) {
    if (typeof x[0] === 'object') for (const y of x) lists(y, out);
  } else if (x && typeof x === 'object') for (const y of Object.values(x)) lists(y, out);
  return out;
};
// between two slices the page gets a word in: rails under the eye must not wait for a whole station
beat.port1.onmessage = () => {
  bench.run(15);
  if (bench.idle) awake = false;
  else beat.port2.postMessage(0);
};
page.onmessage = async ({ data }) => {
  if ('drop' in data) {
    bench.drop(data.drop);
    gone.add(data.drop);
    const c = codes.get(data.drop);
    codes.delete(data.drop);
    if (c && ![...codes.values()].includes(c)) zones.delete(c);
    return;
  }
  const { n, task } = data,
    fail = (e: unknown) => page.postMessage({ n, error: String(e) });
  codes.set(task.id, task.code);
  try {
    const z = await zone(task.code);
    if (gone.has(task.id)) return;
    bench.add(task, z, (r) => page.postMessage({ n, r }, lists(r)), fail);
    if (!awake) {
      awake = true;
      beat.port2.postMessage(0);
    }
  } catch (e) {
    fail(e);
  }
};

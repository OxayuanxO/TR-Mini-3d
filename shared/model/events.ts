// Finds every place where one train waits for another: overtakes at stations and meets on single line.
import type { Net, Train } from './engine.ts';
/** `wait` lets `go` through at station `c`. Times in seconds of the service day. */
export interface Event {
  kind: 'overtake' | 'meet';
  c: string;
  t: number;
  wait: number;
  wi: number;
  go: number;
  gi: number;
  secs: number;
  /** Official: both trains call here in the timetable. Otherwise a passing time or the stop itself is an estimate. */ sure: boolean;
  hold: boolean;
}

export function events(net: Net, trains: Train[]): Event[] {
  const at = new Map<
      string,
      { t: number; i: number; arr: number; dep: number; from: string | null; to: string | null }[]
    >(),
    out: Event[] = [];
  trains.forEach((t, ti) =>
    t.calls.forEach((c, i) => {
      const l = at.get(c.c) ?? at.set(c.c, []).get(c.c)!;
      l.push({
        t: ti,
        i,
        arr: c.arr,
        dep: c.dep,
        from: i ? t.calls[i - 1].c : null,
        to: i < t.calls.length - 1 ? t.calls[i + 1].c : null,
      });
    }),
  );
  const single = (a: string, b: string) => !!net.section.get(`${a}>${b}`)?.s.one.length;
  for (const [c, l] of at) {
    l.sort((p, q) => p.arr - q.arr);
    for (let x = 0; x < l.length; x++) {
      const p = l[x];
      if (p.dep - p.arr < 30) continue;
      for (let y = x - 1; y >= 0 && y > x - 40; y--) {
        // arrived no later than p: only matters for meets with equal arrival
        const q = l[y];
        if (q.arr === p.arr && q.dep < p.dep) consider(c, p, q);
      }
      for (let y = x + 1; y < l.length && l[y].arr <= p.dep; y++) consider(c, p, l[y]);
    }
  }
  function consider(c: string, p: NonNullable<ReturnType<typeof at.get>>[number], q: typeof p) {
    const P = trains[p.t],
      Q = trains[q.t],
      a = P.calls[p.i],
      b = Q.calls[q.i];
    if (p.t === q.t || p.to === null || q.from === null) return; // a train that ends here waits for nobody
    const sure = !a.pass && !b.pass,
      hold = !!a.hold;
    const ahead =
      q.arr > p.arr && q.dep < p.dep && q.to === p.to && q.to !== null && (p.from === null || p.from === q.from);
    if (ahead)
      out.push({
        kind: 'overtake',
        c,
        t: q.arr,
        wait: p.t,
        wi: p.i,
        go: q.t,
        gi: q.i,
        secs: p.dep - p.arr,
        sure,
        hold,
      });
    // On single line the waiting train can leave only after the other has come out of the section ahead.
    else if (p.to === q.from && q.arr >= p.arr && q.arr <= p.dep && single(c, p.to) && (q.arr > p.arr || q.dep < p.dep))
      out.push({ kind: 'meet', c, t: q.arr, wait: p.t, wi: p.i, go: q.t, gi: q.i, secs: p.dep - p.arr, sure, hold });
  }
  return out.sort((x, y) => x.t - y.t);
}

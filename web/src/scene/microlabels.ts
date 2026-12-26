// Text for the close-up view: train numbers, platform numbers and switch positions, placed with the same overlap rules as the national map.
import { scene } from '../core/theme.ts';
import type { MacroView } from '../map/macro.ts';
import { badge, GOLD, INK } from '../map/shapes.ts';
import type { Micro } from './micro.ts';
import type { App } from '../core/app.ts';
import { kindInfo } from '../core/data.ts';
import { mx, my } from './zone.ts';
import { platformOf } from '../../../shared/model/yard.ts';

const placed = new WeakMap<number[][], number[][]>();
/** Where a platform's name may go: its middle, then a third of the way out towards each end. */
function spots(ring: number[][]): number[][] {
  let r = placed.get(ring);
  if (r) return r;
  const n = ring.length,
    m = [ring.reduce((t, q) => t + q[0], 0) / n, ring.reduce((t, q) => t + q[1], 0) / n],
    c = Math.cos((m[1] * Math.PI) / 180);
  let a = ring[0],
    b = ring[0],
    far = -1;
  for (const p of ring)
    for (const q of ring) {
      const d = ((p[0] - q[0]) * c) ** 2 + (p[1] - q[1]) ** 2;
      if (d > far) {
        far = d;
        a = p;
        b = q;
      }
    }
  const out = (e: number[]) => [m[0] + (e[0] - m[0]) / 3, m[1] + (e[1] - m[1]) / 3];
  r = [m, out(a), out(b)];
  placed.set(ring, r);
  return r;
}
const CJK = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif',
  NUM = `"Barlow Semi Condensed",${CJK}`;
/** From the cab: the name of the next stop over its platform, once it comes into sight. */
function nextStop(app: App, micro: Micro, view: MacroView) {
  const a = micro.shown.find((s) => s.a.run.key === micro.cabin)?.a;
  if (!a || a.where.kind !== 'run') return;
  const { from, frac } = a.where,
    { calls } = a.run.train,
    k = calls.findIndex((c, i) => i > from && !c.pass);
  if (k < 0) return;
  const st = app.data.net.stations.get(calls[k].c)!,
    d = calls[k].m - calls[from].m - (calls[from + 1].m - calls[from].m) * frac,
    zone = micro.zones.get(calls[k].c),
    deck = zone?.f.platforms.length ? zone.f.platforms.reduce((n, p) => n + p.z, 0) / zone.f.platforms.length : 0,
    p = micro.screen([mx(st.p[0]), my(st.p[1]), deck + 7]);
  if (p && d < 1500)
    view.label(st.n, p.x, p.y, {
      font: `600 16px ${CJK}`,
      size: 16,
      color: '#fff',
      plate: '#1a4f86',
      ring: '#fff',
      force: true,
    });
}
export function microLabels(app: App, micro: Micro, view: MacroView) {
  const z = app.map.getZoom();
  if (micro.cabin && micro.seat) return; // names would lie over the inside of the car
  const special = (s: (typeof micro.shown)[number]) => {
    const k = view.mark(s.a.run)?.kind;
    return k === 'tour' || k === 'charter';
  };
  // trains first: they matter most
  const order = [...micro.shown].sort(
    (p, q) =>
      Number(q.a.run.key === app.selected) - Number(p.a.run.key === app.selected) ||
      Number(special(q)) - Number(special(p)) ||
      kindInfo.get(q.a.run.kind)!.rank - kindInfo.get(p.a.run.kind)!.rank,
  );
  for (const s of order) {
    if (s.a.run.key === micro.cabin) continue;
    const on = s.a.run.key === app.selected,
      pts = [s.mid, s.head, s.tail].map((p) => micro.screen([p[0], p[1], p[2] + 4.5]));
    for (const p of pts) if (p) view.drawn.push({ a: s.a, x: p.x, y: p.y });
    const for_ = z >= 15.7 ? ` 往${app.name(s.a.run.train.calls.at(-1)!.c)}` : '',
      m = view.mark(s.a.run),
      gold = m && m.kind !== 'extra',
      theme = gold && on,
      text = `${gold ? '★ ' : ''}${theme ? `${m.name} ` : ''}${s.a.run.train.no}${for_}${m?.kind === 'extra' && on ? '（加班）' : ''}`,
      size = z >= 16 ? 15 : 13;
    for (const [i, p] of pts.entries()) {
      if (!p) continue;
      if (
        view.label(text, p.x, p.y - 13, {
          font: `600 ${size}px ${NUM}`,
          size,
          color: theme ? INK : scene.onKind,
          plate: theme ? GOLD : scene.kinds[s.a.run.kind],
          ring: on ? scene.ink : theme ? INK : undefined,
          dash: !!theme && !m.sure && !on,
          force: on && i === 0,
          a: s.a,
          late: view.late(s.a.run),
        })
      )
        break;
    }
  }
  for (const g of micro.ghosts) {
    const p = micro.screen([g.mid[0], g.mid[1], g.mid[2] + 4.5]);
    if (p)
      view.label(`舊 ${g.a.run.train.no}`, p.x, p.y - 12, {
        font: `600 12.5px ${NUM}`,
        size: 12.5,
        color: scene.label,
        plate: scene.plateDim,
        ring: scene.edge,
        dash: true,
      });
  }
  if (z < 15.2) return;
  if (micro.cabin) return nextStop(app, micro, view);
  for (const d of micro.drawnZones()) {
    const y = app.data.yards[d.zone.code],
      done = new Set<number>();
    d.zone.f.platforms.forEach((p, i) => {
      if (p.scrap || done.has(i)) return;
      done.add(i);
      const k = d.zone.f.tracks.findIndex((t) => t.plats.some(([n]) => n === i)),
        manual = k >= 0 && y.manual?.includes(k),
        ref = manual ? platformOf(y.t[k]) : p.ref;
      const text = p.src === 'synthetic' && !manual ? '示意月台' : ref ? `${ref}月台` : '月台',
        o = {
          font: `600 12.5px ${CJK}`,
          size: 13,
          color: scene.ink,
          plate: scene.plate,
          ring: manual ? scene.man : p.src === 'synthetic' || p.est ? scene.est : scene.muted,
          dash: p.src === 'synthetic' || p.est,
        };
      for (const [lon, lat] of spots(p.p)) {
        const at = micro.screen([mx(lon), my(lat), p.z + 1.5]);
        if (at && view.label(text, at.x, at.y, o)) break;
      } // the middle, or along the platform when a train's number is in the way
    });
    if (z >= 16.6)
      d.zone.f.tracks.forEach((t) => {
        const p = y.p[t.id],
          at = p && micro.screen([mx(p[0]), my(p[1]), t.z + 0.6]),
          on = micro.highlight?.code === d.zone.code && micro.highlight.track === t.id;
        if (at)
          view.label(`${t.id + 1}`, at.x, at.y, {
            font: `600 12px ${NUM}`,
            size: 12,
            color: on ? scene.onKind : scene.label,
            plate: on ? scene.man : scene.plateTrack,
            force: on,
          });
      });
  }
}

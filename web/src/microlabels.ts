// Text for the close-up view: train numbers, platform numbers and switch positions, placed with the same overlap rules as the national map.
import type { MacroView } from './macro.ts';
import type { Micro } from './micro.ts';
import type { App } from './app.ts';
import { kindInfo } from './data.ts';
import { mx, my } from './zone.ts';
import { platformOf } from '../../shared/yard.ts';

const CJK = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif', NUM = `"Barlow Semi Condensed",${CJK}`;
export function microLabels(app: App, micro: Micro, view: MacroView) {
  const z = app.map.getZoom();
  // trains first: they matter most
  const order = [...micro.shown].sort((p, q) => Number(q.a.run.key === app.selected) - Number(p.a.run.key === app.selected) || kindInfo.get(q.a.run.kind)!.rank - kindInfo.get(p.a.run.kind)!.rank);
  for (const s of order) {
    const k = kindInfo.get(s.a.run.kind)!, on = s.a.run.key === app.selected, pts = [s.mid, s.head, s.tail].map((p) => micro.screen([p[0], p[1], p[2] + 4.5]));
    for (const p of pts) if (p) view.drawn.push({ a: s.a, x: p.x, y: p.y });
    const for_ = z >= 15.7 ? ` 往${app.name(s.a.run.train.calls.at(-1)!.c)}` : '', text = s.a.run.train.no + for_, size = z >= 16 ? 15 : 13;
    for (const [i, p] of pts.entries()) { if (!p) continue; if (view.label(text, p.x, p.y - 13, { font: `600 ${size}px ${NUM}`, size, color: '#fff', plate: k.color, ring: on ? '#14242c' : undefined, force: on && i === 0 })) break; }
  }
  for (const g of micro.ghosts) { const p = micro.screen([g.mid[0], g.mid[1], g.mid[2] + 4.5]); if (p) view.label(`舊 ${g.a.run.train.no}`, p.x, p.y - 12, { font: `600 12.5px ${NUM}`, size: 12.5, color: '#3c5059', plate: 'rgba(248,251,250,.85)', ring: '#93a6ac', dash: true }); }
  if (z < 15.2) return;
  for (const d of micro.drawnZones()) {
    const y = app.data.yards[d.zone.code], done = new Set<number>();
    d.zone.f.platforms.forEach((p, i) => {
      const lon = p.p.reduce((t, q) => t + q[0], 0) / p.p.length, lat = p.p.reduce((t, q) => t + q[1], 0) / p.p.length, at = micro.screen([mx(lon), my(lat), p.z + 1.5]);
      if (!at || p.scrap || done.has(i)) return;
      done.add(i);
      const k = d.zone.f.tracks.findIndex((t) => t.plats.some(([n]) => n === i)), manual = k >= 0 && y.manual?.includes(k), ref = manual ? platformOf(y.t[k]) : p.ref;
      view.label(p.src === 'synthetic' && !manual ? '示意月台' : ref ? `${ref}月台` : '月台', at.x, at.y, { font: `600 12.5px ${CJK}`, size: 13, color: '#14242c', plate: 'rgba(248,251,250,.95)', ring: manual ? '#0b7a55' : p.src === 'synthetic' || p.est ? '#c89b3c' : '#54666e', dash: p.src === 'synthetic' || p.est });
    });
    if (z >= 16.6) d.zone.f.tracks.forEach((t) => {
      const p = y.p[t.id], at = p && micro.screen([mx(p[0]), my(p[1]), t.z + 0.6]), on = micro.highlight?.code === d.zone.code && micro.highlight.track === t.id;
      if (at) view.label(`${t.id + 1}`, at.x, at.y, { font: `600 12px ${NUM}`, size: 12, color: on ? '#fff' : '#3c5059', plate: on ? '#0b7a55' : 'rgba(234,240,239,.9)', force: on });
    });
  }
}

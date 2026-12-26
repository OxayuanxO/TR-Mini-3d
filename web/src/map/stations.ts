// Stations on the map: their dots, the stops of the selected train that stand out from them, and the names.
import { scene } from '../core/theme.ts';
import type { Shot, Spot } from './macro.ts';

/** With a train's way on show, the stations it stops at stand out: those it only passes are specks on the line, and what is not on its way steps back. */
export function drawDots({ m, ctx, r, alpha, alone, course }: Shot) {
  ctx.fillStyle = scene.dot;
  ctx.strokeStyle = scene.dotRing;
  ctx.lineWidth = Math.min(1.8, r * 0.5);
  for (const s of m.stationsDrawn) {
    if (course?.marks.has(s.c)) continue;
    const on = course?.passes.has(s.c);
    ctx.globalAlpha = alpha * (alone && !on ? 0.3 : 1);
    ctx.beginPath();
    ctx.arc(s.x, s.y, on ? Math.max(0.9, r * 0.42) : r, 0, 7);
    ctx.fill();
    if (!on) ctx.stroke();
  }
}
/** The stops of the selected train as rings, the next one full, the last one with a dot; how large each is, goes into `rings`. */
export function drawStops({ m, ctx, z, rings }: Shot, course: NonNullable<Shot['course']>) {
  const at = new Map(m.stationsDrawn.map((s) => [s.c, s])),
    stops = [...course.marks].flatMap(([c, m]) => {
      const s = at.get(c);
      return s ? [{ m, ...s }] : [];
    }),
    full = Math.max(4.6, Math.min(8.5, 4.6 + (z - 7) * 0.75)),
    away = (i: number, j: number) =>
      stops[j] ? Math.hypot(stops[i].x - stops[j].x, stops[i].y - stops[j].y) : Infinity;
  // where stops lie close together the rings shrink before they would melt into one bar
  stops.forEach((s, i) =>
    rings.set(
      s.c,
      (s.m.end || s.m.next ? 1.15 : 1) *
        Math.max(s.m.end || s.m.next ? 4.6 : 2.5, Math.min(full, Math.min(away(i, i - 1), away(i, i + 1)) * 0.52)),
    ),
  );
  for (const s of stops.sort((a, b) => +(a.m.end || a.m.next) - +(b.m.end || b.m.next))) {
    const R = rings.get(s.c)!,
      color = s.m.off ? scene.off : course.color,
      disc = (q: number, fill: string) => {
        ctx.beginPath();
        ctx.arc(s.x, s.y, q, 0, 7);
        ctx.fillStyle = fill;
        ctx.fill();
      };
    disc(R + 1.4, scene.halo);
    disc(R, color);
    if (!s.m.next) disc(R * 0.56, scene.dot);
    if (s.m.end) disc(R * 0.3, color);
  }
}
const fontOf = (z: number) => (z < 9 ? 12 : z < 13 ? 12.5 : 14);
/** The name of a station where there is room, further off with a leader if `far`. */
export function drawName({ m, ctx, map, grid, z, r, named }: Shot, st: Spot, far: boolean) {
  const sf = fontOf(z),
    sfont = `500 ${sf}px "Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`;
  const text = st.n,
    s = map.project(st.p),
    w = m.text(text, sfont),
    steps = far ? [r + 5, r + 20, r + 36, r + 52] : [r + 4];
  for (const d of steps)
    for (const [x, y] of [
      [s.x + d + w / 2, s.y],
      [s.x - d - w / 2, s.y],
      [s.x, s.y - d - sf / 2],
      [s.x, s.y + d + sf / 2],
    ]) {
      const b = { x0: x - w / 2 - 2, y0: y - sf * 0.6, x1: x + w / 2 + 2, y1: y + sf * 0.6 };
      if (!grid.free(b)) continue;
      grid.add(b);
      named.add(st.c);
      m.names.push({ c: st.c, ...b });
      if (d > r + 12 && Math.abs(y - s.y) < 1) {
        ctx.strokeStyle = scene.off;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(s.x + Math.sign(x - s.x) * r, s.y);
        ctx.lineTo(x - Math.sign(x - s.x) * (w / 2 + 1), s.y);
        ctx.stroke();
      }
      ctx.font = sfont;
      ctx.strokeStyle = scene.halo;
      ctx.lineWidth = 3.5;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = far ? scene.ink : scene.label;
      ctx.fillText(text, x, y);
      return;
    }
}
/** A stop of the selected train: its name and time on a plate; the next one framed. */
function stopName({ m, ctx, map, grid, z, r, course, rings, named }: Shot, st: Spot) {
  const sf = fontOf(z);
  const mark = course!.marks.get(st.c)!,
    s = map.project(st.p),
    R = rings.get(st.c) ?? r,
    nf = `600 ${sf + 0.5}px "Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`,
    tf = `600 ${sf + 1}px "Barlow Semi Condensed","Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`,
    nw = m.text(st.n, nf),
    tw = mark.text ? m.text(mark.text, tf) + 5 : 0,
    w = (nw + tw) / 2 + 4,
    hh = sf * 0.74 + 0.5,
    color = mark.off ? scene.off : course!.color;
  for (const d of z < 11 ? [R + 4, R + 18, R + 34, R + 52, R + 70] : [R + 4, R + 16])
    for (const [x, y] of [
      [s.x + d + w, s.y],
      [s.x - d - w, s.y],
      ...[0, w - 7, 7 - w].flatMap((o) => [
        [s.x + o, s.y - d - hh],
        [s.x + o, s.y + d + hh],
      ]),
    ]) {
      // beside it, or above and below with the leader at the middle or an end of the plate
      const b = { x0: x - w, y0: y - hh, x1: x + w, y1: y + hh };
      if (b.x0 < 2 || b.x1 > m.w - 2 || !grid.free(b)) continue;
      const v = Math.abs(y - s.y) > 1 ? Math.sign(y - s.y) : 0,
        k = v ? 0 : Math.sign(x - s.x),
        far = d > R + 12,
        x0 = s.x + k * R,
        y0 = s.y + v * R,
        x1 = v ? s.x : x - k * w,
        y1 = v ? y - v * hh : s.y,
        lead = {
          x0: Math.min(x0, x1) - 1,
          y0: Math.min(y0, y1) - 1,
          x1: Math.max(x0, x1) + 1,
          y1: Math.max(y0, y1) + 1,
        };
      if (far) {
        if (!grid.free(lead)) continue;
        grid.add(lead);
      } // a leader across another name would point at both
      grid.add(b);
      named.add(st.c);
      m.names.push({ c: st.c, ...b });
      if (far) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.fillStyle = scene.plate;
      ctx.fillRect(b.x0, b.y0, w * 2, hh * 2);
      if (mark.next) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(b.x0, b.y0, w * 2, hh * 2);
      }
      ctx.font = nf;
      ctx.fillStyle = mark.off ? scene.off : scene.ink;
      ctx.fillText(st.n, b.x0 + 4 + nw / 2, y + 0.5);
      if (tw) {
        ctx.font = tf;
        ctx.fillStyle = color;
        ctx.fillText(mark.text, b.x1 - 4 - (tw - 5) / 2, y + 0.5);
      }
      return;
    }
}
/** The selected train's last stop first, then its other stops: while it is selected they matter more than the landmarks. */
export function drawWay(shot: Shot, course: NonNullable<Shot['course']>) {
  const { m, map, grid, z, dots, rings, named } = shot,
    sf = fontOf(z);
  const end = dots.find((st) => course.marks.get(st.c)?.end),
    next = dots.find((st) => course.marks.get(st.c)?.next);
  for (const s of m.stationsDrawn) {
    const R = rings.get(s.c);
    if (R) grid.add({ x0: s.x - R * 0.85, y0: s.y - R * 0.85, x1: s.x + R * 0.85, y1: s.y + R * 0.85 });
  }
  for (const b of m.shade) grid.add(b);
  if (end) {
    const s = map.project(end.p),
      mark = course.marks.get(end.c)!,
      text = `終點 ${end.n}${mark.text ? ` ${mark.text}` : ''}`,
      font = `600 ${sf + 1}px "Barlow Semi Condensed","Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`,
      w = m.text(text, font) / 2 + 12;
    for (const [x, y] of [
      [s.x + w, s.y],
      [s.x - w, s.y],
      [s.x, s.y + 20],
      [s.x, s.y - 20],
    ])
      if (
        x - w > 0 &&
        x + w < m.w &&
        m.label(text, x, y, { font, size: sf + 1, color: scene.onKind, plate: course.color })
      ) {
        named.add(end.c);
        break;
      }
  }
  if (next && next !== end) stopName(shot, next);
  let n = 0;
  for (const st of dots)
    if (n < 60 && !named.has(st.c) && course.marks.has(st.c)) {
      stopName(shot, st);
      n++;
    }
}

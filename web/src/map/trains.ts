// Trains on the map: where they stand, their signs, and their numbers in whatever room is left.
import { scene } from '../core/theme.ts';
import { kindInfo, type Active, type Kind } from '../core/data.ts';
import type { MacroView, Shot } from './macro.ts';
import { place } from './place.ts';
import { badge, GOLD, INK } from './shapes.ts';

/** Minutes from which a train counts as very late. */
export const VERY = 30;
export interface Item {
  late: number;
  a: Active;
  x: number;
  y: number;
  ang: number;
  rank: number;
}
type Far = (p: [number, number]) => boolean;
/** The trains in view, the ones that matter most first. The chosen one has rank 99. */
export function gather(
  m: MacroView,
  trains: Active[],
  selected: string | null,
  hidden: Set<Kind>,
  far: Far,
  gap: number,
  solid?: Set<string>,
): Item[] {
  const { map } = m,
    turn = (map.getBearing() * Math.PI) / 180,
    pitch = Math.cos((map.getPitch() * Math.PI) / 180);
  const items: Item[] = [];
  for (const a of trains) {
    if ((hidden.has(a.run.kind) && a.run.key !== selected) || solid?.has(a.run.key)) continue;
    const g = place(m.net, a.run.train, a.where);
    if (far(g.p)) continue;
    const s = map.project(g.p);
    if (s.x < -40 || s.y < -40 || s.x > m.w + 40 || s.y > m.h + 40) continue;
    const east = g.q[0] * 0.916,
      north = g.q[1],
      dx = east * Math.cos(turn) - north * Math.sin(turn),
      dy = -(east * Math.sin(turn) + north * Math.cos(turn)) * pitch,
      l = Math.hypot(dx, dy) || 1;
    // Trains keep to the left, so opposite directions sit on either side of the line.
    items.push({
      late: m.late(a.run),
      a,
      x: s.x + (dy / l) * gap,
      y: s.y - (dx / l) * gap,
      ang: Math.atan2(dx, -dy),
      rank:
        a.run.key === selected
          ? 99
          : kindInfo.get(a.run.kind)!.rank +
            ({ tour: 60, charter: 50, extra: 0.5 }[m.mark(a.run)?.kind as 'tour'] ?? 0),
    });
  }
  items.sort((p, q) => q.rank - p.rank || (p.a.run.key < q.a.run.key ? -1 : 1));
  return items;
}
/** The old timetable runs along as pale, unlabelled shapes. */
export function drawGhosts({ m, ctx, map, z, size }: Shot, ghosts: Active[], hidden: Set<Kind>) {
  ctx.globalAlpha = 0.38;
  for (const a of ghosts) {
    if (hidden.has(a.run.kind)) continue;
    const s = map.project(place(m.net, a.run.train, a.where).p),
      c = m.sprite(a.run.kind, size, false),
      n = c.width / m.dpr;
    if (s.x < -20 || s.y < -20 || s.x > m.w + 20 || s.y > m.h + 20) continue;
    ctx.drawImage(c, s.x - n / 2, s.y - n / 2, n, n);
    if (z >= 8.5) {
      ctx.font = '500 11px "Barlow Semi Condensed", "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = scene.ink;
      ctx.fillText(`舊 ${a.run.train.no}`, s.x, s.y - size * 0.9);
    }
  }
}
export function drawIcon({ m, ctx, size, alpha, alone, selected }: Shot, it: Item) {
  const c = m.sprite(it.a.run.kind, size, it.a.run.key === selected),
    n = c.width / m.dpr;
  ctx.globalAlpha =
    (it.a.solid ?? 1) *
    alpha *
    (it.rank === 99 ? 1 : (it.a.dim ? 0.45 : 1) * (m.focus && !it.late ? 0.3 : 1) * (alone ? 0.3 : 1)); // with a route on show the other trains step back; held back from a closed line: where it is, nobody has said
  const mark = m.mark(it.a.run),
    theme = mark && mark.kind !== 'extra';
  if (theme) {
    ctx.beginPath();
    ctx.arc(it.x, it.y, size * 0.72, 0, 7);
    ctx.fillStyle = 'rgba(242,189,59,.30)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = GOLD;
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(it.x, it.y);
  ctx.rotate(it.ang);
  ctx.drawImage(c, -n / 2, -n / 2, n, n);
  ctx.restore();
  if (mark)
    badge(ctx, it.x + size * 0.5, it.y - size * 0.5, Math.max(theme ? 13 : 10, size * (theme ? 0.66 : 0.5)), mark);
}
/** The gold mark alone tells a special train apart; which one it is, is said once it is picked. A dashed frame means the set is an estimate. */
export function specialNames({ m, z, size, items, selected }: Shot) {
  const told = new Set<string>(),
    tf = z < 9 ? 12 : 13.5,
    tfont = `600 ${tf}px "Barlow Semi Condensed","Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`;
  for (const it of items) {
    if (it.a.run.key !== selected) continue;
    const mark = m.mark(it.a.run);
    if (!mark || mark.kind === 'extra') continue;
    const text = `${it.a.run.train.no} ${mark.name}`,
      w = m.text(text, tfont) / 2 + 5,
      o = size * 0.8 + tf * 0.75;
    for (const [x, y] of [
      [it.x, it.y + o],
      [it.x + size * 0.85 + w, it.y],
      [it.x - size * 0.85 - w, it.y],
      [it.x, it.y - o - 3],
      [it.x + size + w, it.y + o],
      [it.x - size - w, it.y + o],
    ])
      if (
        m.label(text, x, y, { font: tfont, size: tf, color: INK, plate: GOLD, ring: INK, dash: !mark.sure, a: it.a })
      ) {
        told.add(it.a.run.key);
        break;
      }
  }
  return told;
}
/** "+minutes", outlined, or filled for a train that is very late. */
export function tag(
  m: MacroView,
  text: string,
  x0: number,
  y: number,
  w: number,
  hh: number,
  font: string,
  min: number,
) {
  const { ctx } = m,
    very = min >= VERY;
  ctx.fillStyle = very ? scene.now : scene.plate;
  ctx.fillRect(x0, y - hh / 2, w, hh);
  if (!very) {
    ctx.strokeStyle = scene.now;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y - hh / 2 + 0.5, w - 1, hh - 1);
  }
  ctx.font = font;
  ctx.fillStyle = very ? scene.onKind : scene.now;
  ctx.fillText(text, x0 + w / 2, y + 0.5);
}
/** A late train whose number and minutes find no room. */
function pip(m: MacroView, x: number, y: number, alpha: number) {
  const { ctx } = m;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, 2.6, 0, 7);
  ctx.fillStyle = scene.now;
  ctx.strokeStyle = scene.numHalo;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fill();
}
/** The numbers, below the sign if free, otherwise beside or above it; unreadable overlaps are left out until you zoom in. */
export function drawNumbers({ m, ctx, grid, z, size, alpha, alone, items }: Shot, told: Set<string>) {
  const fs = z < 9 ? 11 : z < 12 ? 12 : 14,
    font = `600 ${fs}px "Barlow Semi Condensed", sans-serif`,
    hh = fs * 0.86;
  const seen = new Set<string>(),
    urgent = (it: Item) => (it.rank === 99 ? 2 : it.late >= VERY ? 1 : 0);
  for (const it of [...items].sort((p, q) => urgent(q) - urgent(p))) {
    const min = it.late;
    if (told.has(it.a.run.key) || ((alone || (m.focus && !min)) && it.rank !== 99)) continue;
    const no = it.a.run.train.no,
      key = it.a.run.key,
      plus = min ? `+${min}` : '',
      tw = plus ? m.text(plus, font) + 6 : 0,
      nw = m.text(no, font),
      vh = plus ? hh + 5 : hh,
      prev = m.slot.get(key) ?? 0;
    for (const full of plus && it.rank !== 99 ? [true, false] : [true]) {
      // no room for both: the minutes alone, or else a dot
      const w = ((full ? nw + (tw && 3) : 0) + tw) / 2 + 1.5,
        o = size * 0.5 + hh * 0.5 + 1,
        sx = size * 0.5 + w + 1;
      const spots: [number, number][] = [
        [0, o],
        [sx, o * 0.6],
        [-sx, o * 0.6],
        [sx, 0],
        [-sx, 0],
        [0, -o],
        [sx, -o * 0.6],
        [-sx, -o * 0.6],
      ];
      let best = -1;
      for (let i = 0; i < spots.length && best < 0; i++) {
        const k = i === 0 ? prev : i <= prev ? i - 1 : i,
          [dx, dy] = spots[k];
        if (grid.free({ x0: it.x + dx - w, y0: it.y + dy - vh / 2, x1: it.x + dx + w, y1: it.y + dy + vh / 2 }))
          best = k;
      }
      if (best < 0) {
        if (it.rank !== 99) {
          if (plus && !full) pip(m, it.x - size * 0.4, it.y - size * 0.4, alpha);
          continue;
        }
        best = 0;
      }
      seen.add(key);
      m.slot.set(key, best);
      const x = it.x + spots[best][0],
        y = it.y + spots[best][1],
        nx = x - w + 1.5 + nw / 2,
        plate = { x0: x - w, y0: y - vh / 2, x1: x + w, y1: y + vh / 2 };
      grid.add(plate);
      m.plates.push({ ...plate, a: it.a });
      ctx.globalAlpha = (it.a.solid ?? 1) * alpha * (it.rank === 99 ? 1 : (it.a.dim ? 0.55 : 1) * 1);
      ctx.font = font;
      if (full) {
        ctx.strokeStyle = scene.numHalo;
        ctx.lineWidth = 3;
        ctx.strokeText(no, nx, y);
        ctx.fillStyle = scene.kinds[it.a.run.kind];
        ctx.fillText(no, nx, y);
      }
      if (plus) tag(m, plus, x + w - 1.5 - tw, y, tw, hh + 3, font, min);
      break;
    }
  }
  for (const k of m.slot.keys()) if (!seen.has(k)) m.slot.delete(k);
}

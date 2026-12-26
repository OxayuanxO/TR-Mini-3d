// The passenger display of the train one sits in: works out what the train is doing from the calls, times and delays this site knows, and draws it the way the real display would.
import type { App } from '../../core/app.ts';
import type { Active } from '../../core/data.ts';
import type { Inside } from '../ride/inside.ts';
import { FACES, type Ctx, type Face, type Page } from './faces.ts';
import { decode, Matrix, Painter, type Font, type FontFile } from './led.ts';
import { faceOf, noteOf, type FaceId } from './which.ts';
import { phaseOf, tripOf } from './trip.ts';
import { hhmm, type Trip } from './words.ts';

const files = import.meta.glob<{ default: FontFile }>('./fonts/*.json'),
  loaded = new Map<string, Promise<Font>>();
const font = (name: string) => {
  let f = loaded.get(name);
  if (!f) {
    f = files[`./fonts/${name}.json`]().then((m) => decode(m.default));
    f.catch(() => loaded.delete(name));
    loaded.set(name, f);
  }
  return f;
};

/** One display running its pages on a canvas. */
class Show {
  private m: Matrix[];
  private p: Painter[];
  private key = '';
  private start = 0;
  private pages: Page<never>[] = [];
  private total = 1;
  private box = document.createElement('canvas');
  private s = 0;
  private face: Face;
  constructor(face: Face) {
    this.face = face;
    this.m = face.panels?.map((p) => new Matrix(p.w, p.h)) ?? [];
    this.p = face.panels?.map((p, i) => new Painter(this.m[i], p.look)) ?? [];
  }
  /** `s` is how many pixels a dot takes. */
  draw(canvas: HTMLCanvasElement, c: Ctx, s: number, now: number) {
    const { face } = this,
      key =
        face.panels && face.free
          ? c.trip.no
          : `${c.trip.no}${c.trip.stops.length}${c.phase.kind}${c.phase.i}${c.delay}${c.side}${c.trip.stops[c.phase.i].door}`,
      g = canvas.getContext('2d')!;
    let t = now - this.start;
    if (key !== this.key || t >= this.total) {
      this.key = key;
      this.pages = face.plan(c) as Page<never>[];
      this.total = this.pages.reduce((n, p) => n + p.ms, 0);
      this.start = now;
      t = 0;
    }
    let i = 0;
    while (i < this.pages.length - 1 && t >= this.pages[i].ms) t -= this.pages[i++].ms;
    const W = Math.round(face.w * s),
      H = Math.round(face.h * s);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    if (!face.panels) {
      g.setTransform(s, 0, 0, s, 0, 0);
      this.pages[i].draw(g as never, c, t, now);
      return;
    }
    if (s !== this.s) {
      this.s = s;
      face.panels.forEach((p, k) => this.p[k].resize(Math.max(1, Math.round(p.pitch * s))));
      this.box.width = W;
      this.box.height = H;
      const b = this.box.getContext('2d')!;
      b.scale(s, s);
      face.case?.(b);
    }
    for (const m of this.m) m.clear();
    this.pages[i].draw(this.m[0] as never, c, t, now);
    this.m[0].noClip();
    face.frame?.(c, now, ...this.m);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (face.case) g.drawImage(this.box, 0, 0);
    face.panels.forEach((p, k) => {
      g.save();
      if (p.window) {
        g.scale(s, s);
        g.beginPath();
        p.window(g);
        g.clip();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = p.look.panel;
        g.fillRect(0, 0, W, H);
      }
      g.drawImage(
        this.p[k].paint(),
        Math.round(p.x * s),
        Math.round(p.y * s),
        Math.round(p.w * p.pitch * s),
        Math.round(p.h * p.pitch * s),
      );
      g.restore();
    });
    if (face.over) {
      g.save();
      g.scale(s, s);
      face.over(g, c, now);
      g.restore();
    }
  }
}
export class Pids {
  /** The display large enough to read, for the panel at the bottom. */
  readonly canvas = document.createElement('canvas');
  /** What to say beneath it, if anything. */ note = '';
  private app: App;
  private id: FaceId | null = null;
  private fonts: Record<string, Font> | null = null;
  private shows = new Map<string, Show>();
  private made = { key: '', trip: null as Trip | null, at: [] as number[] };
  private last = [0, 0];
  private wide = 0;
  private turn = 0;
  private again = 0;
  constructor(app: App) {
    this.app = app;
    this.canvas.setAttribute('role', 'img');
  }
  private show(name: string) {
    let s = this.shows.get(name);
    if (!s) this.shows.set(name, (s = new Show(FACES[this.id!])));
    return s;
  }
  private async load(id: FaceId) {
    this.id = id;
    this.fonts = null;
    this.shows.clear();
    const names = FACES[id].fonts,
      got = await Promise.all(names.map(font));
    if (this.id === id) this.fonts = Object.fromEntries(names.map((n, i) => [n, got[i]]));
  }
  /** Width the panel on the screen has for the display, in pixels of the page. */
  fit(width: number) {
    this.wide = width;
  }
  /** Called for every picture. `side` is the side the passenger looks out of. */
  update(a: Active, car: { id: string; no: string }, side: 1 | -1, inside: Inside | null, now: number) {
    const { app } = this,
      { run } = a,
      { face, own } = faceOf(car.id);
    if (this.id !== face && now > this.again)
      void this.load(face).catch(() => {
        this.id = null;
        this.again = performance.now() + 5000;
      });
    this.note = noteOf(car.id);
    if (!this.fonts || this.id !== face) return;
    const cut = app.control.cutAt(run),
      key = `${run.key}|${cut}`;
    if (this.made.key !== key) {
      const st = app.data.net.stations,
        { trip, at } = tripOf(run, cut, (c) => ({ zh: st.get(c)?.n ?? c, en: st.get(c)?.en ?? '' }));
      this.made = { key, trip, at };
    }
    const { trip, at } = this.made;
    if (!trip || !trip.stops.length) return;
    const phase = phaseOf(a, at),
      stop = trip.stops[phase.i],
      still = app.control.held(run) || app.control.unsure(run) > 0 || app.control.stuckNow(run);
    if (!stop.door) {
      const s = app.micro?.doorSide(a, at[phase.i], app.data.tracks(run).k) ?? 0;
      stop.door = s > 0 ? 'L' : s < 0 ? 'R' : null;
    }
    const c: Ctx = {
        trip,
        phase,
        delay: app.control.lateMinutes(run),
        car: car.no || '1',
        side: side > 0 ? 'L' : 'R',
        clock: hhmm(app.clock.sec),
        kmh: a.where.kind === 'run' && !still ? a.where.speed * 3.6 : 0,
        fonts: this.fonts,
      },
      F = FACES[face];
    if (this.wide && now - this.last[0] > 30) {
      this.last[0] = now;
      const room = (this.wide * Math.min(devicePixelRatio || 1, 3)) / F.w;
      this.show('screen').draw(this.canvas, c, F.panels ? Math.max(1, Math.round(room * 2) / 2) : room, now);
    }
    const boards = own ? (inside?.displays ?? []) : [];
    if (boards.length && now - this.last[1] > 70 / boards.length) {
      this.last[1] = now;
      const b = boards[this.turn++ % boards.length];
      this.show(`${b.side}`).draw(
        b.c,
        { ...c, side: b.side ? (b.side > 0 ? 'L' : 'R') : c.side },
        F.panels ? Math.max(2, Math.round(1100 / F.w)) : 0.5,
        now,
      );
      inside!.shown(b);
    }
  }
}

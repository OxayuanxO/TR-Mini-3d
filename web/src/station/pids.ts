// The train displays over the platforms, both kinds: the white one with lamps in three colours that most stations have, and the liquid crystal one that
// replaces it from 2026 on. Sizes, colours and wording follow TR-PIDS-Simulator by the same author (github.com/OxayuanxO/TR-PIDS-Simulator), which
// measured them on photographs. The lamps are drawn by the graphics card from a picture with one point for each lamp: sharp from close by, calm from
// far away, and next to nothing to send when they change. The text that runs along the bottom is a picture of its own that only slides.
import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  type Material,
} from 'three';
import file from '../pids/fonts/platform.json' with { type: 'json' };
import { once } from '../builder.ts';
import { decode, Matrix, measure, mix, type FontFile, type Pen, type RGB } from '../pids/led.ts';
import { running, SAY, SORTS, type Board, type Row } from './words.ts';

type G = CanvasRenderingContext2D;
/** What a display is told each time a picture is made: its trains, the time in ms, and whether things may move. */
export interface Now {
  board: Board;
  ms: number;
  still: boolean;
}
/** A display: its parts as places on its face (0 to 1 from the left and from the bottom) with the paint for each. */
export interface Screen {
  parts: {
    at: [number, number, number, number];
    m: Material;
    /** Which half of its picture: 0 the upper one, 1 the lower one. */ half?: 0 | 1;
  }[];
  /** Slides the running text; cheap enough for every picture. */ roll?(ms: number): void;
  tick(now: Now): void;
  dispose(): void;
}
const HAN = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif',
  LATIN = 'Arimo,Arial,"Helvetica Neue",Helvetica,"Liberation Sans",sans-serif',
  canvas = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { c, g: c.getContext('2d')! };
  };
const SMALL = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const picture = (c: HTMLCanvasElement) => {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

// ---------- lamps ----------
const GREEN: RGB = [39, 232, 152],
  YELLOW: RGB = [255, 235, 120],
  RED: RGB = [255, 51, 46],
  ACROSS = 224,
  HIGH = 16,
  PACE = 23; // lamps a second
let pen: Pen | null = null;
const lamps = () => (pen ??= mix(null, decode(file as FontFile)));
/** Lamps from a picture with one point for each: `n` how many show and how many the picture has, `at` how far it has run. */
const lampPaint = (map: DataTexture, high: number, wide: number) =>
  new ShaderMaterial({
    uniforms: { map: { value: map }, n: { value: [ACROSS, wide] }, at: { value: 0 }, high: { value: high } },
    vertexShader:
      'varying vec2 t; void main() { t = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec2 n; uniform float at, high; varying vec2 t;
void main() {
  vec2 d = vec2(t.x * n.x, (1.0 - t.y) * high), c = floor(d) + 0.5, whole = vec2(n.y, high); float w = max(fwidth(d.x), fwidth(d.y)), e = clamp(w, 0.05, 0.5);
  vec3 on = textureLod(map, (c + vec2(at, 0.0)) / whole, 0.0).rgb, soft = texture2D(map, (d + vec2(at, 0.0)) / whole).rgb;
  float disc = 1.0 - smoothstep(0.43 - e * 0.5, 0.43 + e * 0.5, length(fract(d) - 0.5)), lit = step(0.05, max(on.r, max(on.g, on.b)));
  vec3 near = mix(vec3(0.17, 0.16, 0.165), mix(vec3(0.235, 0.218, 0.227), on, lit), disc) + soft * 0.16, far = vec3(0.19, 0.18, 0.185) + soft * 0.86;
  gl_FragColor = vec4(mix(near, far, smoothstep(0.35, 0.85, w)), 1.0);
}`,
  });
const dots = (m: Matrix) => {
  const t = new DataTexture(m.data, m.w, m.h, RGBAFormat);
  t.wrapS = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
};
/** Cuts a text that is too wide into pages that take turns, as even as they come. */
export function pages(t: string, room: number): string[] {
  const f = lamps(),
    cut = (most: number) => {
      const out: string[] = [];
      let w = Infinity;
      for (const c of t) {
        const n = measure(f, c);
        if (w + n > most) {
          out.push('');
          w = 0;
        }
        out[out.length - 1] += c;
        w += n;
      }
      return out;
    },
    n = cut(room).length;
  if (n < 2) return [t];
  for (let most = 16; most < room; most += 8) {
    const p = cut(most);
    if (p.length === n) return p;
  }
  return cut(room);
}
type Note = [text: string, color: RGB, right?: true];
/** The last column of the older display. */
export function notes(r: Row): Note[] {
  const line: Note[] = r.via ? [[r.via, GREEN]] : [];
  if (r.state === 'cancel') return [[SAY.cancel, YELLOW]];
  if (r.state === 'unsure') return [[SAY.unsure, YELLOW]];
  if (r.state === 'late') return [[SAY.late(r.late), YELLOW, true], ...line];
  return r.state === 'ok' ? [[SAY.ok, YELLOW], ...line] : line;
}
const DOT = [28, 62, 127, 127, 127, 62, 28],
  SEG: Record<string, string> = {
    '0': 'abcdef',
    '1': 'bc',
    '2': 'abdeg',
    '3': 'abcdg',
    '4': 'bcfg',
    '5': 'acdfg',
    '6': 'acdefg',
    '7': 'abc',
    '8': 'abcdefg',
    '9': 'abcdfg',
  };
/** Slanting digits of seven bars, `h` high; the first is left dark instead of a zero. */
function digits(
  g: G,
  text: string,
  x: number,
  y: number,
  { w, h, t, pitch, mid, skew }: { w: number; h: number; t: number; pitch: number; mid: number; skew: number },
  color: string,
  colon: boolean,
) {
  const k = (t * 1.1) / 11.5,
    m = h / 2,
    e = t / 2,
    H = (v: number): V[] => [
      [e + k, v],
      [t + k, v - e],
      [w - t - k, v - e],
      [w - e - k, v],
      [w - t - k, v + e],
      [t + k, v + e],
    ],
    S = (u: number, a: number, b: number): V[] => [
      [u, a + k],
      [u + e, a + e + k],
      [u + e, b - e - k],
      [u, b - k],
      [u - e, b - e - k],
      [u - e, a + e + k],
    ];
  const bars: Record<string, V[]> = {
      a: H(e),
      d: H(h - e),
      g: H(m),
      f: S(e, e, m),
      b: S(w - e, e, m),
      e: S(e, m, h - e),
      c: S(w - e, m, h - e),
    },
    [hh, mm] = text.split(':');
  g.save();
  g.translate(x, y);
  g.transform(1, 0, -Math.tan((skew * Math.PI) / 180), 1, 0, 0);
  g.fillStyle = color;
  [...String(+hh).padStart(2, ' '), ...mm].forEach((d, i) => {
    if (d === ' ') return;
    for (const s of SEG[d]) {
      g.beginPath();
      bars[s].forEach(([u, v], j) => g[j ? 'lineTo' : 'moveTo'](u + i * pitch + (i > 1 ? mid : 0), v));
      g.closePath();
      g.fill();
    }
  });
  if (colon)
    for (const v of [0.32, 0.72]) {
      g.beginPath();
      g.arc((pitch * 3 + w + mid) / 2, h * v, t * 0.5, 0, 7);
      g.fill();
    }
  g.restore();
}
type V = [number, number];
/** Printed letters whose ink fills the height and place measured on the photographs, whatever font there is. */
function print(
  g: G,
  t: string,
  x: number,
  top: number,
  high: number,
  weight: number,
  o: { ref?: string; w?: number; max?: number; fill?: string } = {},
) {
  const font = (s: string) => `${weight} ${s} ${/[^\x00-\x7f]/.test(t) ? HAN : LATIN}`,
    ink = (s: string) => {
      g.font = font('200px');
      const m = g.measureText(s);
      return {
        a: m.actualBoundingBoxAscent / 200,
        d: m.actualBoundingBoxDescent / 200,
        l: -m.actualBoundingBoxLeft / 200,
        r: m.actualBoundingBoxRight / 200,
      };
    },
    v = ink(o.ref ?? t),
    i = ink(t),
    size = high / (v.a + v.d),
    w = (i.r - i.l) * size,
    k = o.w ? o.w / w : Math.min(1, (o.max ?? w) / w);
  g.save();
  g.font = font(`${size}px`);
  g.fillStyle = o.fill ?? '#1a1a1c';
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.translate(x - (w * k) / 2, top + v.a * size);
  g.scale(k, 1);
  g.fillText(t, -i.l * size, 0);
  g.restore();
}
const LED = { W: 1920, H: 645, x: 386, w: 1467, h: 105, y: [157, 312, 468], time: [71, 472, 282, 87] };
/** The time on the older displays: one picture for all of them, or every minute each would have to be painted and sent again. */
let watch: { g: G; t: CanvasTexture; m: MeshBasicMaterial; shown: string } | null = null;
function time(clock: string) {
  if (!watch) {
    const { c, g } = canvas(155, 48),
      t = picture(c);
    watch = { g, t, m: new MeshBasicMaterial({ map: t }), shown: '' };
  }
  if (!clock || watch.shown === clock) return watch.m;
  watch.shown = clock;
  const { g } = watch,
    k = 155 / LED.time[2];
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#1c0a16';
  g.fillRect(0, 0, 282, 88);
  digits(g, clock, 44.5, 8.5, { w: 43, h: 70, t: 11.5, pitch: 61, mid: 8, skew: 6 }, '#ff1f4b', false);
  watch.t.needsUpdate = true;
  return watch.m;
}
export function led(right: boolean, /** How finely the printed part is drawn. */ scale = SMALL ? 0.4 : 0.55): Screen {
  const { c, g } = canvas(LED.W * scale, LED.H * scale),
    face = once(picture(c)),
    panel = new MeshBasicMaterial({ map: face }),
    rows = new Matrix(ACROSS, HIGH * 2),
    grid = dots(rows),
    two = lampPaint(grid, HIGH * 2, ACROSS),
    dp = right ? 1496 : 0,
    ds = right ? -319 : 0;
  let shown = '',
    lit = '',
    text = '',
    strip = new Matrix(ACROSS, HIGH),
    tape = dots(strip),
    run = lampPaint(tape, HIGH, ACROSS),
    from = -1,
    turn = 0,
    stay = false;
  const f = lamps();
  const print_ = (b: Board) => {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.fillStyle = '#e8e1d3';
    g.fillRect(0, 0, LED.W, LED.H);
    g.fillStyle = '#2b282a';
    for (const y of LED.y) g.fillRect(LED.x + ds - 8, y - 8, LED.w + 16, LED.h + 16);
    print(g, b.ref, 191 + dp, 13, 157, 700, { ref: '2A', max: 318, fill: '#141e2c' });
    for (const [t, x, ...o] of [
      [SAY.plat[0], 187, 196, 80, 500],
      [SAY.plat[1], 187, 291, 66, 700],
      [SAY.now[0], 188, 374, 47, 500],
      [SAY.now[1], 185, 431, 24, 700],
    ] as [string, number, number, number, number][])
      print(g, t, x + dp, ...o);
    for (const [i, x, e, w] of [
      [0, 516, 522, 240],
      [1, 909, 908, 305],
      [2, 1303, 1304, 269],
      [3, 1677, 1678, 242],
    ]) {
      print(g, SAY.heads[i][0], x + ds, 14, 82, 500, { ref: '車次開往時間備註' });
      print(g, SAY.heads[i][1], e + ds, 103, 37, 700, { ref: 'T', w });
    }
    face.needsUpdate = true;
  };
  const light = (b: Board, beat: number, page: number) => {
    rows.clear();
    b.rows.slice(0, 2).forEach((r, i) => {
      const y = i * HIGH,
        put = (all: string[], x: number, color: RGB) => rows.text(f, all[page % all.length], x, y, color);
      if (r.near)
        DOT.forEach((bits, x) => {
          for (let j = 0; j < 7; j++) if ((bits >> j) & 1) rows.set(x, y + j + (beat ? 9 : 0), YELLOW);
        });
      put(pages(r.no, 56), 8, GREEN);
      put(pages(r.to.replaceAll('臺', '台'), 56), 64, YELLOW);
      put([r.time], 120, GREEN);
      const all = notes(r);
      if (all.length) {
        const [t, color, end] = all[page % all.length],
          p = pages(t, 48)[0];
        rows.text(f, p, end ? ACROSS - measure(f, p) : 176, y, color);
      }
    });
    grid.needsUpdate = true;
  };
  const load = (b: Board) => {
    // as much of the text as a picture can hold, then empty lamps until it starts again
    const GAP = 64,
      all: { t: string; alert: boolean; w: number }[] = [];
    let w = 0;
    for (const x of running(b, true, turn)) {
      const n = measure(f, x.t);
      if (w + n + GAP > 4000) break;
      all.push({ ...x, w: n });
      w += n + GAP;
    }
    strip = new Matrix(Math.max(ACROSS, w) + 32, HIGH);
    let x = 0;
    for (const q of all) {
      strip.text(f, q.t, x, 0, q.alert ? YELLOW : RED);
      x += q.w + GAP;
    }
    tape.dispose();
    tape = dots(strip);
    run.uniforms.map.value = tape;
    run.uniforms.n.value = [ACROSS, strip.w];
  };
  return {
    parts: [
      { at: [0, 0, 1, 1], m: panel },
      ...LED.y
        .slice(0, 2)
        .map((y, i) => ({
          at: [(LED.x + ds) / LED.W, 1 - (y + LED.h) / LED.H, (LED.x + ds + LED.w) / LED.W, 1 - y / LED.H] as [
            number,
            number,
            number,
            number,
          ],
          m: two as Material,
          half: i as 0 | 1,
        })),
      {
        at: [(LED.x + ds) / LED.W, 1 - (LED.y[2] + LED.h) / LED.H, (LED.x + ds + LED.w) / LED.W, 1 - LED.y[2] / LED.H],
        m: run,
      },
      {
        at: [
          (LED.time[0] + dp) / LED.W,
          1 - (LED.time[1] + LED.time[3]) / LED.H,
          (LED.time[0] + dp + LED.time[2]) / LED.W,
          1 - LED.time[1] / LED.H,
        ],
        m: time(''),
      },
    ],
    tick({ board: b, ms, still }) {
      time(b.clock);
      if (b.ref !== shown) {
        c.width = LED.W * scale;
        c.height = LED.H * scale;
        shown = b.ref;
        print_(b);
      }
      const beat = still ? 0 : Math.floor(ms / 500) & 1,
        page = still ? 0 : Math.floor(ms / 4000),
        key = JSON.stringify(b.rows) + (b.rows.some((r) => r.near) ? beat : '') + (page % 12);
      if (key !== lit) {
        lit = key;
        light(b, beat, page);
      }
      const say = JSON.stringify([b.alerts, b.rows.map((r) => [r.no, r.time, r.state, r.late])]);
      if (say !== text) {
        text = say;
        load(b);
        from = ms;
      }
      if (from < 0) from = ms;
      stay = still;
      if (!still && ((ms - from) / 1000) * PACE >= strip.w) {
        turn++;
        load(b);
        from = ms;
      }
    },
    roll(ms) {
      run.uniforms.at.value = stay || from < 0 ? 0 : Math.floor(((ms - from) / 1000) * PACE) % strip.w;
    },
    dispose() {
      for (const x of [face, panel, grid, two, tape, run]) x.dispose();
    },
  };
}

// ---------- liquid crystals ----------
const L = {
    W: 1920,
    H: 540,
    head: 100,
    rows: [
      [100, 164],
      [264, 164],
    ],
    tick: [428, 112],
    clip: 1632,
  },
  INK = { purple: ['#5a66ea', '#0f1438'], orange: ['#e8885a', '#24140c'] } as const,
  FF = `"Noto Sans",${HAN}`;
/** Text in a box: squeezed when it is too wide. */
function put(
  g: G,
  t: string,
  ax: 'l' | 'c' | 'r',
  x: number,
  y: number,
  size: number,
  room: number,
  color: string,
  weight = 700,
) {
  g.font = `${weight} ${size}px ${FF}`;
  g.fillStyle = color;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const w = g.measureText(t).width,
    k = Math.min(1, room / w),
    a = x - (ax === 'c' ? (w * k) / 2 : ax === 'r' ? w * k : 0);
  g.save();
  g.translate(a, y + size * 0.36);
  g.scale(k, 1);
  g.fillText(t, 0, 0);
  g.restore();
}
const mark = (r: Row, zh: boolean) =>
  r.via === '海線'
    ? zh
      ? '經海線'
      : 'Via Coast Line'
    : (r.kind === 'tzechiang' || r.kind === 'emu3000') && r.cars
      ? zh
        ? `${r.cars}車廂`
        : `${r.cars} Cars`
      : '-';
export function lcd(right: boolean): Screen {
  const scale = 0.625,
    { c, g } = canvas(L.W * scale, L.H * scale),
    face = picture(c),
    panel = new MeshBasicMaterial({ map: face }),
    size = 60 * 0.62,
    high = L.tick[1] * 0.62;
  let shown = '',
    text = '',
    turn = 0,
    from = -1,
    stay = false,
    wide = 1,
    long = canvas(8, 8),
    tape = picture(long.c);
  const run = new MeshBasicMaterial({ map: tape });
  const draw = (b: Board, zh: boolean, beat: number) => {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.fillStyle = '#3a4560';
    g.fillRect(0, 0, L.W, L.head);
    g.fillStyle = '#202227';
    g.fillRect(0, 100, L.W, 164);
    g.fillStyle = '#3a4560';
    g.fillRect(0, 264, L.W, 164);
    g.fillStyle = '#131417';
    g.fillRect(0, 428, L.W, 112);
    const bx = right ? L.W - 120 : 8;
    g.fillStyle = '#f3f5f8';
    g.beginPath();
    g.roundRect(bx, 6, 112, 88, 14);
    g.fill();
    put(g, b.ref, 'c', bx + 56, 50, 58, 100, '#1b2430', 500);
    const X = zh
        ? { to: 342, no: 825, kind: 1011, st: 1400, rmk: 1598 }
        : { to: 357, no: 897, kind: 1046, st: 1410, rmk: 1620 },
      white = '#eef2f7',
      hf = zh ? 64 : 59;
    for (const [t, ax, x, w] of [
      [zh ? '時間' : 'Time', 'l', right ? 24 : 144, 190],
      [zh ? '開往' : 'Dest.', 'l', X.to, 230],
      [zh ? '車次' : 'No.', 'r', X.no, 200],
      [zh ? '車種' : 'Train Type', 'c', X.kind + (zh ? 0 : 12), zh ? 300 : 232],
      [zh ? '狀態' : 'Status', 'c', X.st, 260],
      [zh ? '備註' : 'Rmk.', 'l', X.rmk - 8, 200],
    ] as const)
      put(g, t, ax, x, 50, hf, w, white, 600);
    b.rows.slice(0, 2).forEach((r, i) => {
      const [top, h] = L.rows[i],
        y = top + h / 2,
        sort = SORTS[r.kind],
        ink = sort.block ? INK[sort.block] : null;
      if (r.near)
        for (const k of [0, 1]) {
          g.globalAlpha = k === beat ? 1 : 0.18;
          g.fillStyle = '#ffffff';
          g.beginPath();
          g.arc(40, y + (k ? 24 : -24), 13, 0, 7);
          g.fill();
        }
      g.globalAlpha = 1;
      put(g, r.time, 'l', 95, y, 82, 240, white, 800);
      put(g, zh ? r.to : r.toEn, 'l', X.to, y, zh ? 74 : 58, (ink ? 645 : 640) - X.to, white, 700);
      if (ink) {
        g.fillStyle = ink[0];
        g.beginPath();
        g.roundRect(660, top + 31, 542, h - 64, 13);
        g.fill();
      }
      const color = ink ? ink[1] : white;
      put(g, r.no, 'r', X.no, y - (ink ? 1 : 0), ink ? 70 : 80, ink ? X.no - 678 : 220, color, 800);
      if (zh || sort.en.length < 2) put(g, zh ? sort.zh : sort.en[0], 'c', X.kind, y, zh ? 73 : 52, 290, color, 700);
      else sort.en.forEach((t, k) => put(g, t, 'c', X.kind, y + (k ? 24 : -24), ink ? 40 : 50, 285, color, 700));
      if (r.state === 'late') {
        if (zh) put(g, `晚 ${r.late} 分`, 'c', X.st, y, 73, 300, '#ffd94a');
        else ['Delay', `${r.late} min`].forEach((t, k) => put(g, t, 'c', X.st, y + (k ? 26 : -26), 52, 300, '#ffd94a'));
      } else
        put(
          g,
          r.state === 'ok'
            ? zh
              ? '準點'
              : 'On Time'
            : r.state === 'cancel'
              ? zh
                ? '停駛'
                : 'Canceled'
              : r.state === 'unsure'
                ? zh
                  ? '開車未定'
                  : 'Uncertain'
                : '-',
          'c',
          X.st,
          y,
          zh ? 73 : 54,
          300,
          r.state === 'cancel' || r.state === 'unsure' ? '#ff2f40' : white,
        );
      put(g, mark(r, zh), 'l', X.rmk, y, zh ? 62 : 55, 300, white, 700);
    });
    g.fillStyle = '#ffffff';
    const m = /(\d+):(\d+)/.exec(b.clock)!;
    digits(g, `${m[1]}:${m[2]}`, 1678, 454, { w: 42, h: 60, t: 9, pitch: 52, mid: 16, skew: 0 }, '#eef2f7', true);
    face.needsUpdate = true;
  };
  const load = (b: Board) => {
    const all: { t: string; alert: boolean; x: number }[] = [];
    let x = 0;
    long.g.font = `600 ${size}px ${FF}`;
    for (const q of running(b, false, turn)) {
      const w = long.g.measureText(q.t).width;
      if (x + w + size * 4 > 4090) break;
      all.push({ ...q, x });
      x += w + size * 4;
    }
    wide = Math.max(Math.ceil(x), Math.ceil(L.clip * 0.62) + 40);
    long = canvas(wide, Math.ceil(high));
    const q = long.g;
    q.fillStyle = '#131417';
    q.fillRect(0, 0, wide, high);
    q.font = `600 ${size}px ${FF}`;
    q.textBaseline = 'alphabetic';
    for (const a of all) {
      q.fillStyle = a.alert ? '#ffd94a' : '#eef2f7';
      q.fillText(a.t, a.x, high / 2 + size * 0.36);
    }
    tape.dispose();
    tape = picture(long.c);
    tape.wrapS = RepeatWrapping;
    tape.repeat.x = (L.clip * 0.62) / wide;
    run.map = tape;
  };
  return {
    parts: [
      { at: [0, 0, 1, 1], m: panel },
      { at: [0, 0, L.clip / L.W, L.tick[1] / L.H], m: run },
    ],
    tick({ board: b, ms, still }) {
      const zh = still || Math.floor(ms / 8000) % 2 === 0,
        near = b.rows.some((r) => r.near),
        beat = still || !near ? 0 : Math.floor(ms / 500) & 1,
        key = `${zh}${beat}${b.ref}${b.clock}${JSON.stringify(b.rows)}`;
      if (key !== shown) {
        shown = key;
        draw(b, zh, beat);
      }
      const say = JSON.stringify([b.alerts, b.rows.map((r) => [r.no, r.time, r.state, r.late])]);
      if (say !== text) {
        text = say;
        load(b);
        from = ms;
      }
      if (from < 0) from = ms;
      stay = still;
      if (!still && ((ms - from) / 1000) * 150 * 0.62 >= wide) {
        turn++;
        load(b);
        from = ms;
      }
    },
    roll(ms) {
      tape.offset.x = stay || from < 0 ? 0 : ((((ms - from) / 1000) * 150 * 0.62) % wide) / wide;
    },
    dispose() {
      for (const x of [face, panel, tape, run]) x.dispose();
    },
  };
}
/** A clock with red digits, as over the platforms of 松山 and along the Kaohsiung tunnel. */
export function clock(): Screen {
  const { c, g } = canvas(264, 100),
    face = picture(c),
    m = new MeshBasicMaterial({ map: face });
  let shown = '';
  return {
    parts: [{ at: [0, 0, 1, 1], m }],
    tick({ board: b }) {
      if (b.clock === shown) return;
      shown = b.clock;
      g.fillStyle = '#17090f';
      g.fillRect(0, 0, 264, 100);
      digits(g, b.clock, 24, 14, { w: 42, h: 72, t: 10, pitch: 54, mid: 12, skew: 0 }, '#ff2f36', true);
      face.needsUpdate = true;
    },
    dispose() {
      face.dispose();
      m.dispose();
    },
  };
}

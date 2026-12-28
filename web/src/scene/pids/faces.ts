// The passenger displays inside TRA's trains, dot by dot. EMU900, EMU800, EMU3000, push-pull, Chu-Kuang, Taroko and Puyuma are taken over, in a shorter form, from TR-PIDS-Onboard-Simulator by the same
// author, who measured them from videos of the real displays; what only fills the pauses there (safety notices, pictures of trains, older versions) is left out. EMU500 to EMU700 were measured here from photographs on Wikimedia Commons.
import { bold, measure, mix, type Font, type Look, type Matrix, type Pen, type RGB } from './led.ts';
import {
  changeEn,
  changes,
  changeZh,
  coachText,
  commuterText,
  endText,
  expressText,
  FIRE,
  lateText,
  nameOf,
  puyumaText,
  pushPullText,
  routeOf,
  tarokoText,
  type Stop,
  type Words,
} from './words.ts';

export interface Ctx extends Words {
  car: string;
  /** The side of the train this display hangs on. */ side: 'L' | 'R';
  clock: string;
  kmh: number;
  fonts: Record<string, Font>;
}
export interface Page<S = Matrix> {
  ms: number;
  draw(m: S, c: Ctx, pt: number, at: number): void;
}
export interface Panel {
  x: number;
  y: number;
  w: number;
  h: number;
  pitch: number;
  look: Look;
  window?: (g: CanvasRenderingContext2D) => void;
}
/** A display: how large it is (in dots of its finest panel, or pixels), its case, its panels, and what it shows when. */
interface Base {
  w: number;
  h: number;
  fonts: string[];
  case?: (g: CanvasRenderingContext2D) => void;
  over?: (g: CanvasRenderingContext2D, c: Ctx, at: number) => void;
}
export interface Led extends Base {
  panels: Panel[];
  plan(c: Ctx): Page[];
  frame?(c: Ctx, at: number, ...m: Matrix[]): void;
  /** Runs on without starting again at every station. */ free?: true;
}
export interface Lcd extends Base {
  panels: null;
  plan(c: Ctx): Page<CanvasRenderingContext2D>[];
}
export type Face = Led | Lcd;

const blink = (ms: number, period = 1000, duty = 0.6) => ms % period < period * duty,
  leftwards = (c: Ctx) => c.side === 'R',
  stopOf = (c: Ctx, d = 0): Stop | undefined => c.trip.stops[c.phase.i + d],
  opens = (c: Ctx) => stopOf(c)!.door === c.side,
  dest = (c: Ctx) => nameOf(c.trip.stops.at(-1)!);
const strip = (w: number, h: number, look: Look) => ({ w, h, panels: [{ x: 0, y: 0, w, h, pitch: 1, look }] });
/** Text that runs from right to left; once it has left the picture the page is over. `before` is the sentence still on its way out, `joined` lets the next one follow at once. */
function ticker(
  f: Pen,
  text: string,
  x0: number,
  x1: number,
  speed: number,
  o: { before?: string; joined?: boolean; gap?: number } = {},
) {
  const w = measure(f, text),
    gap = o.gap ?? 0,
    lead = o.before ? measure(f, o.before) + gap : 0;
  return {
    ms: ((o.joined ? w + gap : x1 - x0 + w) / speed) * 1000,
    draw(m: Matrix, y: number, pt: number, color: RGB) {
      const x = x1 - Math.floor((pt / 1000) * speed);
      m.clip(x0, y, x1, y + f.h);
      if (o.before) m.text(f, o.before, x - lead, y, color);
      m.text(f, text, x, y, color);
      m.noClip();
    },
  };
}
/** A level arrow: (x, cy) is its left end, `w` its length, `barb` the length of its head. */
function arrow(m: Matrix, x: number, cy: number, w: number, barb: number, color: RGB, left: boolean, thick = 1) {
  for (let i = 0; i < w; i++) for (let k = 0; k < thick; k++) m.set(x + i, cy + k, color);
  const tip = left ? x : x + w - 1,
    step = left ? 1 : -1;
  for (let i = 0; i <= barb; i++)
    for (let k = 0; k < thick; k++) {
      m.set(tip + step * (i + k), cy - i, color);
      m.set(tip + step * (i + k), cy + thick - 1 + i, color);
    }
}

// ---- EMU900: 288 by 32, full colour ------------------------------------------------------------------------------------
const WHITE: RGB = [255, 244, 255],
  YELLOW: RGB = [255, 222, 0],
  VERMILION: RGB = [255, 84, 40],
  BLUE: RGB = [16, 58, 240];
const LOCO = [
  '                     ####       ',
  '  ############       ####       ',
  ' ##############      ####       ',
  ' ###       ####      ####       ',
  ' ##         ###     ######      ',
  ' ##         ################    ',
  ' ##         #################   ',
  ' ###       ##################   ',
  ' ############################   ',
  ' ############################   ',
  ' #############################  ',
  ' ####    ##########    ######## ',
  ' ###  ##  ########  ##  ########',
  ' ##  ####  ######  ####  #######',
  '    ##  ##        ##  ##        ',
  '    ##  ##        ##  ##        ',
  '     ####          ####         ',
  '      ##            ##          ',
];
const SMOKE = [
  [
    '   #######                      ',
    '  #       ###    ###            ',
    ' #           #  #   ##          ',
    '  #         #   #    #   ##     ',
    '   ##    ###     ####   #  #    ',
    '     ####                ##     ',
  ],
  [
    '     ######       ###           ',
    '   ##      ##    #   ##         ',
    '  #          #   #    #         ',
    '   #        #     ####    ##    ',
    '    ########             #  #   ',
    '                          ##    ',
  ],
];
/** A station's name in both languages, 64 dots wide. Long English names go on two lines, or in narrow letters. */
function plate(m: Matrix, c: Ctx, s: Stop, x: number, color: RGB) {
  const { zh, en } = nameOf(s),
    { zh16, slot, slotn, sans10 } = c.fonts,
    W = 64,
    words = en.split(' ');
  m.clip(x, 0, x + W, 32);
  m.center(mix(null, zh16), zh, x, W, 1, color);
  if (measure(mix(slot), en) > W && words.length > 1) {
    const f = mix(sans10),
      pairs = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]),
      wide = (p: string[]) => Math.max(...p.map((t) => measure(f, t))),
      [a, b] = pairs.reduce((p, q) => (wide(q) < wide(p) ? q : p));
    m.center(f, a, x, W, 17, color);
    m.center(f, b, x, W, 24, color);
  } else m.center(measure(mix(slot), en) <= W ? mix(slot) : mix(slotn), en, x, W, 17, color);
  m.noClip();
}
function three900(m: Matrix, c: Ctx, pt: number, mode: 'run' | 'near' | 'stop') {
  const left = leftwards(c),
    slot = (n: number) => 32 + (left ? 2 - n : n) * 96,
    gap = (n: number) => (left ? 192 - n * 96 : 96 + n * 96),
    next = stopOf(c, 1);
  if (mode !== 'stop' && stopOf(c, -1)) plate(m, c, stopOf(c, -1)!, slot(0), WHITE);
  if (mode !== 'near' || blink(pt)) plate(m, c, stopOf(c)!, slot(1), YELLOW);
  if (next) {
    const x = gap(1);
    plate(m, c, next, slot(2), WHITE);
    if (left) {
      arrow(m, x + 1, 15, 15, 5, WHITE, true, 2);
      arrow(m, x + 19, 15, 11, 4, WHITE, true, 2);
    } else {
      arrow(m, x + 2, 15, 11, 4, WHITE, false, 2);
      arrow(m, x + 16, 15, 15, 5, WHITE, false, 2);
    }
  }
  if (mode === 'stop') return;
  const x = gap(0);
  if (mode === 'near' || pt % 8000 >= 4000) {
    const t = Math.floor(pt / 110) % 16;
    arrow(m, left ? x + 17 - t : x + t, 15, 15, 5, YELLOW, left, 2);
  } else {
    m.icon(SMOKE[Math.floor(pt / 500) % 2], x, 2, WHITE, left);
    m.icon(LOCO, x, 11, WHITE, left);
  }
}
const clock900 = (m: Matrix, c: Ctx, at: number) => {
  const f = mix(c.fonts.clock),
    [h, n] = c.clock.split(':');
  let x = m.text(f, h, 229, 9, WHITE);
  if (blink(at, 1000, 0.5)) m.text(f, ':', x, 9, WHITE);
  x += measure(f, ':');
  m.text(f, n, x, 9, WHITE);
};
const DEST900: Page = {
  ms: 6000,
  draw(m, c) {
    const { zh, en } = dest(c),
      v = mix(c.fonts.vga16),
      f = mix(c.fonts.vga16, c.fonts.zh16);
    m.text(f, zh, m.text(f, '本列車終點站：', 34, 1, WHITE), 1, YELLOW);
    m.text(v, en, m.text(v, 'To ', 34, 16, WHITE), 16, YELLOW);
  },
};
const HERE900: Page = {
  ms: 6000,
  draw(m, c, _, at) {
    const { zh, en } = nameOf(stopOf(c)!),
      v = mix(c.fonts.vga16),
      f = mix(c.fonts.vga16, c.fonts.zh16),
      x = 120;
    m.text(f, '本站:', x - measure(f, '本站:'), 1, WHITE);
    m.text(f, zh, x, 1, YELLOW);
    m.text(v, 'This Stop:', x - measure(v, 'This Stop:'), 16, WHITE);
    m.text(v, en, x, 16, YELLOW);
    if (x + en.length * 8 <= 226) clock900(m, c, at);
  },
};
/** Doors open on this side: two door leaves draw apart between the words. */
const DOOR900: Page = {
  ms: 6400,
  draw(m, c, pt) {
    for (const x of [33, 193]) {
      const w = 94;
      for (let i = 0; i < w; i++) for (const y of [0, 31]) m.set(x + i, y, YELLOW);
      for (let y = 0; y < 32; y++) for (const i of [0, w - 1]) m.set(x + i, y, YELLOW);
      for (let a = 0; a < 5; a++)
        for (let b = 0; b < 5 - a; b++)
          for (const [cx, sx] of [
            [x, 1],
            [x + w - 1, -1],
          ])
            for (const [cy, sy] of [
              [0, 1],
              [31, -1],
            ])
              m.set(cx + sx * a, cy + sy * b, YELLOW);
      m.center(mix(null, c.fonts.zh16), '本側開門', x, w, 1, WHITE);
      m.center(mix(c.fonts.sans14), 'Exit this side', x, w, 16, WHITE);
    }
    const open = Math.round(Math.max(0, Math.min(1, ((pt % 3200) - 600) / 1200)) * 13);
    for (const [d, x0] of [
      [-1, 144],
      [1, 160],
    ]) {
      const x = x0 + d * open;
      m.rect(x, 1, 16, 30, WHITE);
      m.rect(x + 3, 4, 10, 11, [96, 214, 224]);
      arrow(m, x + 3, 21, 10, 3, [255, 44, 36], d < 0, 2);
    }
  },
};
const rows900 = (c: Ctx, zh: string, en: string): Page => {
  const f = mix(c.fonts.vga16, c.fonts.zh16),
    r = [ticker(f, zh, 33, 210, 60), ticker(f, en, 33, 210, 60)];
  return {
    ms: Math.max(...r.map((x) => x.ms)),
    draw(m, k, pt, at) {
      r.forEach((x, i) => x.draw(m, i * 16, pt, VERMILION));
      clock900(m, k, at);
    },
  };
};
const E900: Led = {
  ...strip(288, 32, { panel: '#07080c', off: '#191b22', dot: 0.86 }),
  fonts: ['zh16', 'vga16', 'slot', 'slotn', 'sans14', 'sans10', 'car1', 'car2', 'clock'],
  frame(c, _, m) {
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        const corner = Math.min(x, 31 - x) + Math.min(y, 31 - y);
        if (corner >= 4) m.set(x, y, Math.min(x, 31 - x, y, 31 - y) < 2 || corner < 7 ? WHITE : BLUE);
      }
    m.center(mix(c.car.length > 1 ? c.fonts.car2 : c.fonts.car1), c.car, 0, 32, 4, WHITE);
  },
  plan(c) {
    const door = opens(c) ? [DOOR900] : [],
      s = stopOf(c)!;
    switch (c.phase.kind) {
      case 'origin':
        return [HERE900, DEST900, ...door];
      case 'depart':
        return [DEST900];
      case 'run':
        return [{ ms: 32000, draw: (m, k, pt) => three900(m, k, pt, 'run') }];
      case 'approach':
        return [
          { ms: 5000, draw: (m, k, pt) => three900(m, k, pt, 'near') },
          ...(changes(s).length ? [rows900(c, changeZh(s), changeEn(s))] : []),
          ...door,
        ];
      case 'stop':
        return [HERE900, { ms: 5000, draw: (m, k, pt) => three900(m, k, pt, 'stop') }, ...door];
      default: {
        const t = ticker(mix(c.fonts.vga16), endText(c.trip), 34, 288, 60);
        return [
          {
            ms: t.ms,
            draw(m, k, pt) {
              const f = mix(k.fonts.vga16, k.fonts.zh16);
              m.text(f, dest(k).zh, m.text(f, '終點站到了：', 34, 1, WHITE), 1, YELLOW);
              t.draw(m, 16, pt, [255, 128, 24]);
            },
          },
          ...door,
        ];
      }
    }
  },
};

// ---- EMU800, EMU700: 240 by 32, red, green and orange -------------------------------------------------------------------
const G: RGB = [74, 240, 38],
  R: RGB = [255, 46, 64],
  O: RGB = [255, 146, 58],
  THREE: Look = { panel: '#17150f', off: '#3a3731', dot: 0.78 };
const pair = (m: Matrix, x: number, cy: number, left: boolean, color: RGB) => {
  arrow(m, x + 2, cy, 11, 4, color, left);
  arrow(m, x + 18, cy, 11, 4, color, left);
};
function three800(m: Matrix, c: Ctx, pt: number, flash = false) {
  const left = leftwards(c),
    zh = mix(null, c.fonts.zh16),
    X = left ? { was: 176, a1: 160, now: 96, a2: 64, far: 0 } : { was: 0, a1: 64, now: 80, a2: 144, far: 176 },
    { vga16, sans14, sans10 } = c.fonts,
    was = stopOf(c, -1),
    far = stopOf(c, 1);
  const put = (s: Stop, x: number, color: RGB) => {
    const n = nameOf(s),
      f = [vga16, sans14, sans10].find((k) => measure(mix(k), n.en) <= 64) ?? sans10;
    m.clip(x, 0, x + 64, 32);
    m.center(zh, n.zh, x, 64, 0, color);
    m.center(mix(f), n.en, x, 64, f === sans10 ? 20 : 16, color);
    m.noClip();
  };
  if (was) put(was, X.was, G);
  if (!flash || blink(pt)) put(stopOf(c)!, X.now, R);
  const shift = Math.floor(pt / 90) % 16;
  m.clip(X.a1, 0, X.a1 + 16, 32);
  for (const cy of [7, 24])
    for (const wrap of [-16, 0, 16]) arrow(m, X.a1 + 2 + wrap + (left ? -shift : shift), cy, 11, 4, R, left);
  m.noClip();
  if (far) {
    put(far, X.far, G);
    for (const cy of [7, 24]) pair(m, X.a2, cy, left, G);
  } else {
    m.text(zh, '（終點站）', left ? X.far : X.far - 16, 0, G);
    m.center(mix(vga16), '(Dest.)', X.far, 64, 16, G);
  }
}
const row800 = (m: Matrix, c: Ctx) => {
  const left = leftwards(c),
    zh = mix(null, c.fonts.zh16),
    at = (x: number, w: number) => (left ? x : 240 - x - w),
    put = (s: Stop | undefined, x: number, w: number, color: RGB) => {
      if (s) m.center(zh, nameOf(s).zh, at(x, w), w, 0, color);
    };
  put(stopOf(c), 192, 48, R);
  put(stopOf(c, 1), 96, 80, G);
  put(stopOf(c, 2), 0, 64, G);
  if (stopOf(c, 1)) arrow(m, at(178, 11), 7, 11, 4, G, left);
  if (stopOf(c, 2)) pair(m, at(64, 32), 7, left, G);
};
const box800 = (m: Matrix, c: Ctx) => {
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++)
      if (Math.min(x, 31 - x, y, 31 - y) < 2 && Math.min(x, 31 - x) + Math.min(y, 31 - y) > 1) m.set(208 + x, y, R);
  m.center(mix(c.fonts.car8), c.car, 208, 32, 4, R);
};
/** Two lines with the names under each other, and the number of the car. */
const two800 = (
  ms: number,
  zhLabel: string,
  enLabel: string,
  x: number,
  of: (c: Ctx) => { zh: string; en: string },
): Page => ({
  ms,
  draw(m, c) {
    const zh = mix(null, c.fonts.zh16),
      v = mix(c.fonts.vga16),
      n = of(c);
    m.text(zh, zhLabel, x - measure(zh, zhLabel), 0, G);
    m.text(v, enLabel, x - measure(v, enLabel), 16, G);
    m.clip(x, 0, 208, 32);
    m.text(zh, n.zh, x, 0, R);
    m.text(v, n.en, x, 16, R);
    m.noClip();
    box800(m, c);
  },
});
const DEST800 = two800(6000, '本列車終點站：', 'Destination:', 112, dest),
  HERE800 = two800(5000, '本站：', 'This Stop:', 80, (c) => {
    const n = nameOf(stopOf(c)!);
    return { zh: `${n.zh}車站`, en: n.en.length <= 8 ? `${n.en} Station` : n.en };
  });
const E800: Led = {
  ...strip(240, 32, THREE),
  fonts: ['zh16', 'vga16', 'sans14', 'sans10', 'car8'],
  plan(c) {
    const s = stopOf(c)!,
      t = ticker(mix(c.fonts.vga16, c.fonts.zh16), commuterText(c), 0, 240, 60),
      run: Page = {
        ms: t.ms,
        draw(m, k, pt) {
          row800(m, k);
          t.draw(m, 16, pt, O);
        },
      };
    switch (c.phase.kind) {
      case 'origin':
        return [run, HERE800];
      case 'depart':
        return [DEST800];
      case 'run':
        return [{ ms: 24000, draw: (m, k, pt) => three800(m, k, pt) }];
      case 'approach':
        return [
          { ms: 6000, draw: (m, k, pt) => three800(m, k, pt, true) },
          ...(changes(s).length
            ? [
                {
                  ms: 5000,
                  draw(m, k) {
                    const f = mix(k.fonts.vga16, k.fonts.zh16);
                    m.text(f, nameOf(s).zh, m.text(f, '下一站：', 0, 0, G), 0, R);
                    m.text(
                      f,
                      `轉乘${changes(s)
                        .map((x) => x[0])
                        .join('、')}`,
                      0,
                      16,
                      O,
                    );
                  },
                } as Page,
              ]
            : []),
        ];
      case 'stop':
        return [HERE800, run];
      default:
        return [HERE800];
    }
  },
};
/** The same with its loudspeaker on the left. */
const E700: Led = {
  ...E800,
  w: 275,
  h: 32,
  panels: [{ x: 35, y: 0, w: 240, h: 32, pitch: 1, look: { panel: '#1c1614', off: '#372e2b', dot: 0.74 } }],
  case(g) {
    g.fillStyle = '#17181a';
    g.fillRect(0, 0, 275, 32);
    g.fillStyle = '#050506';
    for (let y = -6; y <= 6; y++)
      for (let x = -6; x <= 6; x++)
        if (x * x + y * y < 40) {
          g.beginPath();
          g.arc(17 + x * 1.5, 13 + y * 1.5, 0.45, 0, 7);
          g.fill();
        }
    g.fillStyle = '#e8692a';
    g.fillRect(23, 26.4, 4, 3);
    g.fillStyle = '#e9ebe6';
    for (const x of [12, 15, 18]) g.fillRect(x, 27, 1.4, 1.4);
  },
};

// ---- EMU500, EMU600: one line of 192 by 16 between two lamps that light when the doors open on this side ------------------------
const row500 = (m: Matrix, c: Ctx, now: RGB | null) => {
  const left = leftwards(c),
    zh = mix(null, c.fonts.zh16),
    at = (x: number, w: number) => (left ? 192 - x - w : x),
    put = (s: Stop | undefined, x: number, w: number, color: RGB | null) => {
      if (!s || !color) return;
      m.clip(at(x, w), 0, at(x, w) + w, 16);
      m.center(zh, nameOf(s).zh, at(x, w), w, 0, color);
      m.noClip();
    };
  put(stopOf(c), 0, 64, now);
  put(stopOf(c, 1), 72, 56, G);
  put(stopOf(c, 2), 144, 48, G);
  if (stopOf(c, 1)) arrow(m, at(60, 11), 7, 11, 3, G, left);
  if (stopOf(c, 2)) for (const x of [127, 137]) arrow(m, at(x, 8), 7, 8, 3, G, left);
};
const word500 = (ms: number, label: string, of: (c: Ctx) => string): Page => ({
  ms,
  draw(m, c) {
    const f = mix(null, c.fonts.zh16);
    m.text(f, of(c), m.text(f, label, 32, 0, G), 0, R);
  },
});
const E500: Led = {
  w: 318,
  h: 33,
  panels: [{ x: 38, y: 8, w: 192, h: 16, pitch: 1, look: { panel: '#1f1d1e', off: '#4a4549', dot: 0.76 } }],
  fonts: ['zh16'],
  case(g) {
    const p = g.createLinearGradient(0, 0, 0, 33);
    p.addColorStop(0, '#f1f0ea');
    p.addColorStop(1, '#d5d4cc');
    g.fillStyle = p;
    g.fillRect(0, 0, 318, 33);
    g.fillStyle = '#d9d8d0';
    g.fillRect(24, 7, 13, 18);
    g.strokeStyle = '#a9a89f';
    g.lineWidth = 0.4;
    g.strokeRect(24, 7, 13, 18);
    g.fillStyle = '#5b5b55';
    g.font = '4.2px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('燈閃時，本側開門', 20, 5.6);
    g.textAlign = 'right';
    g.fillText('燈閃時，本側開門', 288, 5.6);
  },
  over(g, c, at) {
    const on = c.phase.kind !== 'run' && c.phase.kind !== 'depart' && opens(c) && blink(at, 900, 0.5);
    for (const x of [13, 296]) {
      g.fillStyle = '#8c8b84';
      g.beginPath();
      g.arc(x, 5, 3.4, 0, 7);
      g.fill();
      g.fillStyle = on ? '#3dff86' : '#0f7a43';
      g.beginPath();
      g.arc(x, 5, 2.6, 0, 7);
      g.fill();
    }
  },
  plan(c) {
    const here = word500(5000, '本站：', (k) => nameOf(stopOf(k)!).zh),
      to = word500(5000, '開往：', (k) => dest(k).zh),
      row: Page = { ms: 8000, draw: (m, k) => row500(m, k, R) };
    switch (c.phase.kind) {
      case 'origin':
        return [here, to, row];
      case 'depart':
        return [to];
      case 'run':
        return [row, to];
      case 'approach':
        return [{ ms: 6000, draw: (m, k, pt) => row500(m, k, blink(pt) ? R : null) }];
      case 'stop':
        return [here, row];
      default:
        return [here];
    }
  },
};

// ---- EMU3000: 288 by 32, white, with the kind of seat on the left -------------------------------------------------------------
const PALE: RGB = [250, 238, 255],
  X0 = 66,
  CLOCK = 246,
  SEATS = {
    reserved: ['對號座', 'RESERVED'],
    multi: ['多功能', 'MULTI', 'FUNCTION'],
    business: ['商務艙', 'BUSINESS'],
    free: ['自由座', 'NON-', 'RESERVED'],
  };
const clock3000 = (m: Matrix, c: Ctx, at: number) => {
  const f = mix(c.fonts.uni16),
    [h, n] = c.clock.split(':');
  m.text(f, h, 248, 0, PALE);
  if (blink(at, 1000, 0.5)) m.text(f, ':', 264, 0, PALE);
  m.text(f, n, 272, 0, PALE);
};
const E3000: Led = {
  ...strip(288, 32, { panel: '#0b0b0e', off: '#1d1c22', dot: 0.9 }),
  fonts: ['zh24', 'en24', 'zh16', 'uni16'],
  frame(c, at, m) {
    // Chinese and English take turns, rolling upwards
    const n = +c.car,
      [a, b] = c.trip.free ?? [0, 0],
      s =
        SEATS[
          n === 3 || n === 7
            ? 'multi'
            : n === c.trip.business
              ? 'business'
              : n >= a && n <= b && a
                ? 'free'
                : 'reserved'
        ],
      words = [
        (y: number) => m.center(mix(null, c.fonts.zh16), s[0], 0, 64, y + 8, null),
        (y: number) =>
          s.slice(1).forEach((t, k) => m.text(mix(c.fonts.uni16), t, 0, y + (s.length === 2 ? 8 : k * 15 + 1), null)),
      ],
      turn = Math.floor(at / 4500),
      up = Math.floor(Math.max(0, (at % 4500) - 4000) / (500 / 32));
    m.clip(0, 0, 64, 32);
    m.rect(0, 0, 64, 32, PALE);
    words[turn % 2](-up);
    if (up) words[(turn + 1) % 2](32 - up);
    m.noClip();
  },
  plan(c) {
    const f = mix(c.fonts.en24, c.fonts.zh24),
      s = stopOf(c)!,
      n = nameOf(s),
      // `lead` is what stands before the name of the station: given, the name flashes and the lead stays lit
      scroll = (text: string, right = 288, lead = ''): Page => {
        const [t, dark] = [text, lead].map((s) => ticker(f, s, X0, right, 110));
        return {
          ms: t.ms,
          draw(m, k, pt, at) {
            (lead && !blink(pt) ? dark : t).draw(m, 5, pt, PALE);
            if (right < 288) clock3000(m, k, at);
          },
        };
      };
    const still = (text: string, lead = ''): Page =>
        X0 + measure(f, text) > CLOCK
          ? scroll(text, CLOCK, lead)
          : {
              ms: 6000,
              draw(m, k, pt, at) {
                m.text(f, lead && !blink(pt) ? lead : text, X0, 5, PALE);
                clock3000(m, k, at);
              },
            },
      here = [still(`本站：${n.zh}`), still(`This Stop: ${n.en}`)],
      next = [still(`下一站：${n.zh}`), still(`Next: ${n.en}`)],
      info = () => [scroll(expressText(c, false)), scroll(expressText(c, true))],
      late = c.delay > 0 ? [scroll(lateText(c.delay))] : [],
      change = changes(s).length ? [scroll(changeZh(s)), scroll(changeEn(s))] : [];
    const speed = (words: string[], gap: number): Page => ({
      ms: 5000,
      draw(m, k) {
        const l = [...words, `${Math.round(k.kmh)}km/h`],
          w = l.reduce((a, t) => a + measure(f, t) + gap, -gap);
        let x = X0 + Math.floor((288 - X0 - w) / 2);
        m.clip(X0, 0, 288, 32);
        for (const t of l) x = m.text(f, t, x, 5, PALE) + gap;
        m.noClip();
      },
    });
    switch (c.phase.kind) {
      case 'origin':
        return [...here, ...info(), ...late];
      case 'depart':
        return next;
      case 'run':
        return [...change, ...info(), ...late, ...next, speed(['目前車速'], 12), speed(['Train', 'Speed'], 6), ...next];
      case 'approach': // it already says "this station", and the name flashes
        return [still(`本站：${n.zh}`, '本站：'), scroll(`Arrival: ${n.en}`, CLOCK, 'Arrival: ')];
      default:
        return here;
    }
  },
};

// ---- Push-pull sets: one orange line in a cream case, the number of the car above it in coarser dots ---------------------------
const AMBER: RGB = [255, 176, 40],
  PPLOOK: Look = { panel: '#131316', off: '#45454b', dot: 0.8 },
  thick = new WeakMap<Font, Font>(),
  ppPen = (c: Ctx) => {
    let b = thick.get(c.fonts.zh16);
    if (!b) thick.set(c.fonts.zh16, (b = bold(c.fonts.zh16)));
    return mix(c.fonts.vga16, b);
  };
const PP: Led = {
  w: 148,
  h: 54,
  panels: [
    { x: 2, y: 31, w: 144, h: 16, pitch: 1, look: PPLOOK },
    { x: 5, y: 2, w: 24, h: 16, pitch: 1.5, look: PPLOOK },
  ],
  fonts: ['zh16', 'vga16', 'carpp'],
  case(g) {
    const p = g.createLinearGradient(0, 0, 0, 54);
    for (const [k, v] of [
      [0, '#d9d8d2'],
      [0.85, '#cfcec7'],
      [0.86, '#b7b6ae'],
      [1, '#a3a29a'],
    ] as const)
      p.addColorStop(k, v);
    g.fillStyle = p;
    g.fillRect(0, 0, 148, 54);
    g.strokeStyle = '#b4b3ab';
    g.lineWidth = 0.3;
    g.strokeRect(107, 4, 39, 21);
    for (const [y, v] of [
      [20.5, '#53e06a'],
      [24.5, '#26272a'],
    ] as const) {
      g.fillStyle = v;
      g.beginPath();
      g.arc(46.5, y, 0.8, 0, 7);
      g.fill();
    }
    g.fillStyle = '#0a0a0c';
    g.fillRect(4.5, 1.5, 37, 25);
    g.fillRect(1.5, 30.5, 145, 17);
  },
  frame(c, _, __, car) {
    car.center(mix(c.fonts.carpp), c.car, 0, 24, 0, [255, 60, 84]);
  },
  plan(c) {
    const f = ppPen(c),
      n = nameOf(stopOf(c)!),
      s = stopOf(c)!,
      middle = (m: Matrix, t: string, y: number) =>
        m.text(f, t, Math.max(0, Math.floor((144 - measure(f, t)) / 2)), y, AMBER),
      scroll = (text: string): Page => {
        const t = ticker(f, text, 0, 144, 48);
        return { ms: t.ms, draw: (m, _, pt) => t.draw(m, 0, pt, AMBER) };
      };
    const flip = (zh: string, en: string): Page => ({
        ms: 8480,
        draw(m, _, pt) {
          const [a, b] = pt < 4240 ? [zh, en] : [en, zh],
            up = Math.round((Math.max(0, (pt % 4240) - 3600) / 640) * 16);
          middle(m, a, -up);
          if (up) middle(m, b, 16 - up);
        },
      }),
      here = flip(`本站：${n.zh}`, `This stop:${n.en}`),
      next = flip(`下一站：${n.zh}`, `Next stop:${n.en}`),
      info = () => [scroll(pushPullText(c, false)), scroll(pushPullText(c, true))];
    switch (c.phase.kind) {
      case 'origin':
        return [here, ...info()];
      case 'depart':
        return [next];
      case 'run':
        return [next, ...info()];
      case 'approach':
        return [next, ...(changes(s).length ? [scroll(changeZh(s))] : [])];
      default:
        return [here];
    }
  },
};

// ---- Chu-Kuang coaches: a red line that names the whole journey and never the next stop -----------------------------------------
const RED1: RGB = [255, 62, 58],
  CKLOOK: Look = { panel: '#0b0708', off: '#1c1112', dot: 0.82, glow: 0.36 };
const CK: Led = {
  w: 168,
  h: 68,
  free: true,
  fonts: ['zh16', 'vga16'],
  case(g) {
    const p = g.createLinearGradient(0, 0, 0, 68);
    for (const [k, v] of [
      [0, '#d8cfae'],
      [0.92, '#cbc19d'],
      [1, '#a89e7c'],
    ] as const)
      p.addColorStop(k, v);
    g.fillStyle = p;
    g.fillRect(0, 0, 168, 68);
    for (const [x, v] of [
      [163, '#6d6b60'],
      [165.2, '#c9c08a'],
    ] as const) {
      g.fillStyle = v;
      g.beginPath();
      g.arc(x, 2.4, 0.7, 0, 7);
      g.fill();
    }
    g.fillStyle = '#17150f';
    g.fillRect(162.4, 4.6, 3.6, 3.6);
  },
  panels: [
    {
      x: 4,
      y: 44,
      w: 160,
      h: 16,
      pitch: 1,
      look: CKLOOK,
      window: (g) => {
        g.moveTo(5, 42);
        g.lineTo(163, 42);
        g.lineTo(159, 62);
        g.lineTo(9, 62);
        g.closePath();
      },
    },
    { x: 11, y: 8, w: 26, h: 26, pitch: 1, look: CKLOOK, window: (g) => g.arc(24, 21, 12.6, 0, 7) },
  ],
  frame(c, _, __, car) {
    car.center(mix(c.fonts.vga16), c.car, 0, 26, 5, RED1);
  },
  plan: (c) =>
    [coachText(c), FIRE].map((text) => {
      const t = ticker(mix(c.fonts.vga16, c.fonts.zh16), text, 0, 160, 44);
      return { ms: t.ms, draw: (m, _, pt) => t.draw(m, 0, pt, RED1) };
    }),
};

// ---- Taroko: where to and the next stop above, a running line below, the number of the car in dots twice as large -----------------
const TR: RGB = [255, 48, 66],
  TG: RGB = [96, 222, 40],
  TO: RGB = [255, 146, 40],
  TLOOK: Look = { panel: '#100c0b', off: '#1f1917', dot: 0.84 };
const DIGITS: Record<string, string[]> = {
  1: [
    '...##...',
    '..###...',
    '.####...',
    '...##...',
    '...##...',
    '...##...',
    '...##...',
    '...##...',
    '...##...',
    '...##...',
    '...##...',
    '...##...',
    '...##...',
    '########',
  ],
  2: [
    '..#######..',
    '.##.....##.',
    '##.......##',
    '##.......##',
    '##......###',
    '.......###.',
    '.....###...',
    '....##.....',
    '..###......',
    '.##........',
    '##........#',
    '##........#',
    '###########',
    '###########',
  ],
  3: [
    '...#####...',
    '.##.....##.',
    '##.......##',
    '##.......##',
    '........##.',
    '......###..',
    '....####...',
    '......###..',
    '........##.',
    '.........##',
    '##.......##',
    '##.......##',
    '.##.....##.',
    '...#####...',
  ],
  4: [
    '.......##..',
    '......###..',
    '.....####..',
    '....##.##..',
    '...##..##..',
    '...##..##..',
    '..##...##..',
    '.##....##..',
    '##.....##..',
    '###########',
    '.......##..',
    '.......##..',
    '.......##..',
    '.....######',
  ],
  5: [
    '##########.',
    '##########.',
    '##.........',
    '##.........',
    '##.........',
    '##.######..',
    '###.....##.',
    '.........##',
    '.........##',
    '.........##',
    '##.......##',
    '##.......##',
    '.##.....##.',
    '..######...',
  ],
  6: [
    '...######..',
    '.##.....##.',
    '##......##.',
    '##.........',
    '##.........',
    '##.........',
    '##.######..',
    '###.....##.',
    '##.......##',
    '##.......##',
    '##.......##',
    '##.......##',
    '.##.....##.',
    '..######...',
  ],
  7: [
    '###########',
    '###########',
    '#........##',
    '#........##',
    '........##.',
    '.......##..',
    '......##...',
    '.....##....',
    '....##.....',
    '....##.....',
    '....##.....',
    '....##.....',
    '....##.....',
    '....##.....',
  ],
  8: [
    '....####....',
    '..##....##..',
    '.##......##.',
    '.##......##.',
    '.##......##.',
    '..##....##..',
    '...######...',
    '..##....##..',
    '.##......##.',
    '##........##',
    '##........##',
    '##........##',
    '.##......##.',
    '...######...',
  ],
};
const E1000: Led = {
  w: 264,
  h: 32,
  panels: [
    { x: 48, y: 0, w: 216, h: 32, pitch: 1, look: TLOOK },
    { x: 0, y: 0, w: 24, h: 16, pitch: 2, look: { ...TLOOK, dot: 0.66 } },
  ],
  fonts: ['zh16', 'uni16', 'vga16', 'mini'],
  frame(c, _, __, car) {
    const d = DIGITS[c.car];
    if (d) car.icon(d, Math.ceil((24 - d[0].length) / 2), 1, TR);
  },
  plan(c) {
    const { kind, i } = c.phase,
      end = i === c.trip.stops.length - 1,
      stands = kind === 'origin' || kind === 'stop',
      { zh16, uni16, vga16, mini } = c.fonts,
      thin = mix(uni16, zh16),
      f = mix(vga16, zh16),
      small = mix(mini),
      next = stopOf(c, 1);
    if (kind === 'terminal' || (kind === 'approach' && end)) {
      const { zh, en } = dest(c);
      return [
        {
          ms: 6000,
          draw(m) {
            m.center(thin, `本列車終點站:${zh}`, 0, 216, 0, TR);
            m.center(f, `Destination: ${en}`, 0, 216, 16, TO);
          },
        },
      ];
    }
    const both = (m: Matrix, p: Pen, a: string, b: string, y: number, middle: number) => {
        const e = m.text(p, a, 0, y, TR);
        m.text(p, b, Math.max(e, Math.min(Math.max(middle, e), 216 - measure(p, b))), y, TG);
      },
      here = nameOf(stopOf(c)!),
      to = dest(c),
      r = routeOf(c.trip),
      after = next ? nameOf(next) : null;
    const head = (m: Matrix, zh: boolean) => {
      if (stands) {
        if (zh) both(m, thin, `本站:${here.zh}`, after ? `下一站:${after.zh}` : '', 0, 112);
        else {
          both(m, small, 'This Stop:', after ? 'Next Stop:' : '', 0, 114);
          both(m, small, here.en, after?.en ?? '', 8, 114);
        }
      } else if (zh) both(m, thin, `往${to.zh}${r ? `經${r[0]}` : ''}`, `下一站:${here.zh}`, 0, 112);
      else {
        both(m, small, 'To:', 'Next Stop:', 0, 114);
        both(m, small, to.en, here.en, 8, 114);
      }
    };
    const [zh, en] = [tarokoText(c, false), tarokoText(c, true)];
    return [
      ticker(f, zh, 0, 216, 60, { joined: true, gap: 16 }),
      ticker(f, en, 0, 216, 60, { before: zh, gap: 16 }),
    ].map((t) => ({
      ms: t.ms,
      draw(m, _, pt) {
        head(m, pt % 12000 < 6000);
        m.noClip();
        t.draw(m, 16, pt, TO);
      },
    }));
  },
};

// ---- Puyuma: a colour screen of 16 by 10 -------------------------------------------------------------------------------------
type G2 = CanvasRenderingContext2D;
const PALE2 = '#f1f5ff',
  LIME = '#d9f23a',
  SANS = "Arial, 'Liberation Sans', Helvetica, 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
/** One line between x0 and x1, squeezed when it is too long. */
function line(
  g: G2,
  text: string,
  x0: number,
  x1: number,
  base: number,
  size: number,
  color: string,
  o: { align?: 'left' | 'right'; weight?: number; gap?: number } = {},
) {
  g.fillStyle = color;
  g.font = `${o.weight ?? 400} ${size}px ${SANS}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const p = o.gap ? [...text] : [text],
    w = p.map((c) => g.measureText(c).width),
    all = w.reduce((a, b) => a + b, 0) + (o.gap ?? 0) * (p.length - 1),
    k = Math.min(1, (x1 - x0) / all);
  let x = o.align === 'left' ? x0 : o.align === 'right' ? x1 - all * k : (x0 + x1 - all * k) / 2;
  p.forEach((c, i) => {
    g.save();
    g.translate(x, base);
    g.scale(k, 1);
    g.fillText(c, 0, 0);
    g.restore();
    x += (w[i] + (o.gap ?? 0)) * k;
  });
}
const round = (g: G2, x: number, y: number, w: number, h: number, r: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
function head2000(g: G2, c: Ctx, at: number) {
  g.fillStyle = '#201f5e';
  g.fillRect(0, 0, 1600, 1000);
  g.fillStyle = PALE2;
  g.fillRect(0, 230, 1600, 6);
  round(g, 22, 24, 248, 188, 12, '#dfe6f4');
  line(g, c.car, 30, 262, 196, 218, '#1c1b3c', { weight: 700 });
  const { zh, en } = dest(c);
  if (at % 14000 < 8000) line(g, `往${zh}`, 290, 1320, 182, 214, PALE2);
  else line(g, en, 290, 1320, 170, 190, PALE2);
  round(g, 1337, 24, 238, 188, 14, PALE2);
  round(g, 1343, 30, 226, 176, 10, '#0c0c12');
  g.strokeStyle = g.fillStyle = PALE2;
  g.lineCap = g.lineJoin = 'round';
  const limb = (w: number, ...p: [number, number][]) => {
    g.lineWidth = w;
    g.beginPath();
    p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }; // the lavatory is free
  for (const x of [1400, 1512]) {
    g.beginPath();
    g.arc(x, 58, 14, 0, 7);
    g.fill();
  }
  g.beginPath();
  g.moveTo(1388, 80);
  g.lineTo(1412, 80);
  g.lineTo(1436, 146);
  g.lineTo(1364, 146);
  g.fill();
  limb(11, [1386, 84], [1364, 124]);
  limb(11, [1414, 84], [1436, 124]);
  limb(13, [1391, 146], [1391, 190]);
  limb(13, [1409, 146], [1409, 190]);
  g.fillRect(1494, 80, 36, 60);
  limb(11, [1494, 85], [1474, 128]);
  limb(11, [1530, 85], [1550, 128]);
  limb(15, [1503, 136], [1488, 188]);
  limb(15, [1521, 136], [1536, 188]);
}
function name2000(g: G2, c: Ctx, at: number, labels: [string, string], zhNow: boolean) {
  const { zh, en } = nameOf(stopOf(c)!),
    [h, m] = c.clock.split(':'),
    o = { weight: 700 };
  line(g, labels[zhNow ? 0 : 1], 28, 960, zhNow ? 416 : 414, zhNow ? 186 : 178, '#ff8a52', { align: 'left' });
  line(g, h, 1040, 1270, 412, 168, '#33f05a', { ...o, align: 'right' });
  if (blink(at, 1000, 0.5)) line(g, ':', 1270, 1332, 406, 168, '#33f05a', o);
  line(g, m, 1332, 1562, 412, 168, '#33f05a', { ...o, align: 'left' });
  if (zhNow) line(g, zh, 60, 1540, 752, 330, PALE2, { gap: zh.length === 2 ? 150 : 24 });
  else line(g, en, 60, 1540, 716, 310, PALE2);
}
const E2000: Lcd = {
  w: 1600,
  h: 1000,
  panels: null,
  fonts: [],
  plan(c) {
    if (['origin', 'stop', 'terminal'].includes(c.phase.kind))
      return [
        {
          ms: 12000,
          draw(g, k, pt, at) {
            const zh = pt < 6000,
              side = stopOf(k)!.door;
            head2000(g, k, at);
            name2000(g, k, at, ['本站:', 'Arrival:'], zh);
            if (!side) return;
            const left = side === 'L',
              n = 1 + (Math.floor(pt / 400) % 5);
            g.fillStyle = LIME; // arrows grow towards the side the doors open on
            for (let i = 0; i < n; i++) {
              const x = left ? 520 - i * 108 : 1080 + i * 108,
                d = left ? 1 : -1;
              g.beginPath();
              [
                [-46, 0],
                [2, -46],
                [2, -19],
                [48, -19],
                [48, 19],
                [2, 19],
                [2, 46],
              ].forEach(([dx, dy], j) => (j ? g.lineTo(x + dx * d, 896 + dy) : g.moveTo(x + dx * d, 896 + dy)));
              g.fill();
            }
            line(
              g,
              zh ? '本側開門' : 'OpenSide',
              left ? 590 : 40,
              left ? 1560 : 1010,
              zh ? 954 : 948,
              zh ? 170 : 160,
              '#f0402f',
            );
          },
        },
      ];
    return [false, true].map((en) => {
      const text = puyumaText(c, en),
        wide =
          [...text].reduce(
            (n, x) => n + (x > '\u2e7f' ? 1 : /[ilj.,:;'!|]/.test(x) ? 0.36 : /[mwMW]/.test(x) ? 0.95 : 0.64),
            0,
          ) * 178;
      return {
        ms: ((1600 + wide) / 420 + 2.5) * 1000,
        draw(g, k, pt, at) {
          head2000(g, k, at);
          name2000(g, k, at, ['下一站:', 'Next:'], pt % 12000 < 6000);
          g.font = `400 178px ${SANS}`;
          g.textAlign = 'left';
          g.fillStyle = LIME;
          g.fillText(text, 1600 - (pt / 1000) * 420, 954);
        },
      };
    });
  },
};
export const FACES: Record<string, Face> = { E500, E700, E800, E900, E1000, E2000, E3000, PP, CK };

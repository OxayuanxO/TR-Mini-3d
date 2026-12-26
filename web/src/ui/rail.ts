// One calendar day drawn like the time axis of a working diagram, with the number of trains running and the hours of darkness.
import { pal } from '../core/theme.ts';
import { h } from '../core/dom.ts';
import { shift } from '../core/clock.ts';
import type { Data } from '../core/data.ts';
import { hms } from '../../../shared/model/engine.ts';

export class Rail {
  canvas = h('canvas');
  private counts: number[] = [];
  private countDate = '';
  private size = '';
  constructor(
    private data: Data,
    private range: HTMLInputElement,
  ) {}
  /** Sunrise and sunset of the day shown, for the dark bands. */
  daylight: (() => { rise: number; set: number }) | null = null;
  private count(date: string) {
    if (this.countDate === date) return;
    this.countDate = date;
    this.counts = Array.from({ length: 289 }, () => 0);
    for (const [d, add] of [
      [date, 0],
      [shift(date, -1), 86400],
    ] as const)
      for (const { train } of this.data.day(d))
        for (
          let i = Math.max(0, Math.ceil((train.start - add) / 300));
          i <= Math.min(288, Math.floor((train.end - add) / 300));
          i++
        )
          this.counts[i]++;
    this.size = '';
  }
  private base = document.createElement('canvas');
  paint(date: string, sec: number) {
    this.count(date);
    const w = this.canvas.clientWidth,
      hh = this.canvas.clientHeight,
      dpr = Math.min(devicePixelRatio || 1, 2),
      sky = this.daylight?.(),
      key = `${date}${w}x${hh}${pal.paper}${sky ? Math.round(sky.rise / 120) : ''}`;
    if (!w) return;
    if (this.size !== key) {
      this.size = key;
      for (const c of [this.canvas, this.base]) {
        c.width = w * dpr;
        c.height = hh * dpr;
      }
      const g = this.base.getContext('2d')!,
        floor = hh - 16,
        top = 6,
        max = Math.max(1, ...this.counts);
      g.scale(dpr, dpr);
      g.clearRect(0, 0, w, hh);
      if (sky) {
        // the hours of darkness, with half an hour of twilight
        const at = (s: number) => (s / 86400) * w,
          half = 1800;
        for (const [a, b, c, d] of [
          [0, sky.rise - half, sky.rise, 0],
          [sky.set, sky.set + half, 86400, 1],
        ] as const) {
          const f = g.createLinearGradient(at(a), 0, at(c), 0),
            full = pal.night,
            none = 'rgba(0,0,0,0)',
            mid = (b - a) / (c - a);
          if (d) {
            f.addColorStop(0, none);
            f.addColorStop(mid, full);
            f.addColorStop(1, full);
          } else {
            f.addColorStop(0, full);
            f.addColorStop(mid, full);
            f.addColorStop(1, none);
          }
          g.fillStyle = f;
          g.fillRect(at(a), 0, at(c) - at(a), floor);
        }
        this.range.title = `日出 ${hms(sky.rise)}，日落 ${hms(sky.set)}`;
      }
      for (let m = 0; m <= 1440; m += 10) {
        // 10-minute rules, heavier every half hour and hour, as printed on diagram paper
        const x = Math.round((m / 1440) * (w - 1)) + 0.5,
          hour = m % 60 === 0;
        if (w < 700 && (!hour || (w < 260 && m % 180))) continue;
        g.strokeStyle = pal.bar[hour ? 0 : m % 30 === 0 ? 1 : 2];
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, hour ? 2 : top);
        g.lineTo(x, floor);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(0, floor);
      this.counts.forEach((c, i) => g.lineTo((i / 288) * w, floor - (c / max) * (floor - top)));
      g.lineTo(w, floor);
      g.closePath();
      g.fillStyle = pal.area;
      g.fill();
      g.beginPath();
      this.counts.forEach((c, i) => {
        const y = floor - (c / max) * (floor - top);
        if (i) g.lineTo((i / 288) * w, y);
        else g.moveTo(0, y);
      });
      g.strokeStyle = pal.blue;
      g.lineWidth = 1.5;
      g.stroke();
      g.fillStyle = pal.muted;
      g.font = '500 12px "Barlow Semi Condensed",sans-serif';
      g.textBaseline = 'alphabetic';
      const every = w < 260 ? 6 : w < 800 ? 3 : 1;
      for (let i = 0; i <= 24; i += every) {
        g.textAlign = i === 0 ? 'left' : i === 24 ? 'right' : 'center';
        g.fillText(String(i), (i / 24) * w, hh - 3);
      }
    }
    const g = this.canvas.getContext('2d')!,
      x = (sec / 86400) * w;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.base, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = pal.now;
    g.fillRect(x - 1, 0, 2, hh - 14);
    g.beginPath();
    g.moveTo(x - 6, 0);
    g.lineTo(x + 6, 0);
    g.lineTo(x, 8);
    g.fill();
  }
}

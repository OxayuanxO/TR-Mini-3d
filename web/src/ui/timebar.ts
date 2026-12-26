// The bottom rail: one calendar day drawn like the time axis of a working diagram, with the number of trains running.
import { pal } from '../core/theme.ts';
import { h } from '../core/dom.ts';
import { Clock, dateOf, longDate, msOf, secOf, shift, shortDate } from '../core/clock.ts';
import type { Data } from '../core/data.ts';
import { hms } from '../../../shared/model/engine.ts';

export class TimeBar {
  el: HTMLElement;
  private canvas = h('canvas');
  private range = h('input', { type: 'range', min: '0', max: '86370', step: '30', 'aria-label': '時刻' });
  private time = h('output.clock-time');
  private date = h('input', { type: 'date', 'aria-label': '日期' });
  private day = h('span.clock-day');
  private play = h('button.play', { type: 'button' });
  private speeds: HTMLButtonElement[];
  private nowBtn: HTMLButtonElement;
  private counts: number[] = [];
  private countDate = '';
  private size = '';
  constructor(
    private clock: Clock,
    private data: Data,
  ) {
    const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    this.date.min = iso(data.dates[0]);
    this.date.max = iso(data.dates.at(-1)!);
    this.date.addEventListener('change', () => {
      const d = this.date.value.replaceAll('-', '');
      if (data.has(d)) clock.set(msOf(d, clock.sec));
      else this.date.value = iso(clock.date);
    });
    this.range.addEventListener('input', () => clock.set(msOf(clock.date, +this.range.value)));
    this.play.addEventListener('click', () => clock.toggle());
    this.speeds = [1, 10, 60, 300].map((s) =>
      h('button', { type: 'button', title: `${s} 倍速`, onclick: () => clock.setSpeed(s) }, `${s}×`),
    );
    this.nowBtn = h('button.now', { type: 'button', onclick: () => clock.now() }, '現在');
    const step = (n: number) =>
      h(
        'button.step',
        {
          type: 'button',
          title: n < 0 ? '前一天' : '後一天',
          'aria-label': n < 0 ? '前一天' : '後一天',
          onclick: () => {
            const d = shift(clock.date, n);
            if (data.has(d)) clock.set(msOf(d, clock.sec));
          },
        },
        n < 0 ? '‹' : '›',
      );
    this.el = h(
      'section.timebar',
      { 'aria-label': '時間' },
      h(
        'div.clock',
        {},
        this.play,
        h('div', {}, this.time, h('label.clock-date', {}, step(-1), this.day, this.date, step(1))),
      ),
      h('div.rail', {}, this.canvas, this.range),
      h('div.speed', { role: 'group', 'aria-label': '播放速度' }, ...this.speeds, this.nowBtn),
    );
  }
  update() {
    const { clock } = this,
      date = dateOf(clock.ms),
      sec = secOf(clock.ms);
    this.time.textContent = hms(Math.floor(sec), true);
    const label = innerWidth <= 760 ? shortDate(date) : longDate(date);
    if (this.day.textContent !== label) {
      this.day.textContent = label;
      this.date.value = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    }
    this.play.textContent = clock.playing ? '❚❚' : '▶';
    this.play.setAttribute('aria-label', clock.playing ? '暫停' : '播放');
    this.speeds.forEach((b, i) =>
      b.setAttribute('aria-pressed', String(clock.playing && [1, 10, 60, 300][i] === clock.speed)),
    );
    this.nowBtn.setAttribute('aria-pressed', String(clock.live));
    if (document.activeElement !== this.range || !this.range.matches(':active'))
      this.range.value = String(Math.floor(sec));
    this.paint(date, sec);
  }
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
  private paint(date: string, sec: number) {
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
        if (w < 700 && !hour) continue;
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
      const every = w < 420 ? 6 : w < 800 ? 3 : 1;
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

// The row with the time: what time the map shows, how fresh the delays are, and everything to move time with. Where there is no room for it all, the second part folds away.
import { h } from '../core/dom.ts';
import { Clock, dateOf, longDate, msOf, secOf, shift, shortDate } from '../core/clock.ts';
import type { Data } from '../core/data.ts';
import { hms } from '../../../shared/model/engine.ts';
import { isPhone } from '../core/frame.ts';
import { icon } from './icons.ts';
import { Rail } from './rail.ts';

const SPEEDS = [1, 10, 60, 300];
/** `on`: TRA is heard; `warn`: something is amiss that the reader should know of. */
export interface Fresh {
  text: string;
  /** The same where there is little room. */ short?: string;
  on: boolean;
  warn: boolean;
}
export class TimeBar {
  el: HTMLElement;
  private range = h('input', { type: 'range', min: '0', max: '86370', step: '30', 'aria-label': '時刻' });
  private rail: Rail;
  private time = h('output.clock-time');
  private date = h('input', { type: 'date', 'aria-label': '日期' });
  private day = h('span.clock-day');
  private play = h('button.play', { type: 'button' });
  private speeds: HTMLButtonElement[];
  private back: HTMLButtonElement;
  private adjust: HTMLButtonElement;
  private fresh: HTMLButtonElement;
  private words = h('span');
  private small = false;
  constructor(
    private clock: Clock,
    data: Data,
    private freshness: () => Fresh,
    state: () => void,
  ) {
    this.rail = new Rail(data, this.range);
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
    this.speeds = SPEEDS.map((s) =>
      h('button', { type: 'button', title: `${s} 倍速`, onclick: () => clock.setSpeed(s) }, `${s}×`),
    );
    this.back = h('button.to-now', { type: 'button', hidden: true, onclick: () => clock.now() }, '回到現在');
    this.fresh = h('button.freshness', { type: 'button', onclick: state }, h('i'), this.words);
    this.adjust = h(
      'button.adjust',
      { type: 'button', 'aria-expanded': 'false', onclick: () => this.open(!this.el.classList.contains('open')) },
      '調整時間',
    );
    const step = (n: number) => {
      const text = n < 0 ? '前一天' : '後一天';
      return h(
        'button.step',
        {
          type: 'button',
          title: text,
          'aria-label': text,
          onclick: () => {
            const d = shift(clock.date, n);
            if (data.has(d)) clock.set(msOf(d, clock.sec));
          },
        },
        n < 0 ? '‹' : '›',
      );
    };
    this.el = h(
      'section.timebar',
      { 'aria-label': '時間' },
      this.time,
      this.fresh,
      this.back,
      this.adjust,
      h(
        'div.time-more',
        {},
        this.play,
        h('div.clock-date', {}, step(-1), this.day, this.date, step(1)),
        h('div.rail', {}, this.rail.canvas, this.range),
        h('div.speed', { role: 'group', 'aria-label': '播放速度' }, ...this.speeds),
      ),
    );
    new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      if (w) this.el.classList.toggle('small', (this.small = w < 1000));
    }).observe(this.el);
  }
  open(on: boolean) {
    this.el.classList.toggle('open', on);
    this.adjust.setAttribute('aria-expanded', String(on));
    this.adjust.textContent = on ? '收合' : '調整時間';
    this.update();
  }
  /** Sunrise and sunset of the day shown, for the dark bands. */
  set daylight(f: () => { rise: number; set: number }) {
    this.rail.daylight = f;
  }
  update() {
    const { clock, small } = this,
      date = dateOf(clock.ms),
      sec = secOf(clock.ms),
      shut = small && !this.el.classList.contains('open');
    const put = (el: Element, text: string) => {
      if (el.textContent !== text) el.textContent = text;
    };
    put(this.time, hms(Math.floor(sec), !shut));
    const f = this.freshness(),
      away = small && !clock.live;
    // away from the present the day comes first, then what the trains go by; a phone has room for the short word only
    put(
      this.words,
      away
        ? isPhone()
          ? `${+date.slice(4, 6)}/${+date.slice(6)} ${f.short ?? f.text.split('，').at(-1)}`
          : `${shortDate(date)}${clock.playing ? (clock.speed > 1 ? ` ${clock.speed} 倍速` : '') : ' 暫停'} ${f.text.split('，').at(-1)}`
        : isPhone()
          ? f.text.split('，')[0]
          : f.text,
    );
    if (this.fresh.title !== f.text) this.fresh.title = f.text;
    this.fresh.classList.toggle('on', f.on);
    this.fresh.classList.toggle('warn', f.warn);
    this.back.hidden = clock.live;
    if (shut) return;
    const label = small || this.el.clientWidth < 1080 ? shortDate(date) : longDate(date);
    if (this.day.textContent !== label) {
      this.day.textContent = label;
      this.date.value = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    }
    const say = clock.playing ? '暫停' : '播放';
    if (this.play.title !== say) {
      this.play.title = say;
      this.play.setAttribute('aria-label', say);
      this.play.replaceChildren(icon(clock.playing ? 'pause' : 'play'));
    }
    this.speeds.forEach((b, i) => b.setAttribute('aria-pressed', String(clock.playing && SPEEDS[i] === clock.speed)));
    if (document.activeElement !== this.range || !this.range.matches(':active'))
      this.range.value = String(Math.floor(sec));
    this.rail.paint(date, sec);
  }
}

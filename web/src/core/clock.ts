// Simulated time. `ms` is an epoch value; service dates and seconds are always Taiwan time (UTC+8, no daylight saving).
import { nowMs } from './now.ts';
const TZ = 8 * 3600e3,
  DAY = 864e5;
const days = new Map<number, string>(); // asked for every train in every frame
export const dateOf = (ms: number) => {
  const n = Math.floor((ms + TZ) / DAY);
  let d = days.get(n);
  if (d === undefined) {
    if (days.size > 400) days.clear();
    days.set(n, (d = new Date(n * DAY).toISOString().slice(0, 10).replaceAll('-', '')));
  }
  return d;
};
export const secOf = (ms: number) => ((ms + TZ) % DAY) / 1000;
export const msOf = (date: string, sec: number) =>
  Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6, 8)) - TZ + sec * 1000;
const shifted = new Map<string, Map<number, string>>();
export const shift = (date: string, by: number) => {
  let m = shifted.get(date);
  if (!m) {
    if (shifted.size > 200) shifted.clear();
    shifted.set(date, (m = new Map()));
  }
  let d = m.get(by);
  if (d === undefined) m.set(by, (d = dateOf(msOf(date, 43200) + by * DAY)));
  return d;
};
export const longDate = (d: string) =>
  `${+d.slice(0, 4)}年${+d.slice(4, 6)}月${+d.slice(6, 8)}日（${'日一二三四五六'[new Date(msOf(d, 43200)).getUTCDay()]}）`;
export const shortDate = (d: string) =>
  `${+d.slice(4, 6)}/${+d.slice(6, 8)}（${'日一二三四五六'[new Date(msOf(d, 43200)).getUTCDay()]}）`;

export class Clock {
  ms = nowMs();
  speed = 1;
  playing = true;
  /** True while showing the present moment at normal speed; only then do live delays apply. */
  live = true;
  private last = performance.now();
  private subs: (() => void)[] = [];
  onJump(f: () => void) {
    this.subs.push(f);
  }
  tick(now: number) {
    const dt = Math.min(now - this.last, 1000);
    this.last = now;
    // The wall clock is read a few milliseconds sooner or later in each frame, and trains would advance by fits and starts. So time runs
    // on from picture to picture and only leans towards the wall clock.
    if (this.live) {
      const off = nowMs() - this.ms - dt;
      this.ms += dt + (Math.abs(off) > 250 ? off : off * Math.min(1, dt / 2000));
    } else if (this.playing) this.ms += dt * this.speed;
  }
  get date() {
    return dateOf(this.ms);
  }
  get sec() {
    return secOf(this.ms);
  }
  set(ms: number) {
    this.ms = ms;
    this.live = false;
    this.subs.forEach((f) => f());
  }
  now() {
    this.ms = nowMs();
    this.live = true;
    this.speed = 1;
    this.playing = true;
    this.subs.forEach((f) => f());
  }
  setSpeed(s: number) {
    if (s !== 1) this.live = false;
    this.speed = s;
    this.playing = true;
    this.subs.forEach((f) => f());
  }
  toggle() {
    if (this.live) {
      this.live = false;
      this.playing = false;
    } else this.playing = !this.playing;
    this.subs.forEach((f) => f());
  }
}

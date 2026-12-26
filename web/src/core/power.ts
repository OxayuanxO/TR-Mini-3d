// How much work the picture may cost. A phone has a small battery and no fan: it gets hot, dims its screen and then gets slow. A computer has neither trouble,
// so the two have rules of their own. On both, nothing is drawn again while nothing moves (micro.ts says when something does).
export type Power = 'auto' | 'save' | 'full';
/** A phone or tablet, by its pointer: a finger. */
export const handheld = matchMedia('(pointer: coarse)').matches;
const KEY = 'tra-power',
  SHARP = Math.min(devicePixelRatio || 1, 2);
let now: Power = 'auto';
try {
  const v = localStorage.getItem(KEY);
  if (v === 'save' || (v === 'full' && handheld)) now = v;
} catch {
  /* no storage: as it comes */
}
const heard: (() => void)[] = [];
export const power = () => now;
export function setPower(v: Power) {
  now = v;
  try {
    if (v === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, v);
  } catch {
    /* holds for this visit */
  }
  heard.forEach((f) => f());
}
export const onPower = (f: () => void) => {
  heard.push(f);
};
/** Milliseconds between two pictures while the camera moves along with a train (`along`) or stands still. Slightly less than meant, as pictures only come with the screen's own beat. */
export const pause = (along: boolean): number =>
  now === 'save' ? (handheld ? 45 : 30) : handheld ? (now === 'full' && along ? 10 : 30) : 10;
/** Pixels per point of the page. Inside a moving train a phone draws a little coarser: that is where it works hardest, and the least time to look closely. */
export const sharpness = (riding: boolean): number =>
  Math.min(SHARP, now === 'save' ? 1.25 : handheld && riding && now === 'auto' ? 1.5 : 2);
/** While nothing in view moves: often enough for lamps that blink. */
export const STILL = 160;
export const POWER_NOTE = handheld
  ? {
      auto: '自動：搭車與跟車每秒 30 張，沒有東西在動時少畫，手機比較不燙。',
      save: '省電：每秒 20 張，畫面也略粗，最不耗電。',
      full: '最流暢：搭車與跟車每秒 60 張，手機容易發燙。',
    }
  : {
      auto: '自動：動的時候跟著螢幕更新，沒有東西在動時少畫。',
      save: '省電：每秒 30 張，筆電用電池時可以選這個。',
      full: '',
    };
/** A computer has no need of the third: it already draws all it can. */
export const POWERS: [Power, string][] = handheld
  ? [
      ['auto', '自動'],
      ['save', '省電'],
      ['full', '最流暢'],
    ]
  : [
      ['auto', '自動'],
      ['save', '省電'],
    ];

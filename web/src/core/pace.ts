// How often a picture is drawn. A phone gets fewer than a computer (power.ts), and where nothing moves both get only as many as blinking lamps need.
import { ZOOM } from '../../../shared/config.ts';
import type { App } from './app.ts';
import { isPhone } from './frame.ts';
import { handheld, onPower, pause, power, sharpness, STILL } from './power.ts';

export class Pace {
  /** Something changed that must be seen at once. */
  dirty = true;
  /** The map is being moved along with a train, not by a hand. */
  steering = false;
  lastDraw = 0;
  lastUi = 0;
  /** Late tiles must appear even if the map thinks it is idle. */
  repaintUntil = 0;
  /** Milliseconds the next picture can wait. */
  gap = 0;
  /** The map's own wishes for a picture wait for ours. */
  capped = false;
  private app: App;
  private until: () => number;
  private frame: (now: number, rested: boolean) => void;
  private lastMs = 0;
  private halved = false;
  private ridden = 0;
  private slowSince = 0;
  private stirred = 0;
  private hand = 0;
  private mine = false;
  private nap: ReturnType<typeof setTimeout> | undefined;
  private sharpFor = '';
  /** `until`: when the camera's flight ends. */
  constructor(app: App, until: () => number, frame: Pace['frame']) {
    this.app = app;
    this.until = until;
    this.frame = frame;
    const { map } = app;
    // While its names fade in and out the map asks for a picture on every beat of the screen. Riding along, ours come steadily anyway, and carry that with them.
    const paint = map.triggerRepaint.bind(map);
    map.triggerRepaint = () => {
      if (this.mine || !this.capped) paint();
    };
    map.on('sourcedata', () => {
      this.repaintUntil = performance.now() + 1500;
    });
    map.on('move', () => {
      if (this.steering) return;
      this.dirty = true;
      this.wake();
    });
    map.on('resize', () => {
      this.dirty = true;
    });
    void document.fonts.ready.then(() => {
      this.dirty = true;
    });
    onPower(() => {
      this.halved = false;
      this.dirty = true;
    });
    for (const t of ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const)
      addEventListener(
        t,
        (e) => {
          if (t === 'pointermove' && !(e as PointerEvent).buttons) return;
          this.hand = performance.now();
          this.wake();
        },
        { capture: true, passive: true },
      );
  }
  /** Works out `gap`. A phone that was told to give all it has, and cannot draw sixty a second, draws an even thirty: forty with stumbles look worse. */
  rest(now: number) {
    this.capped = false;
    const { micro, clock, map } = this.app,
      riding = this.app.riding(),
      along = riding || (this.app.follow && !!this.app.selected),
      still = clock.ms === this.lastMs;
    if (!along) {
      this.ridden = 0;
      this.halved = false;
    } else {
      this.ridden ||= now;
      if (!handheld || this.halved || (micro?.pace ?? 0) < 19.5 || now - this.ridden < 2500) this.slowSince = 0;
      else {
        this.slowSince ||= now;
        if (now - this.slowSince > 2000) this.halved = true;
      }
    }
    // the diagram covers the whole map of a phone
    if ((still && !riding) || (this.app.diagram.open && isPhone())) return (this.gap = 1000);
    const zoom = map.getZoom();
    if (micro?.lively || micro?.busy) this.stirred = now;
    if (micro && zoom >= ZOOM.near && now - Math.max(this.stirred, this.hand) > 1200) return (this.gap = STILL);
    if (along) {
      const ms = now - this.hand < 400 ? 10 : this.halved ? 30 : pause(true); // looking around with a finger stays smooth
      this.capped = ms >= 30 && now - this.hand > 1500 && now > this.until() && !micro?.busy;
      return (this.gap = ms);
    }
    const mpp = (40075016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** zoom);
    return (this.gap = Math.max(pause(false), Math.min(500, (250 * mpp) / (33 * clock.speed))));
  }
  /** Draws, and remembers which moment was drawn. */
  draw(now: number, f: () => void) {
    this.dirty = false;
    this.lastDraw = now;
    this.mine = true;
    try {
      f();
    } finally {
      this.mine = false;
      this.lastMs = this.app.clock.ms;
    }
  }
  /** Between two pictures that lie far apart the page sleeps, instead of asking sixty times a second whether it is time. A hand on the screen wakes it. */
  next() {
    const now = performance.now(),
      { micro, control } = this.app,
      left = Math.min(this.lastDraw + this.gap, this.lastUi + 200) - now;
    if (
      left < 45 ||
      this.dirty ||
      now < this.until() ||
      now < control.fadeUntil ||
      now < this.repaintUntil ||
      now - this.hand < 1500 ||
      micro?.busy ||
      micro?.stale ||
      micro?.pressing
    )
      requestAnimationFrame((t) => this.frame(t, false));
    else this.nap = setTimeout(this.rise, left - 12);
  }
  private rise = () => {
    this.nap = undefined;
    requestAnimationFrame((t) => this.frame(t, true));
  };
  wake() {
    if (this.nap === undefined) return;
    clearTimeout(this.nap);
    this.rise();
  }
  /** Fewer dots to paint where the device or its owner asks for it. */
  sharp() {
    const { micro, map } = this.app,
      riding = this.app.riding(),
      k = `${power()}${riding}${!!micro}`;
    if (k === this.sharpFor) return;
    this.sharpFor = k;
    const to = sharpness(riding);
    if (micro) micro.finer(to);
    else if (map.getPixelRatio() !== to) map.setPixelRatio(to);
  }
}

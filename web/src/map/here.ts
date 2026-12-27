// The blue dot: where the person looking at the map is. The browser is asked only after the button is pressed, and what it
// answers stays in this tab: it is not stored, not sent, and not written into the address while the map follows it.
import { put } from './map.ts';
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { away, facing, metres, ring, swing, zoomFor, type LngLat } from '../../../shared/here.ts';

/** Marks the camera moves made here, so that all others can be told from them. */
const MINE = { here: true };
const NEAR = 15.5,
  FLY = 1100,
  LOST = 5000,
  ABROAD = 300_000;
interface Moved {
  here?: boolean;
  originalEvent?: Event;
  0?: unknown;
}
type Compass = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
const NS = 'http://www.w3.org/2000/svg';
export const svg = (cls: string, box: string, inner: string) => {
  const e = document.createElementNS(NS, 'svg');
  e.setAttribute('viewBox', box);
  e.setAttribute('class', cls);
  e.setAttribute('aria-hidden', 'true');
  e.innerHTML = inner;
  return e as unknown as Node;
};

export class Here {
  /** The map keeps the dot in the middle. */
  follow = false;
  private app: App;
  private padding: () => Required<{ top: number; right: number; bottom: number; left: number }>;
  private on = false;
  private watch: number | null = null;
  private giveUp: ReturnType<typeof setTimeout> | undefined;
  /** The last reading, and where the dot is drawn: it glides from one reading to the next. */
  private fix: { p: LngLat; m: number; ms: number } | null = null;
  private at: LngLat | null = null;
  private glide = 0;
  private stale = false;
  private course: number | null = null;
  private compass: number | null = null;
  private shown = [NaN, NaN];
  /** The zoom is still ours to choose: nobody has touched the map since it came here. */
  private free = false;
  private flyUntil = 0;
  /** Where the dot was when the map began to move. */ private was: LngLat | null = null;
  private inked = 0;
  private beam = h(
    'div.me-beam',
    {},
    svg(
      '',
      '-50 -50 100 100',
      '<defs><radialGradient id="me-beam" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="50"><stop offset=".2" stop-color="#1580ff" stop-opacity=".75"/><stop offset="1" stop-color="#1580ff" stop-opacity="0"/></radialGradient></defs><path d="M0 0 25 -43.3A50 50 0 0 0 -25 -43.3Z" fill="url(#me-beam)"/>',
    ),
  );
  private dot = h(
    'div.me-dot',
    { role: 'img', 'aria-label': '你的位置' },
    h('i.me-pulse', {}),
    this.beam,
    h('i.me-core', {}),
  );
  /** Lies over the map and lets every tap through. */
  el = h('div.me', { hidden: true }, this.dot);
  button = h(
    'button.key.locate',
    { type: 'button', onclick: () => this.press() },
    svg(
      '',
      '0 0 24 24',
      '<path d="M12 1.8v4M12 18.2v4M1.8 12h4M18.2 12h4"/><circle cx="12" cy="12" r="6.4"/><circle class="mid" cx="12" cy="12" r="3"/>',
    ),
  );

  constructor(app: App, padding: Here['padding']) {
    this.app = app;
    this.padding = padding;
    const { map } = app;
    map.on('move', () => this.draw());
    map.on('resize', () => this.draw());
    map.on('load', () => this.area());
    map.on('dragstart', (e) => {
      const t = (e as Moved).originalEvent as TouchEvent | undefined;
      if (!t?.touches || t.touches.length < 2) this.release();
    });
    map.on('movestart', (e) => {
      if ((e as Moved).originalEvent) this.free = false;
      this.was = this.at;
    });
    map.on('moveend', (e) => {
      const { here, originalEvent: by, 0: size } = e as Moved;
      if (!this.follow || here || size) return;
      if (by instanceof KeyboardEvent && by.key.startsWith('Arrow') && !by.shiftKey) return this.release();
      const box = map.getContainer(),
        gone = Math.min(this.off(), this.was ? this.off(this.was) : Infinity);
      /* a reading may have come in meanwhile */ if (gone > (by ? Math.min(box.clientWidth, box.clientHeight) / 4 : 12))
        this.release(); // a zoom beside the dot is put right, a flight elsewhere is not
    });
    document.addEventListener('visibilitychange', () => {
      if (this.on) {
        if (document.hidden) this.deaf();
        else this.listen();
      }
    });
    this.show();
  }
  /** Off, then here, then back here after looking elsewhere, then off again. */
  private press() {
    if (!this.on) this.start();
    else if (this.fix && !this.follow) this.go();
    else this.stop();
  }
  private start() {
    if (!isSecureContext) {
      this.app.toast('瀏覽器只在 https 網址提供位置');
      return;
    }
    if (!navigator.geolocation) {
      this.app.toast('這個瀏覽器不提供位置');
      return;
    }
    this.on = true;
    this.listen();
    this.show();
    // an iPhone asks separately before it tells which way it points, and only from a tap
    const ask = (
      globalThis.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined
    )?.requestPermission;
    if (ask)
      ask.call(DeviceOrientationEvent).then(
        () => {
          if (this.on && !document.hidden) this.feel();
        },
        () => {
          /* no beam then */
        },
      );
  }
  private stop(say?: string) {
    this.deaf();
    this.on = this.follow = this.stale = false;
    this.fix = this.at = null;
    this.course = this.compass = null;
    cancelAnimationFrame(this.glide);
    this.area();
    this.show();
    if (say) this.app.toast(say, 6000);
  }
  private listen() {
    this.deaf();
    this.watch = navigator.geolocation.watchPosition(
      (p) => this.got(p),
      (e) => this.failed(e),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 3000 },
    );
    this.feel();
  }
  private feel() {
    for (const t of ['deviceorientationabsolute', 'deviceorientation'])
      addEventListener(t, this.turned as EventListener);
  }
  private deaf() {
    if (this.watch !== null) navigator.geolocation.clearWatch(this.watch);
    this.watch = null;
    clearTimeout(this.giveUp);
    this.giveUp = undefined;
    for (const t of ['deviceorientationabsolute', 'deviceorientation'])
      removeEventListener(t, this.turned as EventListener);
  }

  private got({ coords: c }: GeolocationPosition) {
    if (!this.on) return;
    clearTimeout(this.giveUp);
    this.giveUp = undefined;
    const p: LngLat = [c.longitude, c.latitude],
      now = performance.now(),
      last = this.fix;
    this.fix = { p, m: Math.max(1, c.accuracy), ms: now };
    this.stale = false;
    this.course = c.heading !== null && Number.isFinite(c.heading) && (c.speed ?? 0) > 1.5 ? c.heading : null;
    const from = this.at,
      still = !last || !from || metres(from, p) > 1500 || matchMedia('(prefers-reduced-motion: reduce)').matches,
      ms = still ? 0 : Math.max(250, Math.min(1000, now - last.ms));
    cancelAnimationFrame(this.glide);
    this.inked = 0;
    const step = (t: number) => {
      const f = ms ? Math.min(1, (t - now) / ms) : 1;
      this.at =
        f < 1 && from ? [from[0] + (p[0] - from[0]) * Math.max(0, f), from[1] + (p[1] - from[1]) * Math.max(0, f)] : p;
      if (f === 1 || t - this.inked > 90) {
        this.inked = t;
        this.area();
      }
      this.draw();
      if (f < 1) this.glide = requestAnimationFrame(step);
    };
    step(now);
    if (!last) this.greet();
    else this.track(ms);
    this.show();
  }
  private failed(e: GeolocationPositionError) {
    if (!this.on) return;
    if (e.code === 1) this.stop('瀏覽器沒有開放位置。請在這個網站的權限設定裡允許「位置」，再按一次。');
    else if (this.fix) {
      if (e.code === 2 || performance.now() - this.fix.ms > 60_000) {
        this.stale = true;
        this.show();
      }
    } // the last known place stays, in grey; some browsers also report a wait while nobody moves
    else if (e.code === 3) this.stop('找不到你的位置。請確認裝置的定位服務有開，或到收訊好的地方再試。');
    else
      this.giveUp ??= setTimeout(() => this.stop('這台裝置沒有提供位置。請確認裝置的定位服務有開，再按一次。'), LOST); // phones say this now and then while they are still looking
  }
  /** Direction from the phone's compass. */
  private turned = (e: Compass) => {
    const turn = screen.orientation?.angle ?? 0,
      apple = e.webkitCompassHeading;
    let to: number | null = null;
    if (typeof apple === 'number' && (e.webkitCompassAccuracy ?? 0) >= 0) to = (apple + turn) % 360;
    else if (
      (e.absolute || e.type === 'deviceorientationabsolute') &&
      e.alpha !== null &&
      e.beta !== null &&
      e.gamma !== null
    )
      to = facing(e.alpha, e.beta, e.gamma, turn);
    if (to === null) return;
    this.compass = this.compass === null ? to : (this.compass + swing(this.compass, to) * 0.2 + 360) % 360;
    this.aim();
  };

  /** The first reading: say how good it is and what is near, and go there. */
  private greet() {
    const { p, m } = this.fix!,
      near = this.app.data.net.data.stations
        .filter((s) => !s.signal)
        .map((s) => ({ s, d: metres(s.p, p) }))
        .reduce((a, b) => (b.d < a.d ? b : a)),
      err = `位置誤差約 ${away(m)}`;
    if (near.d > ABROAD) {
      this.app.toast(`你離臺鐵路線約 ${away(near.d)}，地圖先留在原處。再按一次會移過去。`, 6000);
      return;
    }
    this.app.toast(
      near.d < Math.max(200, m) && m < 500
        ? `你在${near.s.n}站附近，${err}`
        : near.d < 60_000
          ? `最近的是${near.s.n}站，約 ${away(near.d)}。${err}`
          : `附近沒有臺鐵車站。${err}`,
      5000,
    );
    this.go();
  }
  /** As close as the reading is good for: the circle it may be out by has to fit on the screen. */
  private zoom() {
    const { p, m } = this.fix!,
      box = this.app.map.getContainer(),
      pad = this.padding();
    return Math.max(
      8,
      Math.min(
        zoomFor(m, p[1], Math.min(box.clientWidth - pad.left, box.clientHeight - pad.bottom) * 0.36),
        Math.max(this.app.map.getZoom(), NEAR),
      ),
    );
  }
  private go() {
    if (!this.fix) return;
    this.app.follow = false;
    this.follow = this.free = true;
    this.flyUntil = performance.now() + FLY;
    this.app.map.flyTo({ center: this.fix.p, zoom: this.zoom(), padding: this.padding(), duration: FLY }, MINE);
    const pulse = this.dot.querySelector<HTMLElement>('.me-pulse')!;
    pulse.replaceWith(pulse.cloneNode());
    this.show();
  }
  /** Keeps up with a new reading, unless a hand is on the map. */
  private track(ms: number) {
    const { map } = this.app;
    if (!this.follow || !this.fix || performance.now() < this.flyUntil) return;
    if (map.isMoving() && !this.easing) return;
    if (this.free && this.zoom() - map.getZoom() > 0.7) {
      this.go();
      return;
    } // the first reading was rough, this one is better
    if (this.off(this.fix.p) >= 3) this.ease(this.fix.p, ms, (t) => t);
  }
  private easing = false;
  private ease(center: LngLat, duration: number, easing?: (t: number) => number) {
    const { map } = this.app;
    map.easeTo({ center, padding: this.padding(), duration, ...(easing ? { easing } : {}) }, MINE);
    this.easing = map.isMoving();
    if (this.easing)
      map.once('moveend', () => {
        this.easing = false;
      });
  }
  /** A few times a second: back to the middle after a zoom, or when a panel has opened over the dot. */
  tick() {
    const { map } = this.app;
    if (!this.follow || !this.at || map.isMoving() || performance.now() < this.flyUntil) return;
    const want = this.padding(),
      has = map.getPadding();
    if (this.off() > 3 || Math.abs(want.left - has.left!) + Math.abs(want.bottom - has.bottom!) > 2)
      this.ease(this.at, 450);
  }
  /** Something else steers the map now; the dot stays. */
  release() {
    if (this.follow) {
      this.follow = false;
      this.show();
    }
  }
  /** How far the dot is from the middle of the map, in pixels on the ground. */
  private off(p = this.at!) {
    const { x, y } = this.offset(p);
    return Math.hypot(x, y);
  }
  private offset(p: LngLat) {
    const { map } = this.app,
      c = map.getCenter(),
      world = 512 * 2 ** map.getZoom(),
      y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
    return { x: ((p[0] - c.lng) / 360) * world, y: (y(p[1]) - y(c.lat)) * world };
  }

  private area() {
    put(
      this.app.map,
      'here',
      this.at && this.fix
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(this.at, this.fix.m)] } }]
        : [],
    );
  }
  private draw() {
    if (!this.at) return;
    const { map } = this.app,
      s = map.project(this.at),
      box = map.getContainer(),
      { x, y } = this.offset(this.at),
      b = (map.getBearing() * Math.PI) / 180,
      tilt = Math.sin((map.getPitch() * Math.PI) / 180),
      eye = box.clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360);
    // on a tilted map a place behind the viewer would be drawn mirrored in the sky
    const seen =
      (x * Math.sin(b) + y * Math.cos(b)) * tilt + eye > eye * 0.05 &&
      s.x > -60 &&
      s.y > -60 &&
      s.x < box.clientWidth + 60 &&
      s.y < box.clientHeight + 60;
    this.dot.hidden = !seen;
    if (!seen) return;
    this.dot.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    this.aim();
  }
  private aim() {
    const to = this.stale ? null : (this.compass ?? this.course);
    this.beam.hidden = to === null;
    if (to === null) return;
    const { map } = this.app,
      turn = (to - map.getBearing() + 720) % 360,
      pitch = map.getPitch();
    if (Math.abs(turn - this.shown[0]) < 0.5 && Math.abs(pitch - this.shown[1]) < 0.5) return;
    this.shown = [turn, pitch];
    this.beam.style.transform = `rotateX(${pitch.toFixed(1)}deg) rotateZ(${turn.toFixed(1)}deg)`;
  }
  private show() {
    const state = !this.on ? 'off' : !this.fix ? 'wait' : this.stale ? 'stale' : this.follow ? 'follow' : 'shown',
      text = {
        off: '顯示我的位置',
        wait: '正在找你的位置，按一下取消',
        stale: this.follow ? '收不到新的位置，按一下關閉' : '回到最後收到的位置',
        follow: '關閉我的位置',
        shown: '回到我的位置',
      }[state];
    this.button.dataset.state = state;
    this.button.title = text;
    this.button.setAttribute('aria-label', text);
    this.button.setAttribute('aria-pressed', String(this.on));
    this.el.hidden = !this.fix;
    this.el.classList.toggle('stale', this.stale);
    this.draw();
    if (this.stale) this.aim();
  }
}

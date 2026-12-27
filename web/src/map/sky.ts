// Day and night on the map, by the time on the time bar: ground, sky, and the light the 3D view is drawn in.
import type { App } from '../core/app.ts';
import { paintGround } from './map.ts';
import { msOf } from '../core/clock.ts';
import { dark, mixColor, onTheme, setScene } from '../core/theme.ts';
import { glow, nightness, riseSet, sun } from '../../../shared/sun.ts';

/** `night` 0 to 1 for the light of the scene, `low` for the colour of a low sun, `dim` for the dark theme by day. */
export interface Light {
  alt: number;
  az: number;
  night: number;
  low: number;
  dim: number;
}
const KEY = 'tra-daylight',
  STEPS = 40;
export class Sky {
  now: Light = { alt: 60, az: 180, night: 0, low: 0, dim: 1 };
  /** Follow the time bar. Off: the map keeps the colours of the theme. */
  follow = localStorage.getItem(KEY) !== 'off';
  private app: App;
  private key = '';
  private times = { key: '', rise: 0, set: 0 };
  private heard: ((l: Light) => void)[] = [];
  constructor(app: App) {
    this.app = app;
    onTheme(() => {
      this.key = '';
      this.update();
    });
    app.map.on('load', () => {
      this.key = '';
      this.update();
    });
  }
  onchange(f: (l: Light) => void) {
    this.heard.push(f);
    f(this.now);
  }
  setFollow(on: boolean) {
    this.follow = on;
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'off');
    this.key = '';
    this.update();
  }
  /** Sunrise and sunset of the day on the clock, where the map is looking. */
  today(): { rise: number; set: number } {
    const { lat, lng } = this.app.map.getCenter(),
      date = this.app.clock.date,
      key = `${date}${lat.toFixed(0)}${lng.toFixed(0)}`;
    if (this.times.key !== key) this.times = { key, ...riseSet(msOf(date, 0), Math.round(lat), Math.round(lng)) };
    return this.times;
  }
  /** Works out the light for this moment; true when it changed enough to be drawn again. */
  update(): boolean {
    const { app } = this,
      { lat, lng } = app.map.getCenter(),
      at = sun(app.clock.ms, lat, lng),
      d = dark(),
      night = this.follow ? nightness(at.alt) : d ? 1 : 0,
      low = this.follow ? glow(at.alt) : 0;
    const key = `${d}|${this.follow}|${Math.round(night * STEPS)}|${Math.round(low * STEPS)}|${this.follow ? Math.round(at.az / 3) : ''}`;
    if (key === this.key || !app.map.getSource('spot')) return false;
    this.key = key;
    this.now = { ...at, night, low, dim: d ? 0.86 : 1 };
    setScene(night > 0.5);
    const ground = d ? 1 : night;
    paintGround(app.map, ground, d ? low * 0.4 : low);
    // the upper sky, the horizon, and the haze between it and the ground
    const top = mixColor(mixColor(d ? '#42617a' : '#8dbde0', '#08111d', night), '#5a6f9c', low * 0.6),
      rim = mixColor(mixColor(d ? '#7f959f' : '#e6f0f2', '#1b2d39', night), '#f5ac74', low * 0.85);
    app.map.setSky({
      'sky-color': top,
      'horizon-color': rim,
      'fog-color': mixColor('#eaf0ef', '#0f1a1f', ground),
      'sky-horizon-blend': 0.75,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.85,
      'atmosphere-blend': 0,
    });
    app.map.setLight({
      anchor: 'map',
      position: [1.5, this.follow ? at.az : 215, 90 - Math.max(24, Math.min(66, this.follow ? at.alt : 50))],
      color: mixColor('#ffffff', '#ffd9b8', low * 0.7),
      intensity: 0.3 - 0.12 * ground,
    });
    for (const f of this.heard) f(this.now);
    return true;
  }
}

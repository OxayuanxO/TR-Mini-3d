// Light and dark themes. CSS takes its colours from variables (ui/css/tokens.css); canvases and the map take them from here.
// Dark is its own set of steps, not an inverted light theme. Train colours were checked against the dark map for contrast
// (all at least 5:1) and for telling them apart, also with colour blindness; each kind also keeps its own icon and line dash.
import { KINDS } from './data.ts';

export type Choice = 'auto' | 'light' | 'dark';
const LIGHT = {
  paper: '#eaf0ef',
  sheet: '#f8fbfa',
  ink: '#14242c',
  ink2: '#2c4049',
  label: '#3c5059',
  muted: '#4c5f67',
  off: '#7d9097',
  ghost: '#6b7c84',
  now: '#b4122f',
  blue: '#1c63ad',
  man: '#0b7a55',
  est: '#c89b3c',
  rules: ['#9fb3b8', '#bccbcd', '#d5e0e0', '#e8eeee'],
  stops: ['#b4c4c7', '#e1e9e9'],
  bar: ['#9fb3b8', '#c6d3d5', '#dde6e6'],
  area: 'rgba(28,99,173,.16)',
  night: 'rgba(34,52,78,.17)',
  halo: 'rgba(234,240,239,.95)',
  numHalo: 'rgba(255,255,255,.92)',
  plate: 'rgba(248,251,250,.95)',
  plateDim: 'rgba(248,251,250,.85)',
  plateTrack: 'rgba(234,240,239,.9)',
  edge: '#93a6ac',
  dot: '#fff',
  dotRing: '#52666f',
  onKind: '#fff',
  spriteEdge: '#fff',
  map: {
    paper: '#ebf0ec',
    wood: '#cfe0cd',
    grass: '#dcebd3',
    farm: '#e6eedb',
    sand: '#efe9d8',
    town: '#e8ebea',
    shade: '#7f9a92',
    water: '#c3dbe6',
    road: '#fbfcfb',
    building: '#d9e0df',
    county: '#b9c6ca',
    rail: '#52666f',
  },
  kinds: Object.fromEntries(KINDS.map((k) => [k.id, k.paint])) as Record<string, string>,
  light: 1,
};
type Palette = typeof LIGHT;
const DARK: Palette = {
  paper: '#0f1a1f',
  sheet: '#16242b',
  ink: '#dce7e9',
  ink2: '#c3d2d6',
  label: '#aebfc5',
  muted: '#98abb2',
  off: '#6e8189',
  ghost: '#7d9097',
  now: '#ff7b8c',
  blue: '#7fb2ea',
  man: '#5cc79c',
  est: '#d9a94a',
  rules: ['#40565e', '#31454d', '#26383f', '#1d2d33'],
  stops: ['#3a4f57', '#203138'],
  bar: ['#4a5f67', '#33464e', '#263840'],
  area: 'rgba(127,178,234,.18)',
  night: 'rgba(0,0,0,.36)',
  halo: 'rgba(15,26,31,.92)',
  numHalo: 'rgba(15,26,31,.88)',
  plate: 'rgba(22,36,43,.95)',
  plateDim: 'rgba(22,36,43,.85)',
  plateTrack: 'rgba(15,26,31,.9)',
  edge: '#4d636c',
  dot: '#16242b',
  dotRing: '#9fb3b8',
  onKind: '#0f1a1f',
  spriteEdge: '#0f1a1f',
  map: {
    paper: '#0f1a1f',
    wood: '#13251f',
    grass: '#14261f',
    farm: '#13211f',
    sand: '#1b2424',
    town: '#121f24',
    shade: '#02080b',
    water: '#0a2938',
    road: '#22343b',
    building: '#1c2c32',
    county: '#3a4e56',
    rail: '#8ea3ab',
  },
  kinds: {
    emu3000: '#ee5a70',
    tilting: '#e3aaf8',
    tzechiang: '#ffb15e',
    chukuang: '#a9852c',
    fastlocal: '#5ddcae',
    local: '#4a8be4',
    other: '#95a5ad',
  },
  light: 0.8,
};
const KEY = 'tra-theme',
  media = matchMedia('(prefers-color-scheme: dark)'),
  heard: ((dark: boolean) => void)[] = [];
/** The colours canvases draw with right now. */
export let pal: Palette = LIGHT;
export const choice = (): Choice => {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'auto';
};
export const dark = () => pal === DARK;
/** The colours for what is drawn on the map: dark in the dark theme, and in the light one once it is night there. */
export let scene: Palette = LIGHT;
let nightOut = false;
export const isNight = () => nightOut;
/** Tells the map's canvas whether it is night on the map (sky.ts works that out). */
export function setScene(night: boolean) {
  nightOut = night;
  const next = pal === DARK || night ? DARK : LIGHT;
  document.documentElement.dataset.scene = next === DARK ? 'dark' : 'light';
  if (next === scene) return false;
  scene = next;
  return true;
}
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mixColor = (a: string, b: string, t: number) => {
  const x = hex(a),
    y = hex(b);
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i] - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};
/** Ground colours between day (0) and night (1). */
export const ground = (t: number, low = 0): Palette['map'] =>
  Object.fromEntries(
    Object.entries(LIGHT.map).map(([k, v]) => [
      k,
      mixColor(mixColor(v, DARK.map[k as keyof Palette['map']], t), '#e8a070', low * 0.14 * (1 - t * 0.6)),
    ]),
  ) as Palette['map'];
export function applyTheme() {
  const d = choice() === 'dark' || (choice() === 'auto' && media.matches);
  pal = d ? DARK : LIGHT;
  document.documentElement.dataset.theme = d ? 'dark' : 'light';
  for (const k of KINDS) {
    k.color = pal.kinds[k.id] ?? k.paint;
    document.documentElement.style.setProperty(`--k-${k.id}`, k.color);
  }
  let meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = pal.paper;
  setScene(nightOut);
  for (const f of heard) f(d);
}
export const onTheme = (f: (dark: boolean) => void) => {
  heard.push(f);
};
export function setTheme(c: Choice) {
  if (c === 'auto') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, c);
  applyTheme();
}
media.addEventListener('change', () => {
  if (choice() === 'auto') applyTheme();
});

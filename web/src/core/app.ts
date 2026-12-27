// Shared application state handed to every panel and view.
import type { Map as MapLibre } from 'maplibre-gl';
import type { Clock } from './clock.ts';
import type { Active, Data, Kind, Run } from './data.ts';
import type { LiveState } from '../live/live.ts';
import type { Micro } from '../scene/micro.ts';
import type { LiveControl } from '../live/control.ts';
import type { Departures } from './departures.ts';
import type { Relief } from '../map/relief.ts';
import type { Sky } from '../map/sky.ts';
import type { Crossing } from '../../../shared/crossing.ts';
import type { Edge } from '../scene/station/panel.ts';
import type { Diagram } from '../ui/diagram.ts';

export interface App {
  data: Data;
  clock: Clock;
  map: MapLibre;
  liveState: LiveState | null;
  micro: Micro | null;
  /** What the displays on the platforms show; there with the 3D view. */
  due: Departures | null;
  /** Decides when to ask for live data; knows the current notices and which trains they stop. */
  control: LiveControl;
  /** Day and night on the map. */
  sky: Sky;
  /** Hills and houses of the base map. */
  relief: Relief;
  /** 運行圖. */
  diagram: Diagram;
  /** Old timetable drawn half transparent beside the current one; only valid while the clock shows `date`. */
  ghost: { date: string; runs: Run[] } | null;
  selected: string | null;
  follow: boolean;
  hidden: Set<Kind>;
  /** The trains on the map right now. */
  active(): Active[];
  /** `near` follows the train from close by, at its front. */
  selectRun(r: Run | null, opts?: { fly?: boolean; near?: boolean; panel?: boolean }): void;
  selectStation(code: string, opts?: { fly?: boolean }): void;
  /** Opens the page of a level crossing: when it closes next, and for which trains. */
  selectCrossing(c: Crossing): void;
  /** Opens the page of a platform, with its display for the trains of one track. */
  selectPlatform(e: Edge, /** Keeps this place out from under the panel. */ at?: [number, number]): void;
  /** A point of the screen where a tap opens a platform of this station; null when none is in the picture. */
  platformSpot(code: string): { x: number; y: number } | null;
  open(
    title: string | (Node | string)[],
    body: HTMLElement,
    /** `keys` stand at the head of the page, before the one that closes it. */
    opts?: { id?: string; onclose?: () => void; tick?: () => void; keys?: Node[] },
  ): void;
  close(): void;
  /** While a station is being chosen in a form, a tap on the map answers it. */
  pick: ((code: string) => void) | null;
  /** While 拍車助手 is open, a tap on the map away from trains moves its place; false when no line is near. */
  spot: ((at: [number, number], station?: string) => boolean) | null;
  /** Draws a journey on the national map; null clears it. `fit` also brings it into view. */
  route(legs: { run: Run; i: number; j: number }[] | null, fit?: boolean): void;
  /** Brings all of these points into the part of the map that no panel covers. */
  frame(pts: [number, number][]): void;
  /** Rides in the cab of a train. */
  ride(r: Run): void;
  /** Whether one is riding inside a train, and getting off again. */
  riding(): boolean;
  leave(): void;
  /** Id of the panel on show, '' without one. */
  showing(): string;
  /** The whole island, seen from above. */
  overview(): void;
  /** Shows a newcomer around, step by step; `more`: the second part, about stations and tracks. */
  tour(more?: boolean): void;
  /** Brings the whole way of the selected train into view. */
  showCourse(): void;
  /** On a phone: how much of the screen the panel takes. 0 low, 1 half, 2 nearly all. */
  sheet(level: 0 | 1 | 2): void;
  /** Opens the vehicle gallery, which is loaded on demand. */
  gallery(id?: string): void;
  toast(text: string, ms?: number): void;
  /** Moves the camera and lets it arrive before anything else steers it. */
  fly(to: { center: [number, number]; zoom: number; pitch?: number; bearing?: number }): void;
  /** Seconds a train is running late right now; 0 whenever live data does not apply. */
  delayOf(r: Run): number;
  name(code: string): string;
}
const BASIS = { official: '官方', estimate: '推估', manual: '手動校正' };
export const basis = (kind: 'official' | 'estimate' | 'manual') => {
  const el = document.createElement('span');
  el.className = `basis ${kind}`;
  el.textContent = BASIS[kind];
  return el;
};

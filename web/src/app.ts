// Shared application state handed to every panel and view.
import type { Map as MapLibre } from 'maplibre-gl';
import type { Clock } from './clock.ts';
import type { Data, Kind, Run } from './data.ts';
import type { LiveSource, LiveState } from './live.ts';
import type { Micro } from './micro.ts';
import type { LiveControl } from './livepanel.ts';

export interface App {
  data: Data; clock: Clock; map: MapLibre; live: LiveSource; liveState: LiveState | null;
  micro: Micro | null;
  /** Decides when to ask for live data; knows the current notices and which trains they stop. */
  control: LiveControl;
  /** Old timetable drawn half transparent beside the current one; only valid while the clock shows `date`. */
  ghost: { date: string; runs: Run[] } | null;
  selected: string | null; follow: boolean; hidden: Set<Kind>;
  selectRun(r: Run | null, opts?: { fly?: boolean; panel?: boolean }): void;
  selectStation(code: string, opts?: { fly?: boolean }): void;
  open(title: string, body: HTMLElement, opts?: { wide?: boolean; id?: string; onclose?: () => void; tick?: () => void }): void;
  close(): void;
  toast(text: string): void;
  /** Moves the camera and lets it arrive before anything else steers it. */
  fly(to: { center: [number, number]; zoom: number; pitch?: number }): void;
  /** Seconds a train is running late right now; 0 whenever live data does not apply. */
  delayOf(r: Run): number;
  name(code: string): string;
}
const BASIS = { official: '官方', estimate: '推估', manual: '手動校正' };
export const basis = (kind: 'official' | 'estimate' | 'manual') => {
  const el = document.createElement('span');
  el.className = `basis ${kind}`; el.textContent = BASIS[kind];
  return el;
};

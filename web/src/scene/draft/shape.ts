// What the worker is asked for, and what it hands over: kept apart from the work itself, which the page only loads where there is no worker.
import { weigh, type Raw } from '../builder.ts';
import type { Strung } from '../overhead.ts';
import type { Near } from '../track/near.ts';

export type Paint = 'roof' | 'stone' | 'bed' | 'rail' | 'plat' | 'wall' | 'lid' | 'tube' | 'hall';
/** One shape: what it is painted with (`street` the ground over a tunnel, `wire` the overhead line), and whether it lies below the ground. */
export interface Shape {
  k: Paint | 'street' | 'wire';
  deep: boolean;
  raw?: Raw;
  wire?: Strung;
  /** Passed on to the shape on the screen. */ mark?: Record<string, boolean>;
  /** Middle of the square it belongs to. */ at?: [number, number];
}
export type Box = [west: number, south: number, east: number, north: number];
export const NONE: Box = [Infinity, Infinity, -Infinity, -Infinity];
export interface Base {
  do: 'base';
  shapes: Shape[];
  /** Outline of what lies below the ground, and of all its tracks, in metres. */ reach: Box;
  span: Box;
  /** The squares of track that can be had in detail, with the turnouts in each. */ grid: {
    x: number;
    y: number;
    t: number[];
  }[];
}
export interface Parts {
  do: 'line' | 'inner';
  shapes: Shape[];
}
export interface Close {
  do: 'near';
  near: Near;
}
export type Result = Base | Parts | Close;
/** What is asked for: the tracks `own` of a station, drawn with it and not with one next to it; `patch`: only tracks that went away with another station. */
export type Task = {
  id: number;
  code: string;
  own: number[];
  patch: boolean;
  do: 'base' | 'line' | 'inner' | 'near';
  /** Which square. */ i?: number;
};
export const bytes = (l: Shape[]) => l.reduce((n, s) => n + weigh(s.raw ?? s.wire!), 0);

/** For a station that cannot be worked out: it stays empty, and the rest goes on. */
export const nothing = (t: Task): Result =>
  t.do === 'base'
    ? { do: 'base', shapes: [], reach: NONE, span: NONE, grid: [] }
    : t.do === 'near'
      ? { do: 'near', near: { parts: [], ties: [], moving: [], tongues: null } }
      : { do: t.do, shapes: [] };

/** Side of the squares the overhead line is drawn in, metres. */
export const SQUARE = 400;

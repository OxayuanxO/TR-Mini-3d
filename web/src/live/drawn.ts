// What the live data gives to the model: the trains as they are drawn, and hints at which platform one uses.
import type { Run } from '../core/data.ts';
import { usual, type History } from '../../../shared/tdx.ts';
import { Fleet } from '../../../shared/model/fleet.ts';
import { Traffic } from '../../../shared/model/traffic.ts';
import type { LiveControl } from './control.ts';

/** Every train drawn: what is known of it, who is in its way. */
export function drawnFleet(control: LiveControl, free: (r: Run) => boolean): Fleet<Run> {
  const { data } = control.app,
    lanes = new Traffic(
      data.net,
      (c) => (data.yards[c]?.t.length ?? 0) > 1,
      (r, i) => data.tracks(r as Run)?.k[i] ?? -1,
    );
  return new Fleet<Run>(
    {
      floor: (r) => data.floors[r.kind],
      hold: (r, sec, late) =>
        Math.max(
          control.noticesOn() ? control.incidents.hold(r, sec, late) : 0,
          control.watch.frozen(r, sec, late),
          control.watch.pause(r, sec, late),
        ),
      guess: (r) => control.later(r)?.late ?? 0,
      free: (r) => free(r),
      still: (r) => control.outlook.stands(r),
      aside: (r) => !!control.incidents.broken(r.train.no),
    },
    lanes,
  );
}
export function platformHints(
  control: LiveControl,
  history: () => History | null,
): LiveControl['app']['data']['hinter'] {
  const { app } = control;
  // Order of trust after hand corrections: live board, then what was seen before.
  return (t, i) => {
    const c = t.calls[i],
      y = app.data.yards[c.c],
      key = `${c.c}|${t.no}`,
      live = control.active() ? app.liveState!.platforms[key] : undefined,
      past = live ? null : usual(history(), key),
      p = live ?? past;
    if (!p || !y) return null;
    const tracks = y.t.flatMap((x, k) =>
      x.slice(1).some((r) => r.split('、').some((n) => n === p || (/^\d+$/.test(p) && n.replace(/[A-Z]$/, '') === p)))
        ? [k]
        : [],
    );
    return tracks.length ? { tracks, src: live ? 'live' : 'history', weight: live ? 50000 : 8000 } : null;
  };
}

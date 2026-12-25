// What a display on a platform shows: the two trains that use its track next, by the timetable and by what the railway reports of them now.
import kinds from '../../data/train-types.json' with { type: 'json' };
import { hms } from '../../shared/engine.ts';
import { platformOf } from '../../shared/yard.ts';
import type { App } from './app.ts';
import { shift } from './clock.ts';
import type { Run } from './data.ts';
import type { Board, Row, Sort } from './station/words.ts';

interface Due { run: Run; i: number; /** Second of its day at which it leaves, or arrives where it ends. */ t: number }
/** 竹南 and 彰化, where the lines through the hills and along the coast part and meet. */
const FORK = ['1250', '3360'], LATEST = 6 * 3600, /** How far ahead a train is shown: not the first one of tomorrow all afternoon. */ AHEAD = 5 * 3600, /** Seconds before it arrives, and before a train that starts here leaves, from which it is announced. */ NEAR = 90, FIRST = 300, /** How long a cancelled train stays on, and one that ended here. */ GONE = 120, STAYS = 30;
const SORT: Partial<Record<Run['kind'], Sort>> = { emu3000: 'emu3000', tzechiang: 'tzechiang', chukuang: 'chukuang', fastlocal: 'fast', local: 'local', other: 'plain' };
export class Departures {
  private app: App; private days = new Map<string, Map<string, Due[]>>(); private seen = new Map<string, { at: number; b: Board }>();
  constructor(app: App) { this.app = app; }
  /** All stops of a day by station, in order of time. */
  private of(date: string, code: string): Due[] {
    const { data } = this.app, key = `${date}|${data.versions[date]?.length ?? 0}`; let m = this.days.get(key);
    if (!m) { m = new Map(); for (const run of data.day(date)) run.train.calls.forEach((c, i, all) => { if (c.pass || c.hold) return; const x = { run, i, t: i === all.length - 1 ? c.arr : c.dep }, l = m!.get(c.c); if (l) l.push(x); else m!.set(c.c, [x]); }); for (const l of m.values()) l.sort((a, b) => a.t - b.t); if (this.days.size > 3) this.days.delete(this.days.keys().next().value!); this.days.set(key, m); }
    return m.get(code) ?? [];
  }
  private row({ run, i }: Due, now: number): Row {
    const { control, data } = this.app, { calls, line, cls, no } = run.train, end = i === calls.length - 1, last = calls[end ? i : calls.length - 1], who = (c: string) => { const { n, en } = data.net.stations.get(c)!; return { n, en: en.replace(/_.*/, '') }; }, late = this.app.delayOf(run), arr = calls[i].arr + late, told = control.reported(run), min = told ? control.lateMinutes(run) : 0;
    const off = control.cancelled(run) || control.offAt(run).includes(calls[i].c), open = off ? '' : control.openAt(run, i), a = calls.findIndex((c) => c.c === FORK[0]), b = calls.findIndex((c) => c.c === FORK[1]), set = data.rolling.sets[data.rolling.of(run).id], cars = set ? set.cars.filter((c) => !/^!?(van-|(e|r|ct|ck)\d+(-|$))/.test(c)).length : 0;
    return { no, time: hms(end ? calls[i].arr : calls[i].dep).slice(0, 5), to: who(last.c).n, toEn: who(last.c).en, end, kind: run.kind === 'tilting' ? (/普悠瑪/.test((kinds.types as Record<string, { name: string }>)[data.known(cls)]?.name ?? '') ? 'puyuma' : 'taroko') : SORT[run.kind] ?? 'plain', stops: calls.slice(i + 1).filter((c) => !c.pass && !c.hold).map((c) => who(c.c).n), stopsEn: calls.slice(i + 1).filter((c) => !c.pass && !c.hold).map((c) => who(c.c).en), via: a >= i && b >= i ? (line === 1 ? '山線' : line === 2 ? '海線' : '') : '', cars, state: off ? 'cancel' : open ? 'unsure' : told ? (min > 0 ? 'late' : 'ok') : 'none', late: min, near: !off && !open && now > arr - (i ? NEAR : FIRST) };
  }
  /** The display of a track, worked out afresh every second at most; the same answer until then. */
  at(code: string, track: number): Board {
    const { clock, data, control, delayOf } = this.app, key = `${code}/${track}`, now = Math.floor(clock.ms / 1000), hit = this.seen.get(key); if (hit?.at === now) return hit.b;
    const due: { d: Due; now: number; t: number }[] = []; for (const [date, add] of [[clock.date, 0], [shift(clock.date, -1), 86400], [shift(clock.date, 1), -86400]] as const) {
      const sec = clock.sec + add, list = this.of(date, code); let n = 0; for (const d of list) { // sorted by the timetable: a late train stands before its time, so go back as far as trains are ever late
        if (d.t < sec - LATEST) continue; if (n >= 2 && d.t > sec + 1800) break; if ((data.tracks(d.run)?.k[d.i] ?? -1) !== track) continue; const off = control.cancelled(d.run) || control.offAt(d.run).includes(code), t = d.t + (off ? 0 : delayOf(d.run)) + (off ? GONE : d.i === d.run.train.calls.length - 1 ? STAYS : 4); if (t < sec || t > sec + AHEAD || (!off && data.skip?.(d.run))) continue; due.push({ d, now: sec, t: t - sec }); n++;
      }
    }
    due.sort((a, b) => a.t - b.t); const refs = (platformOf(data.yards[code]?.t[track]) ?? '').split('・'), b: Board = { ref: refs[0] || String(track + 1), rows: due.slice(0, 2).map((x) => this.row(x.d, x.now)), alerts: control.forStation(code).slice(0, 2).map((a) => a.title || a.text.slice(0, 80)), clock: hms(clock.sec).slice(0, 5) };
    if (this.seen.size > 200) this.seen.clear(); this.seen.set(key, { at: now, b }); return b;
  }
}

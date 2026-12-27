// How a train is doing right now, in a few words: the same words in every list.
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { h } from '../core/dom.ts';
import { shift, shortDate } from '../core/clock.ts';
import { hms, locate } from '../../../shared/model/engine.ts';

/** What to say when control.openAt() gives a reason not to promise a time. */
export const OPEN: Record<string, string> = {
  受阻: '受阻停車',
  前方不通: '前方路線不通',
  沒有更新: '臺鐵看板沒有它的新回報',
  等待回報: '等臺鐵看板回報',
  沒有紀錄: '沒有紀錄',
};
/** "晚 5 分", or "推估晚 5 分" for a train the board has not reported yet. */
export const lateText = (app: App, run: Run, min: number) =>
  `${!app.control.reported(run) && app.control.later(run) ? '推估' : ''}晚 ${min} 分`;
export interface RunState {
  phase: 'off' | 'before' | 'on' | 'done' | 'other';
  text: string;
  tone: 'ok' | 'late' | 'off' | 'muted' | 'plain';
}
export function stateOf(app: App, run: Run): RunState {
  const c = app.control,
    { calls, start, end } = run.train,
    { clock } = app,
    cut = c.cutAt(run),
    from = c.fromAt(run),
    name = (i: number) => app.name(calls[i].c);
  if (c.cancelled(run)) return { phase: 'off', text: c.past.note(run) ? '當天沒有行駛' : '停駛', tone: 'off' };
  if (c.ended(run)) return { phase: 'done', text: `${name(cut)}起取消，已提前結束`, tone: 'off' };
  const short = cut > 0 ? `${name(cut)}起取消` : from > 0 ? `今天從${name(from)}開始行駛` : '',
    day = run.date === clock.date ? 0 : run.date === shift(clock.date, -1) ? 86400 : NaN;
  if (Number.isNaN(day)) return { phase: 'other', text: shortDate(run.date), tone: 'muted' };
  const sec = clock.sec + day - app.delayOf(run),
    w = locate(run.train, sec),
    min = c.lateMinutes(run),
    stood =
      c.silent(run) > 0
        ? '失去回報'
        : c.held(run)
          ? c.endText(run)
            ? '停車中'
            : '受阻停車'
          : c.unsure(run)
            ? '等待回報'
            : c.stuckNow(run)
              ? '停車中'
              : '',
    late = min > 0 ? lateText(app, run, min) : c.reported(run) && !stood ? '準點' : '';
  if (!clock.live && c.past.lost(run)) return { phase: 'done', text: '之後沒有紀錄', tone: 'muted' };
  if (!w || c.early(run))
    return sec < (from ? calls[from].arr : start)
      ? {
          phase: 'before',
          text: `${hms(calls[from].dep)} 開${short ? `，${short}` : c.later(run) ? `，${min > 0 ? lateText(app, run, min) : '可能晚開'}` : ''}`,
          tone: short ? 'off' : c.later(run) ? 'late' : 'plain',
        }
      : { phase: 'done', text: sec > end ? '已抵達終點' : '', tone: 'muted' };
  const where = w.kind === 'stop' ? `停在${name(w.at)}` : `${name(w.from)}與${name(w.from + 1)}之間`;
  return {
    phase: 'on',
    text: [where, stood, late, cut > 0 ? short : ''].filter(Boolean).join('，'),
    tone: cut > 0 ? 'off' : stood || min > 0 ? 'late' : c.reported(run) ? 'ok' : 'plain',
  };
}
export const stateTag = (s: RunState) => h(`span.run-state.${s.tone}`, {}, s.text);

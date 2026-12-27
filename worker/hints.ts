// Warnings of all authorities (民生示警) and road reports of the police radio (警廣), cut down to what concerns the railway. They are hints
// for the reader and never move or stop a train.
import type { Hint } from '../shared/live.ts';
import { Unreadable, when } from './pages.ts';

const RAIL = /[臺台]鐵|鐵路|平交道|火車(?!站)/,
  /** Warnings for the whole island that often reach the railway: the newest of each kind. */ WIDE =
    /^(?:地震|海嘯|颱風|強風|降雨)$/;
const cut = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function warnings(j: unknown, now: number): Hint[] {
  const list = ((j ?? {}) as { entry?: unknown }).entry;
  if (!Array.isArray(list)) throw new Unreadable('warnings');
  const out: Hint[] = [],
    seen = new Set<string>();
  const all = list
    .flatMap((x) => {
      const e = (x ?? {}) as Record<string, unknown>,
        kind = String((e.category as Record<string, unknown> | undefined)?.['@term'] ?? e.title ?? ''),
        text = String((e.summary as Record<string, unknown> | undefined)?.['#text'] ?? '').trim(),
        at = Date.parse(String(e.updated ?? '')) / 1000;
      return kind && text && Number.isFinite(at)
        ? [{ kind, text, at, over: e.msgType === 'Cancel', until: when(String(e.expires ?? '')) ?? undefined }]
        : [];
    })
    .sort((a, b) => b.at - a.at);
  for (const { kind, text, at, over, until } of all) {
    const rail = RAIL.test(text);
    if (!rail && (!WIDE.test(kind) || seen.has(kind))) continue;
    seen.add(kind); // the newest word on a kind of weather stands, also when it takes the warning back
    if (over || (until !== undefined && until < now)) continue;
    out.push({ from: 'warning', kind, text: cut(text), at, ...(until === undefined ? {} : { until }) });
  }
  return out.slice(0, 8);
}

export function roads(j: unknown, now: number): Hint[] {
  const list = ((j ?? {}) as { result?: unknown }).result;
  if (!Array.isArray(list)) throw new Unreadable('roads');
  return list
    .flatMap((x): Hint[] => {
      const e = (x ?? {}) as Record<string, unknown>,
        text = String(e.comment ?? '')
          .replace(/^\*?\d{4}[^:：]{0,12}[:：]\s*/, '')
          .replace(/\s+/g, ' ')
          .trim(),
        at = when(String(e.modDttm ?? '').replace(/-/g, '/'));
      if (!RAIL.test(text) || /施工/.test(String(e.roadtype)) || at === null || now - at > 6 * 3600) return [];
      if (/排除\s*\*|已排除|恢復(?:通行|正常)/.test(text)) return [];
      return [{ from: 'road', kind: String(e.roadtype || '路況'), text: cut(text), at }];
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, 6);
}

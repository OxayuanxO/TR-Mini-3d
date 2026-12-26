// The lines a working diagram can show: which stations stand on each, and how far down.
import type { App } from '../../core/app.ts';

export interface Stop {
  c: string;
  km: number;
  n: string;
  w: number;
}
export interface Axis {
  id: string;
  name: string;
  stops: Stop[];
  at: Map<string, number>;
}

export function axesOf(app: App): Axis[] {
  const line = (n: string) => app.data.net.data.lines.find((l) => l.name === n)!.stops,
    weight = new Map<string, number>();
  for (const r of app.data.day(app.data.dates[0]))
    for (const c of r.train.calls) if (!c.pass) weight.set(c.c, (weight.get(c.c) ?? 0) + (r.kind === 'local' ? 1 : 4));
  const part = (n: string, a: string, b: string) => {
    const l = line(n),
      i = l.findIndex(([c]) => c === a),
      j = l.findIndex(([c]) => c === b),
      s = l.slice(Math.min(i, j), Math.max(i, j) + 1);
    return i <= j ? s : s.map(([c, k]): [string, number] => [c, -k]).reverse();
  };
  const make = (id: string, name: string, ...parts: [string, number][][]): Axis => {
    const stops: Stop[] = [];
    for (const p of parts) {
      const from = stops.length ? stops.at(-1)!.km - p[0][1] : -p[0][1];
      for (const [c, k] of stops.length ? p.slice(1) : p)
        stops.push({ c, km: k + from, n: app.name(c), w: weight.get(c) ?? 0 });
    }
    return { id, name, stops, at: new Map(stops.map((s, i) => [s.c, i])) };
  };
  const W = '西部幹線',
    E_ = '東部幹線',
    S = '南迴線';
  return [
    make('west', '西部幹線（山線）', part(W, '0900', '5000'), part(S, '5000', '5120')),
    make(
      'coast',
      '西部幹線（海線）',
      part(W, '0900', '1250'),
      line('西部幹線 (海線)'),
      part(W, '3360', '5000'),
      part(S, '5000', '5120'),
    ),
    make('east', '東部幹線', part(W, '1040', '0920'), line(E_)),
    make('south', '南迴線', part(W, '4340', '5000'), line(S)),
    make('neiwan', '內灣線', part(W, '1210', '1190'), line('內灣線')),
    make('liujia', '六家線', part(W, '1210', '1190'), part('內灣線', '1190', '1193'), line('六家線')),
    make('jiji', '集集線', part(W, '3360', '3430'), line('集集線')),
    make('shalun', '沙崙線', part(W, '4220', '4270'), line('沙崙線')),
    make('pingxi', '平溪線、深澳線', part('深澳線', '7362', '7360'), part(E_, '7360', '7330'), line('平溪線')),
    make('suao', '蘇澳支線', part(E_, '7190', '7130'), line('蘇澳新-蘇澳')),
    make(
      'cross',
      '成追線',
      part('西部幹線 (海線)', '2230', '2260'),
      [...line('成追線')].reverse().map(([c, k]): [string, number] => [c, 2.2 - k]),
      part(W, '3350', '3300').slice(0),
    ),
  ];
}

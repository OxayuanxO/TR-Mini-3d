// Riding along: every passenger car has a room behind its windows, and every display says the right thing at the right time, with letters it has.
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { loadDays } from '../../pipeline/src/archive.ts';
import { net, trainsOf } from '../../pipeline/src/plan.ts';
import { needed } from '../../pipeline/src/build-pids-fonts.ts';
import { hms, locate } from '../../shared/model/engine.ts';
import type { Active, Run } from '../../web/src/core/data.ts';
import { Kit } from '../../web/src/scene/cars/kit.ts';
import { STOCK } from '../../web/src/scene/cars/stock.ts';
import { buildRoom } from '../../web/src/scene/ride/room.ts';
import { FACES, type Ctx } from '../../web/src/scene/pids/faces.ts';
import { decode, extra, Matrix, measure, mix, type Font, type FontFile } from '../../web/src/scene/pids/led.ts';
import { phaseOf, tripOf } from '../../web/src/scene/pids/trip.ts';
import { faceOf, noteOf, shapeOf } from '../../web/src/scene/pids/which.ts';
import { hhmm, nameOf } from '../../web/src/scene/pids/words.ts';

// ---- the rooms
const sets = (
    JSON.parse(readFileSync(new URL('../../data/formations.json', import.meta.url), 'utf8')) as {
      sets: Record<string, { cars: string[] }>;
    }
  ).sets,
  ids = [...new Set(Object.values(sets).flatMap((s) => s.cars.map((c) => c.replace('!', ''))))].filter(
    (id) => !/^(e\d|r\d|ct|ck|van)/.test(id),
  );
let faces = 0;
for (const id of ids)
  for (const flip of [false, true]) {
    const k = new Kit(1);
    STOCK[id].build(k);
    const r = buildRoom(id, flip, shapeOf(id) || 9),
      { size, panes } = r,
      at = `${id}${flip ? ' turned' : ''}`;
    faces += r.solid.pos.length / 9;
    for (const list of [r.solid.pos, r.solid.nor, r.glass.pos])
      assert.ok(list.every(Number.isFinite), `${at}: a place that is not a number`);
    assert.equal(r.solid.pos.length / 3, r.solid.mat.length / 2);
    assert.ok(
      size.to - size.from > 6 &&
        size.ceil - size.floor > 2 &&
        size.ceil - size.floor < 2.4 &&
        size.wide > 1.1 &&
        size.wide < 1.45,
      `${at}: ${JSON.stringify(size)}`,
    );
    // one looks out where the car has glass: every window of the room is one of the car's own
    assert.ok(panes.length >= 4, `${at}: ${panes.length} windows`);
    for (const p of panes)
      if (!k.ways.some((w) => Math.abs(w.x * (flip ? -1 : 1) - (p.x0 + p.x1) / 2) < w.w / 2))
        assert.ok(
          k.glass.some(
            (g) =>
              Math.abs(g.x * (flip ? -1 : 1) - (p.x0 + p.x1) / 2) < 0.01 &&
              Math.abs(g.w - (p.x1 - p.x0)) < 0.01 &&
              Math.abs(g.z0 - p.z0) < 0.01,
          ),
          `${at}: a window the car does not have at ${p.x0}`,
        );
    for (const s of [1, -1] as const) {
      const [x, y, z] = r.eye(s);
      assert.ok(
        x > size.from + 0.5 &&
          x < size.to - 0.5 &&
          y * s > 0.3 &&
          y * s < size.wide - 0.25 &&
          z > size.floor + 1.1 &&
          z < size.ceil - 0.5,
        `${at}: eyes at ${[x, y, z]}`,
      );
      const a = (r.aim * Math.PI) / 180,
        X = x + ((size.wide - y * s) / Math.sin(a)) * Math.cos(a),
        Z = z;
      assert.ok(
        panes.some((p) => p.side === s && p.x0 < X + 0.35 && p.x1 > X - 0.35 && p.z0 < Z && p.z1 > Z - 0.35),
        `${at}: one looks at a wall`,
      );
    }
    const { own } = faceOf(id);
    assert.equal(shapeOf(id) > 0, own);
    assert.equal(r.look.show !== 'none' || !own, true, `${at}: its display hangs nowhere`);
    if (own) assert.ok(r.screens.length >= 1, `${at}: no display`);
    for (const q of r.screens)
      assert.ok(
        Math.abs(q.w / q.h - (shapeOf(id) || 9)) < 0.05 &&
          q.h > 0.07 &&
          q.at[2] + q.h / 2 < size.ceil + 0.01 &&
          q.at[2] - q.h / 2 > size.floor + 1.75 &&
          Math.abs(q.at[1]) < size.wide + 0.05 &&
          q.at[0] > size.from - 0.1 &&
          q.at[0] < size.to + 0.1,
        `${at}: display ${JSON.stringify(q)}`,
      );
  }
assert.ok(noteOf('dr1000').includes('借用') && noteOf('chukuang') && !noteOf('emu900-mid'));

// ---- the fonts hold every character that can be asked for
const dir = new URL('../../web/src/scene/pids/fonts/', import.meta.url),
  fonts: Record<string, Font> = {};
for (const f of readdirSync(dir))
  if (f.endsWith('.json'))
    fonts[f.slice(0, -5)] = decode(JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as FontFile);
for (const f of new Set(Object.values(FACES).flatMap((x) => x.fonts))) assert.ok(fonts[f], `font ${f} is missing`);
for (const ch of needed())
  if (ch > '\u2e7f')
    for (const f of ['zh16', 'zh24']) assert.ok(fonts[f].glyphs.has(ch), `${f} lacks ${ch}: run build-pids-fonts.ts`);

// ---- the displays on the platforms: every character they can light up, and every text fits its column or is cut into pages that do
{
  const { neededOnPlatforms } = await import('../../pipeline/src/build-pids-fonts.ts'),
    { running, SAY, SORTS } = await import('../../web/src/scene/station/words.ts'),
    font_ = fonts.platform,
    f = mix(null, font_);
  assert.ok(font_, 'the font of the platform displays is missing');
  const lacks = [...neededOnPlatforms(), '\u3000'].filter((c) => !font_.glyphs.has(c));
  assert.deepEqual(lacks, [], `the platform font lacks ${lacks.join('')}: run build-pids-fonts.ts`);
  const { pages, notes } = await import('../../web/src/scene/station/pids.ts'),
    row = {
      no: '3748',
      time: '16:28',
      to: '新左營',
      toEn: 'Xinzuoying',
      end: false,
      kind: 'local' as const,
      stops: ['大橋', '永康'],
      stopsEn: ['Daqiao', 'Yongkang'],
      via: '山線' as const,
      cars: 8,
      state: 'none' as const,
      late: 0,
      near: false,
    };
  for (const s of net.stations.values())
    for (const p of pages(s.n.replaceAll('臺', '台'), 56))
      assert.ok(measure(f, p) <= 56, `${s.n} is too wide for the display`);
  for (const [state, late] of [
    ['none', 0],
    ['ok', 0],
    ['late', 7],
    ['late', 128],
    ['cancel', 0],
    ['unsure', 0],
  ] as const) {
    const r = { ...row, state, late };
    for (const [t] of notes(r)) assert.ok(measure(f, t) <= 48, `${t} is too wide`);
    const said_ = running({ ref: '1A', rows: [r], alerts: [], clock: '16:20' }, true, 0)
      .map((x) => x.t)
      .join();
    assert.ok(
      !said_.includes('臺') &&
        said_.includes('3748') &&
        (state !== 'cancel' || said_.includes('停駛')) &&
        (state !== 'none' || !/準點|晚/.test(said_)),
      said_,
    );
  }
  assert.ok(notes({ ...row, via: '' }).length === 0 && SAY.heads.length === 4 && Object.keys(SORTS).length === 8);
}

// ---- what they say
const days = loadDays(),
  day = days.findLast((d) => d.date <= '20261220') ?? days.at(-1)!,
  runs = trainsOf(day.versions.at(-1)!).map((train): Run => ({
    key: `${day.date}/${train.no}`,
    date: day.date,
    train,
    kind: 'local',
  })),
  name = (c: string) => ({ zh: net.stations.get(c)!.n, en: net.stations.get(c)!.en });
let said: string[] = [];
const text = Matrix.prototype.text;
Matrix.prototype.text = function (f, t, ...r) {
  said.push(t);
  return text.call(this, f, t, ...r);
};
const pen = new Proxy({} as Record<string, unknown>, {
  get: (t, k) =>
    k in t
      ? t[k as string]
      : k === 'measureText'
        ? (s: string) => ({ width: s.length * 100 })
        : k === 'fillText'
          ? (s: string) => said.push(s)
          : k === 'createLinearGradient'
            ? () => ({ addColorStop() {} })
            : () => undefined,
  set: (t, k, v) => {
    t[k as string] = v;
    return true;
  },
});
const kinds = new Set<string>();
let looks = 0,
  pages = 0;
for (const [n, r] of runs.entries()) {
  const { calls } = r.train,
    cut = n % 9 === 4 && calls.length > 4 ? calls.length - 2 : -1,
    { trip, at } = tripOf(r, cut, name);
  if (!trip.stops.length) continue;
  assert.ok(at.every((i) => !calls[i].pass && (cut < 0 || i < cut)));
  for (let sec = r.train.start + ((n * 37) % 240); sec <= r.train.end; sec += 240) {
    const w = locate(r.train, sec);
    if (!w) continue;
    const a = { run: r, t: sec, where: w } as Active,
      p = phaseOf(a, at),
      s = trip.stops[p.i],
      stands = w.kind === 'stop' && at.includes(w.at);
    looks++;
    kinds.add(p.kind);
    if (stands)
      assert.ok(
        calls[w.at].c === s.code && ['origin', 'stop', 'terminal'].includes(p.kind),
        `${r.train.no} ${hms(sec)} stands at ${calls[w.at].c}, display ${p.kind} ${s.code}`,
      );
    else {
      const i = calls.findIndex((c, k) => !c.pass && k > (w.kind === 'run' ? w.from : w.at) && (cut < 0 || k < cut));
      if (i >= 0)
        assert.ok(
          calls[i].c === s.code && ['depart', 'run', 'approach'].includes(p.kind),
          `${r.train.no} ${hms(sec)} goes to ${calls[i].c}, display ${p.kind} ${s.code}`,
        );
    }
    if ((looks + n) % 23) continue; // draw some of them on every display, each page at three moments
    for (const [id, f] of Object.entries(FACES))
      for (const side of ['L', 'R'] as const) {
        s.door = looks % 3 ? 'L' : 'R';
        const c: Ctx = {
            trip,
            phase: p,
            delay: looks % 5 ? 0 : 12,
            car: String(1 + (looks % 12)),
            side,
            clock: hhmm(sec),
            kmh: 88,
            fonts,
          },
          list = f.plan(c);
        said = [];
        assert.ok(list.length, `${id} shows nothing at ${p.kind}`);
        for (const page of list) {
          assert.ok(page.ms >= 1000 && page.ms < 240_000, `${id} ${p.kind}: a page of ${page.ms} ms`);
          for (const t of [0.02, 0.5, 0.9]) {
            pages++;
            if (!f.panels) {
              page.draw(pen as never, c, page.ms * t, 0);
              continue;
            }
            const m = f.panels.map((q) => new Matrix(q.w, q.h));
            (page.draw as (m: Matrix, c: Ctx, t: number, at: number) => void)(m[0], c, page.ms * t, 300);
            m[0].noClip();
            f.frame?.(c, 300, ...m);
            if (t === 0.5)
              assert.ok(
                m[0].data.some((v) => v > 0),
                `${id} ${p.kind} is dark`,
              );
          }
        }
        f.over?.(pen as never, c, 0);
        const all = said.join('|');
        assert.ok(!/undefined|NaN|null/.test(all), `${id}: ${all.slice(0, 200)}`);
        if (id !== 'CK')
          assert.ok(
            all
              .replaceAll('|', '')
              .includes(
                nameOf(
                  (p.kind === 'depart' && /^E[589]00$/.test(id)) || (p.kind === 'depart' && id === 'E700')
                    ? trip.stops.at(-1)!
                    : s,
                ).zh,
              ),
            `${id} ${p.kind} does not name ${s.zh}: ${all.slice(0, 200)}`,
          );
      }
  }
}
{
  // EMU3000 nearing a station: "this station" with its name flashing, never "next"; where to change is told on the way
  const { trip } = tripOf(runs.find((r) => r.train.no === '117') ?? runs[0], -1, name),
    f = FACES.E3000,
    pages = (kind: 'approach' | 'run', i: number) => {
      const c: Ctx = { trip, phase: { kind, i }, delay: 0, car: '1', side: 'L', clock: '12:00', kmh: 88, fonts },
        list = f.plan(c) as { ms: number; draw(m: Matrix, c: Ctx, t: number, at: number): void }[];
      return list.map((p) => (t: number) => {
        said = [];
        p.draw(new Matrix(288, 32), c, t, 300);
        return said[0];
      });
    };
  trip.stops.forEach((s, i) => {
    if (!i) return;
    const [zh, en, ...more] = pages('approach', i),
      n = nameOf(s);
    assert.equal(more.length, 0);
    assert.deepEqual(
      [zh(2100), zh(2800), en(2100), en(2800)],
      [`本站：${n.zh}`, '本站：', `Arrival: ${n.en}`, 'Arrival: '],
    );
    assert.ok(pages('run', i).every((p) => p(2100) === p(2800) || /km/.test(p(2100))));
  });
  assert.ok(
    trip.stops.some((_, i) => i && pages('run', i).some((p) => /換車|轉乘/.test(p(100)))),
    'no train tells where to change',
  );
}
assert.deepEqual([...extra.keys()], [], 'characters no font has');
assert.ok(looks > 5000 && pages > 5000 && kinds.size === 6, `${looks} ${pages} ${[...kinds]}`);
{
  const free = tripOf({ ...runs[0], note: '第9-11節車廂為自由座' } as Run, -1, name).trip.free,
    none = tripOf({ ...runs[0], note: '本列車暫停自由座' } as Run, -1, name).trip.free;
  assert.deepEqual([free, none], [[9, 11], null]);
}
console.log(
  `ride: ${ids.length} kinds of cars with a room (${Math.round(faces / ids.length / 2)} faces each), displays right at ${looks} moments of ${runs.length} trains, ${pages} pages drawn`,
);

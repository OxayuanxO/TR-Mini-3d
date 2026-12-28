// The service behind /api, with made-up sources: one question for many visitors, what is old, sources that fail, notices that vanish,
// single trains, keys that are refused. No real point of TDX is spent. (T14 to T18 of docs/v2/model.md)
import { strict as assert } from 'node:assert';
import { isAnswer, toBoard } from '../../shared/live.ts';
import { HUB } from '../../shared/config.ts';
import { readLines, readNews, readTrainNote } from '../../shared/notice.ts';
import { Log, type Ran } from '../../shared/ran.ts';
import { dayNow } from '../../shared/tdx.ts';
import { at, boardAt, KEYS, NO_LINES, NO_NEWS, saved, setup, SPARE, type Reply } from './lib/fake.ts';

const dayOf = (ms: number) => dayNow(ms).replaceAll('-', '');
const TDX = ['board', 'cancels', 'alerts', 'copy', 'highSpeed'] as const;
{
  // T14: twenty at once are one question
  const w = setup('2026-12-26T12:00:00');
  w.slow = 30;
  const all = await Promise.all(Array.from({ length: 20 }, () => w.ask()));
  await w.settle();
  assert.equal(w.count('board'), 1);
  assert.equal(w.count('lines'), 1);
  assert.equal(w.count('token'), 1);
  assert.ok(
    all.every((a) => isAnswer(a) && a.trains!.length > 100),
    'the first ones wait for the board',
  );
  assert.ok(isAnswer(JSON.parse(JSON.stringify(all[0]))));
  const b = toBoard(all[0].trains!, all[0].at);
  assert.equal(Object.keys(b.trains).length, all[0].trains!.length);
  assert.ok(Object.values(b.trains).every((t) => t.seen! <= b.at + 3600e3 && t.seen! > b.at - 864e5));
  // a page that has this board gets only the rest
  assert.equal((await w.ask(all[0].at)).trains, null);
  // out of date: a new visitor gets the old one at once, a page that has it waits for the new one
  w.now += 6 * 60_000;
  const [fresh, had] = await Promise.all([w.ask(), w.ask(all[0].at)]);
  assert.equal(fresh.at, all[0].at);
  assert.equal(fresh.next, 5);
  assert.ok(had.at > all[0].at && had.trains!.length > 100);
  await w.settle();
  assert.equal(w.count('board'), 2);
  // half an hour later the old one is not given first
  w.now += 40 * 60_000;
  const late = await w.ask();
  assert.ok(late.at * 1000 > w.now - 60_000);
  await w.settle();
  assert.deepEqual(late.slips, [], 'nobody fell behind: the board of an hour ago says nothing about now');
  // nobody there: nothing asked
  const n = w.calls.length;
  w.now += 8 * 3600e3;
  assert.equal(w.calls.length, n);
  // a new deployment forgets nothing
  const usage = w.shelf.get('usage-main');
  w.restart();
  assert.equal((await w.ask()).trains!.length > 100, true);
  assert.ok(usage);
  assert.ok(JSON.parse(w.shelf.get('usage-main')!).calls > JSON.parse(usage).calls);
}
{
  // who fell further behind, and where, comes along with the board: a page just opened knows it too
  const w = setup('2026-12-26T12:00:00'),
    more = (min: number) => (_: unknown, __: unknown, now: number) =>
      [
        200,
        boardAt(now, (rows) =>
          rows.slice(0, 3).forEach((r, i) => (r.DelayTime = Number(r.DelayTime) + (i < 2 ? min : 1))),
        ),
      ] as [number, string];
  w.reply.board = more(0);
  const first = await w.ask();
  await w.settle();
  assert.deepEqual(first.slips, []);
  w.now += 6 * 60_000;
  w.reply.board = more(6);
  await w.ask(first.at);
  await w.settle();
  w.restart();
  const a = await w.ask();
  await w.settle();
  assert.equal(a.slips?.length, 2, JSON.stringify(a.slips));
  assert.ok(a.slips!.every(([no, station, t]) => a.trains!.some((x) => x[0] === no && x[1] === station) && t <= a.at));
  assert.equal((await w.ask(a.at)).slips, undefined, 'only with a board');
}
{
  // the rhythm of an ordinary hour, and the night
  const w = setup('2026-12-26T12:00:00');
  let asked = 0;
  await w.watch(60, (a) => {
    asked++;
    assert.equal(a.mode, 'calm');
    assert.equal(a.state, 'live');
  });
  assert.ok(w.count('board') >= 10 && w.count('board') <= 13, `board ${w.count('board')}`);
  assert.ok(w.count('lines') >= 24 && w.count('lines') <= 31, `lines ${w.count('lines')}`);
  assert.ok(w.count('cancels') >= 5 && w.count('cancels') <= 7);
  assert.ok(w.count('alerts') >= 2 && w.count('alerts') <= 3);
  assert.equal(w.count('highSpeed') + w.count('copy') + w.count('train') + w.count('newsText'), 0);
  assert.ok(asked <= 50, `a page asks ${asked} times an hour`);
  w.places = { ...w.places!, quiet: { '20261227': [[53, 285]] } };
  w.now = at('2026-12-27T02:00:00');
  w.restart();
  const n = w.count('board');
  await w.watch(60, (a) => assert.equal(a.mode, 'night'));
  assert.equal(w.count('board'), n);
  w.now = at('2026-12-27T04:46:00');
  await w.ask();
  await w.settle();
  assert.equal(w.count('board'), n + 1);
}
{
  // trouble: faster at once, with the high-speed line and the trains that fall behind; calm again only after a while
  const w = setup('2026-12-26T18:00:00');
  await w.watch(10);
  assert.equal(w.count('highSpeed'), 0);
  w.reply.lines = () => [200, saved.lines.replace('15:44', '18:05')];
  w.reply.board = (_, __, now) => [200, boardAt(now)];
  w.reply.cancels = () => [200, saved.cancels];
  w.reply.newsList = () => [200, saved.newsList];
  await w.watch(60);
  const from = w.now - 60 * 60_000,
    board = w.calls.filter((c) => c.source === 'board' && c.at > from + 6 * 60_000);
  assert.ok(board.length >= 22, `board in trouble: ${board.length}`);
  assert.ok(w.count('highSpeed') >= 5);
  assert.ok(w.log.some((x) => x.event === 'mode' && x.to === 'trouble'));
  const a = await w.ask();
  await w.settle();
  assert.equal(a.mode, 'trouble');
  assert.deepEqual(a.pages['1248'].off.at(-1), '基隆');
  assert.equal(a.pages['1248'].note, '本列車鶯歌-基隆間停駛');
  assert.ok(w.count('train') > 3);
  for (let t = from; t < w.now; t += 10_000)
    assert.ok(w.calls.filter((c) => c.source === 'train' && c.at >= t && c.at < t + 60_000).length <= 10);
  // the news of 132 has its text and its time
  const news = readNews(a.news.list, w.now).find((x) => /132/.test(x.title))!;
  assert.equal(new Date(news.published! + 288e5).toISOString().slice(11, 16), '16:00');
  assert.match(news.text, /第9車\(EM3275\)轉向架出軌/);
  // over
  w.reply = {};
  const seen: string[] = [];
  await w.watch(300, (x) => seen.push(x.mode));
  assert.equal(seen.at(-1), 'calm');
  assert.ok(seen.indexOf('calm') > 6, 'not at once');
  assert.equal(seen.lastIndexOf('trouble') + 1, seen.indexOf('calm'), 'not back and forth');
}
{
  // T15: TRA's page refuses, is silent, looks different, or is empty: three times, then TDX is asked; back when it can be read again
  const broken: Reply[] = [
    [403, 'Forbidden'],
    'silent',
    [200, '<html><body>系統維護中</body></html>'],
    [200, ''],
    [200, saved.lines.replaceAll('now_status', 'status-now')],
  ];
  for (const bad of broken) {
    const w = setup('2026-12-26T12:00:00');
    w.reply.lines = () => [200, saved.lines];
    await w.watch(5);
    w.reply.lines = () => bad;
    w.reply.newsList = () => bad;
    const from = w.now + 4 * 60_000;
    await w.watch(90, (a, now) => {
      if (now > from) assert.equal(a.lines.ok, false, 'not read is said so');
      assert.equal(a.lines.list.length, 1, 'and the last notices stand');
      assert.equal(a.lines.list[0].gone, undefined);
    });
    assert.ok(w.count('alerts') >= 12, `TDX asked instead: ${w.count('alerts')}`);
    assert.ok(w.count('copy') >= 6, `its news too: ${w.count('copy')}`);
    const tries = w.calls.filter((c) => c.source === 'lines' && c.at > w.now - 60 * 60_000).length;
    assert.ok(tries <= 2, `the page itself once an hour: ${tries}`);
    w.reply.lines = () => [200, saved.lines];
    delete w.reply.newsList;
    await w.watch(70);
    const n = w.count('alerts'),
      a = await w.ask();
    assert.equal(a.lines.ok, true);
    await w.watch(28);
    assert.ok(w.count('alerts') - n <= 6, 'and TDX seldom again');
  }
  // the same for TDX itself: the last board stands, asked less and less often
  for (const bad of [
    [500, ''],
    [429, ''],
    'silent',
    [200, '<html>'],
    [200, '{"boards":[]}'],
    [200, '{"TrainLiveBoards":[{"No":"1"}]}'],
  ] as Reply[]) {
    const w = setup('2026-12-26T12:00:00');
    await w.watch(5);
    const n = w.count('board');
    w.reply.board = () => bad;
    let last;
    await w.watch(60, (a) => (last = a));
    assert.equal(last!.state, 'held');
    assert.ok(last!.got * 1000 < w.now - 55 * 60_000);
    assert.ok(w.count('board') - n <= 9, `tries ${w.count('board') - n}`);
    delete w.reply.board;
    await w.watch(12, (a) => (last = a));
    assert.equal(last!.state, 'live');
    assert.equal(
      w.log.filter((x) => x.name === 'board').length,
      3,
      'one line when it fails, one when given up, one when it is back',
    );
  }
}
{
  // T16: two at once; one vanishes from the list while its track is still closed
  const w = setup('2026-12-26T16:00:00'),
    derail = /<tr>\s*<td[\s\S]*?<\/tr>/.exec(saved.lines)![0],
    other = derail
      .replace('15:44', '18:18')
      .replace('新營-林鳳營', '中壢-內壢')
      .replace(
        /<td\s+width="53%">[\s\S]*?<\/td>/,
        '<td width="53%">受中壢=內壢間西正線128次車輛故障影響，臺鐵自18:17起中壢=內壢間以東正線單線雙向行車，列車均有延誤情形，敬請見諒。</td>',
      );
  w.reply.lines = () => [200, saved.lines];
  await w.watch(10);
  w.now = at('2026-12-26T18:20:00');
  w.reply.lines = () => [200, saved.lines.replace(derail, other)];
  w.reply.alerts = () => [200, saved.alert128];
  await w.watch(10);
  let a = await w.ask();
  const read = readLines(a.lines.list, w.now),
    first = read.find((x) => x.place === '新營-林鳳營')!,
    second = read.find((x) => x.place === '中壢-內壢')!;
  assert.ok(first && second);
  assert.ok(first.gone! >= at('2026-12-26T18:19:00') && !second.gone, 'marked, not dropped');
  assert.equal(first.impact, 'single');
  assert.equal(first.closed, 'west');
  assert.equal(second.title, '西正線128次車輛故障：中壢-內壢');
  // back on the list: no longer marked
  w.reply.lines = () => [200, saved.lines.replace(derail, derail + other)];
  await w.watch(5);
  a = await w.ask();
  assert.ok(a.lines.list.length === 2 && a.lines.list.every((x) => !x.gone));
  // a newer one about the same place replaces it
  w.reply.lines = () => [200, saved.lines.replace('15:44', '21:00').replace(/以東正線單線行車/, '恢復雙線行車')];
  w.now = at('2026-12-26T21:01:00');
  await w.watch(5);
  a = await w.ask();
  const now = readLines(a.lines.list, w.now).filter((x) => x.place === '新營-林鳳營');
  assert.equal(now.length, 1);
  assert.equal(now[0].impact, 'restored');
  assert.equal(now[0].first, at('2026-12-26T15:44:00'), 'and keeps the time of the first');
  // a vanished one is remembered for the trains still late from it, and for half a day at most
  w.reply.lines = () => [200, NO_LINES];
  await w.watch(5);
  assert.ok((await w.ask()).lines.list.every((x) => x.gone));
  w.now += 6 * 3600e3;
  await w.watch(5);
  assert.ok((await w.ask()).lines.list.length > 0);
  w.now += 6.2 * 3600e3;
  await w.watch(5);
  assert.equal((await w.ask()).lines.list.length, 0);
}
{
  // T17: the page of one train
  const w = setup('2026-12-26T19:00:00'),
    a = await w.desk.train('132', '20261226');
  assert.equal(a.state, 'ok');
  assert.deepEqual(a.page!.off, ['嘉義']);
  assert.deepEqual(readTrainNote(a.page!.note), {
    off: [['臺南', '彰化']],
    instead: [{ a: '彰化', b: '七堵', by: 'PP' }],
  });
  await Promise.all(Array.from({ length: 10 }, () => w.desk.train('132', '20261226')));
  assert.equal(w.count('train'), 1, 'shared');
  assert.equal((await w.desk.train('9999', '20261226')).state, 'none');
  assert.deepEqual((await w.desk.train('146', '20261226')).page!.late, [
    ['通霄', 101],
    ['後龍', 101],
  ]);
  const many = [];
  for (let n = 1; n <= 30; n++) many.push((await w.desk.train(String(n), '20261226')).state);
  assert.equal(w.count('train'), 10, 'ten pages a minute, however many ask');
  assert.equal(many.at(-1), 'busy');
  w.now += 61_000;
  w.reply.train = () => 'silent';
  assert.equal((await w.desk.train('3023', '20261226')).state, 'down');
}
{
  // T18: keys. Refused: the other at once, and back when the first works again
  const w = setup('2026-12-26T12:00:00', { ...KEYS, ...SPARE });
  await w.watch(5);
  assert.ok(w.calls.filter((c) => c.source === 'board').every((c) => c.key === 'first-key-id'));
  w.shelf.delete('key-main'); // no token left
  w.reply.token = (_, key) =>
    key === 'first-key-id'
      ? [401, '{}']
      : [200, JSON.stringify({ access_token: `token-of-${key}`, expires_in: 86400 })];
  let last;
  await w.watch(20, (a) => (last = a));
  assert.equal(last!.state, 'live', 'nobody notices');
  assert.equal(w.desk.report().key.using, 'spare');
  const day = w.desk.report().key as unknown as { main: { why: string } };
  assert.equal(day.main.why, 'auth');
  delete w.reply.token;
  w.now += 6 * 3600e3;
  await w.watch(10);
  assert.equal(w.desk.report().key.using, 'main');
  assert.equal(w.calls.filter((c) => c.source === 'board').at(-1)!.key, 'first-key-id');
  // out of points: a second key of the same account has none either
  w.reply.board = w.reply.cancels = w.reply.alerts = () => [403, '{}'];
  const n = w.count('board');
  await w.watch(60, (a) => (last = a));
  assert.equal(last!.state, 'off');
  assert.ok(w.count('board') - n <= 1, 'asked no more');
  assert.equal(last!.lines.ok, true, "TRA's own page goes on");
  assert.equal(w.calls.at(-1)!.key === 'second-key-id', false);
  w.reply = {};
  w.now += 5.5 * 3600e3;
  await w.watch(10, (a) => (last = a));
  assert.equal(last!.state, 'live', 'by itself, once there are points again');
  // a second account of its own takes over
  const o = setup('2026-12-26T12:00:00', { ...KEYS, ...SPARE, TDX_POINTS_2: '3' });
  o.reply.board = (_, key, now) => (key === 'first-key-id' ? [403, '{}'] : [200, boardAt(now)]);
  o.reply.cancels = o.reply.alerts = (_, key) =>
    key === 'first-key-id' ? [403, '{}'] : [200, '{"StationLiveBoards":[],"UpdateTime":"x"}'];
  await o.watch(20, (a) => (last = a));
  assert.equal(o.desk.report().key.using, 'spare');
  assert.notEqual(last!.state, 'off');
  assert.ok(JSON.parse(o.shelf.get('usage-spare')!).calls >= 4);
  assert.ok(JSON.parse(o.shelf.get('usage-main')!).calls <= 3);
  // asked too fast, or no answer: the same key is kept
  const b = setup('2026-12-26T12:00:00', { ...KEYS, ...SPARE });
  b.reply.board = () => [429, ''];
  await b.watch(20);
  assert.equal(b.desk.report().key.using, 'main');
  // a refused key replaced by a good one: used at once, not after the hours a refused one is left alone
  const mine = { ...KEYS },
    x = setup('2026-12-26T12:00:00', mine);
  x.reply.token = (_, key) =>
    key === 'first-key-id'
      ? [400, '{}']
      : [200, JSON.stringify({ access_token: `token-of-${key}`, expires_in: 86400 })];
  await x.watch(10, (a) => (last = a));
  assert.equal(last!.state, 'off');
  const tries = x.count('token');
  x.restart();
  await x.watch(10);
  assert.equal(x.count('token'), tries, 'the same key is not tried again just because the site was deployed');
  Object.assign(mine, { TDX_CLIENT_ID: 'new-key-id', TDX_CLIENT_SECRET: 'new-key-secret' });
  x.restart();
  await x.watch(5, (a) => (last = a));
  assert.equal(last!.state, 'live');
  assert.equal(x.desk.report().key.using, 'main');
  // both refused
  const c = setup('2026-12-26T12:00:00', { ...KEYS, ...SPARE });
  c.reply.token = () => [401, '{}'];
  await c.watch(30, (a) => (last = a));
  assert.equal(last!.state, 'off');
  assert.equal(c.count('token'), 2);
  assert.equal(c.desk.report().key.using, 'none');
  // none given: notices all the same
  const d = setup('2026-12-26T12:00:00', {});
  d.reply.lines = () => [200, saved.lines];
  await d.watch(10, (a) => (last = a));
  assert.equal(last!.state, 'off');
  assert.equal(last!.lines.list.length, 1);
  assert.equal(TDX.reduce((s, x) => s + d.count(x), 0) + d.count('token'), 0);
  // nothing that is a key gets out
  for (const x of [w, o, b, c])
    for (const text of [JSON.stringify(x.log), JSON.stringify(x.desk.report()), JSON.stringify(await x.ask())])
      assert.ok(!/key-id|key-secret|token-of/.test(text));
}
{
  // T24: what the boards said is taken down hour by hour, for the page to show a past moment as it was; after some days it goes
  const w = setup('2026-12-26T12:50:00');
  await w.watch(30);
  const read = (day: string, from = 0) => JSON.parse(w.desk.day(day, from)) as Ran,
    day = read('20261226');
  assert.deepEqual(Object.keys(day.hours), ['12', '13']);
  assert.ok(Object.keys(day.hours['12']).length > 100);
  assert.deepEqual(Object.keys(read('20261226', 13).hours), ['13']);
  assert.deepEqual(read('20261225').hours, {});
  const log = new Log();
  log.hours(day.hours);
  assert.ok(log.at.length >= 5 && log.at.every((t, i) => !i || t > log.at[i - 1]), 'when a board was read, in order');
  const row = (await w.ask()).trains!.find(([no]) => log.by.has(no))!;
  assert.equal(log.by.get(row[0])!.at(-1)!.station, row[1], 'the last word is that of the board');
  await w.settle();
  w.now += (HUB.record + 2) * 864e5;
  await w.watch(5);
  assert.deepEqual(read('20261226').hours, {}, 'gone after some days');
  assert.ok(Object.keys(read(dayOf(w.now)).hours).length > 0);
}
console.log('desk: ok');

// The rules for live data, without any network: usage budget, sign-in, expired tokens, platform habits, notices, pacing, shared tabs.
import { createServer } from 'node:http';
import { strict as assert } from 'node:assert';
import { monthNow, pace, parseAlerts, points, readNotice, Tdx, usual, type Store } from '../../shared/tdx.ts';
let token = 0, reject = false, hits = 0, lastUrl = '';
const srv = createServer((q, r) => { const j = (c: number, o: unknown) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; let b = ''; q.on('data', (d) => (b += d)).on('end', () => { if (q.url!.endsWith('/token')) { const ok = new URLSearchParams(b).get('client_secret') === 'good'; if (ok) token++; return j(ok ? 200 : 401, { access_token: `t${token}`, expires_in: 86400 }); } hits++; lastUrl = q.url!; if (q.url!.includes('Alert')) return j(200, { UpdateTime: '2026-12-16T10:00:00+08:00', UpdateInterval: 120, Alerts: [{ AlertID: 'a1', Title: '颱風停駛', Description: '第 105 次停駛。', Status: 2, Level: 1, Scope: null }] }); if (reject) { reject = false; return j(401, {}); } j(200, q.url!.includes('TrainLiveBoard') ? { SrcUpdateTime: '2026-12-12T15:00:00+08:00', UpdateTime: '2026-12-12T15:00:30+08:00', UpdateInterval: 60, TrainLiveBoards: [{ TrainNo: '1', StationID: '1000', TrainStationStatus: 1, DelayTime: 3 }] } : { StationLiveBoards: [{ TrainNo: '1', StationID: '1000', Platform: ' 4 ' }, { TrainNo: '2', StationID: '1000', Platform: '' }] }); }); });
await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
const host = `http://127.0.0.1:${(srv.address() as { port: number }).port}`, store = (): Store => { let v = {}; return { get: () => v, set: (x) => { v = x; } }; };
const s = store(), t = new Tdx('a', 'good', s, 3, host), b = await t.board(true);
assert.deepEqual(b.trains['1'], { delay: 3, station: '1000', status: 1 }); assert.deepEqual(b.platforms, { '1000|1': '4' }); assert.equal(t.usage().calls, 2);
await t.board(false); assert.equal(token, 1, 'token is reused'); reject = true; await t.board(false); assert.equal(token, 2, 'expired token is renewed once');
await assert.rejects(new Tdx('a', 'bad', store(), 3, host).board(false), /不接受這組金鑰/);
const full = store(); full.set({ usage: { month: monthNow(), calls: 4500, bytes: 0 } }); const before = hits; await assert.rejects(new Tdx('a', 'good', full, 3, host).board(false), /額度/); assert.equal(hits, before, 'no call once the budget is used');
const old = store(); old.set({ usage: { month: '2026-01', calls: 4500, bytes: 0 } }); await new Tdx('a', 'good', old, 3, host).board(false); assert.equal(old.get().usage!.calls, 1, 'a new month starts from zero');
assert.equal(points({ month: '', calls: 1500, bytes: 150e6 }), 2);
assert.equal(usual({ updated: '', items: { k: { 3: 5, 4: 1 } } }, 'k'), '3'); assert.equal(usual({ updated: '', items: { k: { 3: 2, 4: 2 } } }, 'k'), null);
assert.match(lastUrl, /TrainLiveBoard\?%24select=TrainNo%2CStationID%2CTrainStationStatus%2CDelayTime/, 'only the fields used are asked for');
assert.equal(b.next, Date.parse('2026-12-12T15:01:30+08:00'), 'next update comes from TDX');
const feed = await t.alerts(); assert.deepEqual(feed.list.map((a) => a.cancelled), [['105']]); assert.equal(feed.next, Date.parse('2026-12-16T10:02:00+08:00'));

// Notices: a quiet day can look several ways, and only plain words stop a train.
const now = Date.parse('2026-12-16T12:00:00+08:00'), A = (x: object) => parseAlerts({ Alerts: [{ AlertID: 'x', Status: 2, ...x }] }, now).list;
for (const quiet of [null, {}, { Alerts: null }, { Alerts: [] }, { Alerts: [{ Title: '營運正常', Description: '目前全線營運正常', Status: 1 }] }, { Alerts: [{ Status: 1, Title: '', Description: '' }] }]) assert.equal(parseAlerts(quiet, now).list.length, 0, JSON.stringify(quiet));
const off = A({ Title: '颱風停駛', Description: '因颱風影響，今日第 105、107 次及 2131 次停駛。其餘列車照常行駛。' })[0];
assert.deepEqual(off.cancelled, ['105', '107', '2131']); assert.deepEqual(off.partial, []);
const part = A({ Title: '花東線部分停駛', Description: '區間車 1234 次花蓮-臺東間停駛，改以公路接駁。4123 次延誤約 10 分。' })[0];
assert.deepEqual(part.partial, ['1234']); assert.deepEqual(part.cancelled, []); assert.deepEqual(part.trains.sort(), ['1234', '4123']);
assert.deepEqual(A({ Title: '恢復行駛', Description: '第 105 次恢復正常行駛。' })[0].cancelled, [], 'resumed is not cancelled');
assert.deepEqual(readNotice('10:30 起暫停售票，延誤 10 分，共 12 車次受影響', []).trains, [], 'times, minutes and counts are not train numbers');
assert.deepEqual(A({ Title: '停駛', Description: '下列車次停駛。', Scope: { Trains: [{ TrainNo: '0408' }, { TrainNo: '172' }] } })[0].cancelled, ['408', '172'], 'listed trains');
assert.deepEqual(A({ Title: '受影響', Description: '下列車次可能延誤。', Scope: { Trains: [{ TrainNo: '172' }] } })[0].cancelled, [], 'listed but not stopped');
// What TDX really sends for "no time": a year-1 placeholder (seen 2026-12-16).
const none = '0001-01-01T00:00:00+08:06', open = A({ Title: '停駛', Description: '第 105 次停駛', StartTime: none, EndTime: none, PublishTime: none })[0];
assert.deepEqual([open.start, open.end, open.published], [null, null, null], 'placeholder times are not times');
const empty = parseAlerts({ UpdateTime: none, UpdateInterval: 120, SrcUpdateTime: none, Alerts: [] }, now);
assert.deepEqual([empty.at, empty.list.length, empty.next], [now, 0, undefined], 'a quiet day as TDX sends it');
assert.equal(A({ Title: '已結束', Description: '第 105 次停駛', EndTime: '2026-12-16T08:00:00+08:00' }).length, 0, 'ended notices are dropped');
const order = parseAlerts({ Alerts: [
  { AlertID: 'later', Title: '明日施工', Description: '施工', Status: 2, Level: 1, StartTime: '2026-12-17T08:00:00+08:00' },
  { AlertID: 'light', Title: '輕微延誤', Description: '延誤', Status: 2, Level: 3 },
  { AlertID: 'stop', Title: '全線停駛', Description: '全線暫停營運', Status: 0, Level: 1 },
  { AlertID: 'mid', Title: '中度', Description: '延誤', Status: 2, Level: 2, Scope: { Stations: [{ StationID: '1000' }], LineSections: [{ StartingStationID: '1000', EndingStationID: '1020', StartingStationName: { Zh_tw: '臺北' }, EndingStationName: '板橋' }] } },
] }, now).list;
assert.deepEqual(order.map((a) => a.id), ['stop', 'mid', 'light', 'later'], 'worst first, upcoming last');
assert.deepEqual(order[1].sections, [{ a: '1000', b: '1020', an: '臺北', bn: '板橋', note: '' }]); assert.deepEqual(order[1].stations, ['1000']);

// Pacing: spending in step with the calendar keeps the chosen interval; running ahead slows it.
const mid = Date.parse('2026-12-16T12:00:00+08:00'), use = (p: number) => ({ month: '2026-12', calls: p * 1500, bytes: 0 });
assert.equal(pace(use(1.4), 3, mid).factor, 1); assert.equal(pace(use(2.0), 3, mid).factor, 2); assert.equal(pace(use(2.8), 3, mid).factor, 4);

// Two tabs of one browser share answers: the second asks TDX nothing.
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
const { BrowserLive } = await import('../../web/src/live.ts');
const tab1 = new BrowserLive({ id: 'a', secret: 'good' }, host), tab2 = new BrowserLive({ id: 'a', secret: 'good' }, host);
const h0 = hits; await tab1.board(60_000, false); await tab2.board(60_000, false); assert.equal(hits - h0, 1, 'one call for two tabs');
await tab2.notices(240_000); await tab1.notices(240_000); assert.equal(hits - h0, 2, 'notices shared too');
assert.equal(JSON.parse(mem.get('tra-tdx-state')!).usage.dayCalls, 2, 'day counter');
srv.close(); console.log('live rules: ok');

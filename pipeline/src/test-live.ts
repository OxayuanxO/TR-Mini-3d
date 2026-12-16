// The rules for live data, without any network: usage budget, sign-in, expired tokens, platform habits.
import { createServer } from 'node:http';
import { strict as assert } from 'node:assert';
import { monthNow, points, Tdx, usual, type Store } from '../../shared/tdx.ts';
let token = 0, reject = false, hits = 0;
const srv = createServer((q, r) => { const j = (c: number, o: unknown) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; let b = ''; q.on('data', (d) => (b += d)).on('end', () => { if (q.url!.endsWith('/token')) { const ok = new URLSearchParams(b).get('client_secret') === 'good'; if (ok) token++; return j(ok ? 200 : 401, { access_token: `t${token}`, expires_in: 86400 }); } hits++; if (reject) { reject = false; return j(401, {}); } j(200, q.url!.includes('TrainLiveBoard') ? { SrcUpdateTime: '2026-12-12T15:00:00+08:00', TrainLiveBoards: [{ TrainNo: '1', StationID: '1000', TrainStationStatus: 1, DelayTime: 3 }] } : { StationLiveBoards: [{ TrainNo: '1', StationID: '1000', Platform: ' 4 ' }, { TrainNo: '2', StationID: '1000', Platform: '' }] }); }); });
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
srv.close(); console.log('live rules: ok');

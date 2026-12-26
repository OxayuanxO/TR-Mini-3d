// Stands in for TRA, TDX and the other sources, for trying the service behind /api without spending a point: answers as saved on 2026-12-26.
// node tools/upstream.ts [port]. What it says can be changed while it runs: PUT /set {"board": 500, "lines": "none"}.
import { createServer } from 'node:http';
import { boardAt, NO_LINES, NO_NEWS, onTime, saved } from '../tests/worker/lib/fake.ts';

const port = Number(process.argv[2] ?? 9900),
  now = () => Date.now() + (Number(process.env.ASIDE) || 0);
/** Source → "saved", "none" (nothing the matter), "silent", or an HTTP status. */
let how: Record<string, string | number> = {};
const hits: Record<string, number> = {};
createServer(async (q, r) => {
  const url = q.url ?? '';
  if (q.method === 'PUT') {
    let body = '';
    for await (const c of q) body += c;
    how = { ...how, ...(JSON.parse(body) as typeof how) };
    return void r.end(JSON.stringify(how));
  }
  if (url === '/hits') return void r.end(JSON.stringify(hits));
  const none = (k: string) => how[k] === 'none';
  const table: [RegExp, string, () => string][] = [
    [/openid-connect\/token/, 'token', () => JSON.stringify({ access_token: 'made-up', expires_in: 86400 })],
    [/TrainLiveBoard/, 'board', () => (none('board') ? onTime(now()) : boardAt(now()))],
    [/StationLiveBoard/, 'cancels', () => (none('cancels') ? '{"StationLiveBoards":[]}' : saved.cancels)],
    [/THSR/, 'highSpeed', () => '[{"Title":"全線正常營運","Status":"","Description":""}]'],
    [/TRA\/Alert/, 'alerts', () => (none('alerts') ? '{"UpdateTime":"x","Alerts":[]}' : saved.alert128)],
    [/TRA\/News/, 'copy', () => saved.tdxNews],
    [/blockList/, 'lines', () => (none('lines') ? NO_LINES : saved.lines)],
    [/newsList/, 'newsList', () => (none('newsList') ? NO_NEWS : saved.newsList)],
    [/newsDtl/, 'newsText', () => saved.news132],
    [/querybytrainno/, 'train', () => saved[`train${/trainNo=(\w+)/.exec(url)?.[1]}`] ?? '<input id="trainNo">'],
    [/ncdr/, 'warnings', () => saved.warnings],
    [/pbs/, 'roads', () => saved.roads],
  ];
  const hit = table.find(([re]) => re.test(url));
  if (!hit) return void r.writeHead(404).end();
  const [, name, say] = hit;
  hits[name] = (hits[name] ?? 0) + 1;
  if (how[name] === 'silent') return;
  if (typeof how[name] === 'number') return void r.writeHead(how[name]).end('no');
  if (name === 'roads' && !q.headers.accept) return void r.end(); // as the real one does
  r.end(say());
}).listen(port, '127.0.0.1', () => console.log(`upstream on ${port}`));

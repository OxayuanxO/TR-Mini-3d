// Minimal TDX client used by both the local server and the visitor's own browser. The key only ever goes to TDX.
export interface Usage { month: string; calls: number; bytes: number }
/** Delay in minutes; status 0 approaching, 1 at the station, 2 departed. */
export interface LiveTrain { delay: number; station: string; status: number }
export interface Board { at: number; trains: Record<string, LiveTrain>; /** "station|train" → platform, only for trains about to arrive or leave. */ platforms: Record<string, string> }
export interface Store { get(): { token?: string; until?: number; usage?: Usage }; set(v: { token?: string; until?: number; usage?: Usage }): void }
export const FREE_POINTS = 3;
/** Free plan: one point per 1,500 calls plus one per 150 MB. Sizes are measured unpacked, so this errs on the high side. */
export const points = (u: Usage | undefined) => (u ? u.calls / 1500 + u.bytes / 150e6 : 0);
export const monthNow = () => new Date(Date.now() + 288e5).toISOString().slice(0, 7);
export class TdxError extends Error { fatal: boolean; constructor(message: string, fatal = false) { super(message); this.fatal = fatal; } }

export class Tdx {
  private id: string; private secret: string; private store: Store; private host: string; private budget: number;
  constructor(id: string, secret: string, store: Store, budget = FREE_POINTS, host = 'https://tdx.transportdata.tw') { this.id = id; this.secret = secret; this.store = store; this.budget = budget; this.host = host; }
  usage(): Usage { const u = this.store.get().usage; return u?.month === monthNow() ? u : { month: monthNow(), calls: 0, bytes: 0 }; }
  private async token(): Promise<string> {
    const s = this.store.get();
    if (s.token && (s.until ?? 0) > Date.now() + 60_000) return s.token;
    const r = await fetch(`${this.host}/auth/realms/TDXConnect/protocol/openid-connect/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.id, client_secret: this.secret }) });
    if (r.status === 400 || r.status === 401) throw new TdxError('TDX 不接受這組金鑰，請確認 Client ID 與 Client Secret', true);
    if (!r.ok) throw new TdxError(`TDX 登入失敗（HTTP ${r.status}）`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.store.set({ ...this.store.get(), token: j.access_token, until: Date.now() + j.expires_in * 1000 });
    return j.access_token;
  }
  private async get<T>(path: string): Promise<T> {
    if (points(this.usage()) >= this.budget * 0.97) throw new TdxError('本月的 TDX 免費額度快用完，已停止查詢', true);
    const ask = async () => fetch(`${this.host}/api/basic/${path}`, { headers: { authorization: `Bearer ${await this.token()}` }, cache: 'no-store' });
    let r = await ask();
    if (r.status === 401) { const { usage } = this.store.get(); this.store.set({ usage }); r = await ask(); } // expired token: sign in once more
    const text = await r.text(), u = this.usage();
    this.store.set({ ...this.store.get(), usage: { ...u, calls: u.calls + 1, bytes: u.bytes + text.length } });
    if (r.status === 429) throw new TdxError('TDX 查詢太頻繁，稍後再試');
    if (!r.ok) throw new TdxError(`TDX 回應 HTTP ${r.status}`);
    return JSON.parse(text) as T;
  }
  async board(withPlatforms: boolean): Promise<Board> {
    interface T { TrainNo: string; StationID: string; TrainStationStatus?: number; DelayTime?: number }
    interface S { TrainNo: string; StationID: string; Platform?: string }
    const t = await this.get<{ SrcUpdateTime?: string; UpdateTime?: string; TrainLiveBoards?: T[] }>('v3/Rail/TRA/TrainLiveBoard?%24format=JSON');
    const out: Board = { at: Date.parse(t.SrcUpdateTime ?? t.UpdateTime ?? '') || Date.now(), trains: {}, platforms: {} };
    for (const x of t.TrainLiveBoards ?? []) out.trains[x.TrainNo] = { delay: x.DelayTime ?? 0, station: x.StationID, status: x.TrainStationStatus ?? 2 };
    if (withPlatforms) { const s = await this.get<{ StationLiveBoards?: S[] }>('v3/Rail/TRA/StationLiveBoard?%24format=JSON'); for (const x of s.StationLiveBoards ?? []) if (x.Platform?.trim()) out.platforms[`${x.StationID}|${x.TrainNo}`] = x.Platform.trim(); }
    return out;
  }
}
/** Usual platforms learned from the live board: "station|train" → { platform: times seen }. */
export interface History { updated: string; items: Record<string, Record<string, number>> }
export const usual = (h: History | null, key: string): string | null => { const e = Object.entries(h?.items[key] ?? {}).sort((a, b) => b[1] - a[1]); return e.length && e[0][1] >= 2 && e[0][1] > (e[1]?.[1] ?? 0) * 2 ? e[0][0] : null; };

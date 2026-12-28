// The keys of TDX: signs in, counts what is spent, and changes to the spare key when the first one is refused.
// Keys and tokens never leave this file except towards TDX: not in answers, not in the log.
import { HUB, URLS } from '../shared/config.ts';
import { dayNow, monthNow, points, type Usage } from '../shared/tdx.ts';

/** auth: the key is refused; spent: no points left; busy: asked too fast; down: no answer or a broken one; none: no key at all. */
export type Trouble = 'auth' | 'spent' | 'busy' | 'down' | 'none';
export class TdxTrouble extends Error {
  readonly kind: Trouble;
  constructor(kind: Trouble, detail = '') {
    super(detail || kind);
    this.kind = kind;
  }
}
export interface Shelf {
  get<T>(key: string): T | undefined;
  put(key: string, value: unknown): void;
  /** Everything whose name begins so, as it is stored, in order of name. */
  raw(begin: string): [key: string, text: string][];
  drop(key: string): void;
}
export interface Outside {
  now(): number;
  fetch(url: string, init?: RequestInit): Promise<Response>;
  log(event: Record<string, unknown>): void;
}
export interface Secrets {
  TDX_CLIENT_ID?: string;
  TDX_CLIENT_SECRET?: string;
  TDX_CLIENT_ID_2?: string;
  TDX_CLIENT_SECRET_2?: string;
  TDX_POINTS_2?: string;
}
type Name = 'main' | 'spare';
interface Key {
  name: Name;
  id: string;
  secret: string;
  /** Whose points it spends: a spare key of the same account shares those of the main one. */ purse: Name;
}
interface State {
  /** Of which key this is said: with another in its place it says nothing. */ of?: number;
  token?: string;
  until?: number;
  /** Refused or out of points since `since`; tried again at `retry`. */
  bad?: { why: 'auth' | 'spent'; since: number; retry: number; month: string };
}

/** Tells one key from another without keeping it: 32 bits, from which nothing can be had back. */
function mark(k: Key): number {
  let h = 0x811c9dc5;
  for (const c of `${k.id} ${k.secret}`) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return h >>> 0;
}

export class Keys {
  private shelf: Shelf;
  private out: Outside;
  private keys: Key[] = [];
  private budgets: Record<Name, number>;
  private times: Record<Name, number[]> = { main: [], spare: [] };
  /** Told of the points each call costs. */ onspend: (points: number) => void = () => undefined;
  constructor(shelf: Shelf, out: Outside, s: Secrets) {
    this.shelf = shelf;
    this.out = out;
    const own = Number(s.TDX_POINTS_2) > 0,
      add = (name: Name, purse: Name, id?: string, secret?: string) => {
        if (id?.trim() && secret?.trim()) this.keys.push({ name, purse, id: id.trim(), secret: secret.trim() });
      };
    add('main', 'main', s.TDX_CLIENT_ID, s.TDX_CLIENT_SECRET);
    add('spare', own ? 'spare' : 'main', s.TDX_CLIENT_ID_2, s.TDX_CLIENT_SECRET_2);
    this.budgets = { main: HUB.points, spare: own ? Number(s.TDX_POINTS_2) : 0 };
  }
  private state(k: Key): State {
    const s = this.shelf.get<State>(`key-${k.name}`);
    return s?.of === mark(k) ? s! : {};
  }
  private set(k: Key, s: State) {
    this.shelf.put(`key-${k.name}`, { ...s, of: mark(k) });
  }
  /** The key to use now: the first that is not refused, or whose time to be tried again has come. */
  private current(): Key | null {
    const now = this.out.now(),
      ok = (k: Key) => {
        const b = this.state(k).bad;
        return !b || now >= b.retry || (b.why === 'spent' && b.month !== monthNow(now));
      };
    return this.keys.find(ok) ?? null;
  }
  usage(purse: Name = this.current()?.purse ?? 'main'): Usage {
    const u = this.shelf.get<Usage>(`usage-${purse}`),
      now = this.out.now(),
      m = u?.month === monthNow(now) ? u : { month: monthNow(now), calls: 0, bytes: 0 };
    return m.day === dayNow(now) ? m : { ...m, day: dayNow(now), dayCalls: 0, dayBytes: 0 };
  }
  /** Points of the purse in use: spent this month, and what there is. */
  purse(): { used: number; of: number } {
    const p = this.current()?.purse ?? 'main';
    return { used: points(this.usage(p)), of: this.budgets[p] };
  }
  /** For /api/health: which key is in use and why, never the key itself. */
  report() {
    const k = this.current(),
      say = (x: Key) => {
        const b = this.state(x).bad;
        return b ? { ok: false, why: b.why, since: Math.round(b.since / 1000) } : { ok: true };
      };
    return { using: k?.name ?? 'none', ...Object.fromEntries(this.keys.map((x) => [x.name, say(x)])) };
  }
  /** Whether `n` more calls fit into this minute. */
  room(n = 1): boolean {
    const k = this.current();
    if (!k) return false;
    this.times[k.name] = this.times[k.name].filter((t) => this.out.now() - t < 60_000);
    return this.times[k.name].length + n <= HUB.calls;
  }
  private count(k: Key, bytes: number) {
    const u = this.usage(k.purse);
    this.shelf.put(`usage-${k.purse}`, {
      ...u,
      calls: u.calls + 1,
      bytes: u.bytes + bytes,
      dayCalls: (u.dayCalls ?? 0) + 1,
      dayBytes: (u.dayBytes ?? 0) + bytes,
    });
    this.onspend(1 / 1500 + bytes / 150e6);
  }
  private refuse(k: Key, why: 'auth' | 'spent') {
    const now = this.out.now(),
      was = this.state(k).bad,
      next = { why, since: was?.why === why ? was.since : now, retry: now + HUB.keyAgain, month: monthNow(now) };
    this.set(k, { bad: next });
    if (was?.why !== why)
      this.out.log({ event: 'key', key: k.name, ok: false, why, now: this.current()?.name ?? 'none' });
  }
  private async ask(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.out.fetch(url, { ...init, signal: AbortSignal.timeout(HUB.timeout) });
    } catch {
      throw new TdxTrouble('down', 'no answer');
    }
  }
  /** A token lives a day; it is kept and used again, as TDX asks. */
  private async token(k: Key): Promise<string> {
    const s = this.state(k),
      now = this.out.now();
    if (s.token && (s.until ?? 0) > now + 60_000 && !s.bad) return s.token;
    this.signing[k.name] ??= this.signIn(k, now).finally(() => delete this.signing[k.name]);
    return this.signing[k.name]!;
  }
  /** Several questions at once need one sign-in. */
  private signing: Partial<Record<Name, Promise<string>>> = {};
  private async signIn(k: Key, now: number): Promise<string> {
    const r = await this.ask(`${URLS.tdx}/auth/realms/TDXConnect/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: k.id,
        client_secret: k.secret,
      }).toString(),
    });
    if (r.status === 400 || r.status === 401) throw new TdxTrouble('auth');
    if (r.status === 429) throw new TdxTrouble('busy');
    if (!r.ok) throw new TdxTrouble('down', `sign-in ${r.status}`);
    const j = (await r.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!j?.access_token) throw new TdxTrouble('down', 'sign-in');
    this.set(k, { ...this.state(k), token: j.access_token, until: now + (j.expires_in ?? 3600) * 1000 });
    return j.access_token;
  }
  private async with(k: Key, path: string): Promise<unknown> {
    let r: Response | null = null;
    for (let n = 0; n < 2; n++) {
      const token = await this.token(k);
      this.times[k.name].push(this.out.now());
      r = await this.ask(`${URLS.tdx}/api/basic/${path}`, { headers: { authorization: `Bearer ${token}` } });
      if (r.status !== 401) break;
      this.set(k, { bad: this.state(k).bad }); // the token has run out: sign in once more
      this.count(k, 0);
    }
    const body = await r!.text();
    // TDX does not say whether it counts what is sent or what comes out of it: the larger of the two
    this.count(k, body.length * 1.05);
    if (r!.status === 401) throw new TdxTrouble('auth');
    if (r!.status === 403) throw new TdxTrouble('spent');
    if (r!.status === 429) throw new TdxTrouble('busy');
    if (!r!.ok) throw new TdxTrouble('down', `HTTP ${r!.status}`);
    let j: unknown;
    try {
      j = JSON.parse(body);
    } catch {
      throw new TdxTrouble('down', 'not JSON');
    }
    const s = this.state(k);
    if (s.bad) {
      this.set(k, { token: s.token, until: s.until });
      this.out.log({ event: 'key', key: k.name, ok: true, now: this.current()?.name ?? 'none' });
    }
    return j;
  }
  /** Asks TDX with the key in use; when that one is refused the other takes over at once. */
  async get(path: string): Promise<unknown> {
    for (let n = 0; n <= this.keys.length; n++) {
      const k = this.current();
      if (!k) break;
      try {
        return await this.with(k, path);
      } catch (e) {
        if (!(e instanceof TdxTrouble) || (e.kind !== 'auth' && e.kind !== 'spent')) throw e;
        this.refuse(k, e.kind);
        // out of points: another key of the same account has none either
        if (e.kind === 'spent') for (const o of this.keys) if (o !== k && o.purse === k.purse) this.refuse(o, 'spent');
      }
    }
    throw new TdxTrouble(this.keys.length ? (this.worst() ?? 'none') : 'none');
  }
  /** Why there is no key to ask with. */
  worst(): 'auth' | 'spent' | null {
    const why = this.keys.map((k) => this.state(k).bad?.why);
    return why.includes('spent') ? 'spent' : why.includes('auth') ? 'auth' : null;
  }
  get any() {
    return this.keys.length > 0;
  }
  get usable() {
    return this.current() !== null;
  }
}

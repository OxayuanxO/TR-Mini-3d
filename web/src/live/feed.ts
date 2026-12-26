// When to ask. The site's service says itself when it is worth asking again; when it does not answer, the waits grow. A visitor's own key
// adds a board of its own on top. Nothing is asked while the page is hidden (animation frames stop) or shows another time.
import { nowMs } from '../core/now.ts';
import { TdxError } from '../../../shared/tdx.ts';
import type { Mode, State } from '../../../shared/live.ts';
import { HUB, LIVE } from '../../../shared/config.ts';
import { note } from './errors.ts';
import { askSite, boardOf, noticesOf, OwnKey, savedKey, type LiveState, type Notices } from './live.ts';

export interface Sinks {
  board(s: LiveState): void;
  notices(n: Notices): void;
  /** Something changed that people may want to read about. */ change(): void;
}
/** What the page is doing, as far as it matters for how often to ask. */
export interface Look {
  /** Nobody has touched it for a while. */ idle: boolean;
  /** No train is under way. */ quiet: boolean;
  /** A line is closed or trains are cancelled. */ urgent: boolean;
}
export class Feed {
  private out: Sinks;
  /** The service: its last word on itself, failures in a row, when to ask next. */
  site: { state: State | null; mode: Mode; fails: number; why: string; every: number } = {
    state: null,
    mode: 'calm',
    fails: 0,
    why: '',
    every: 0,
  };
  private had: LiveState | null = null;
  private siteAt = 0;
  private siteBusy = false;
  /** The visitor's own key, and why it is not used any more. */
  own: { key: OwnKey | null; why: string } = { key: null, why: '' };
  private boardAt = 0;
  private boardBusy = false;
  private notesAt = 0;
  private notesBusy = false;
  constructor(out: Sinks) {
    this.out = out;
    this.useKey();
  }
  /** Takes the key that is saved in this browser, or none. */
  useKey() {
    const k = savedKey();
    this.own = { key: k ? new OwnKey(k) : null, why: '' };
    this.boardAt = this.notesAt = 0;
  }
  /** Whether live data can be hoped for at all. */
  get hope() {
    return !!this.own.key || (!this.site.fails && this.site.state !== 'off');
  }
  /** Once a second. `seconds`, `platforms`: what the visitor chose for the own key. */
  tick(look: Look, options: { seconds: number; platforms: boolean }) {
    const now = nowMs();
    if (!this.siteBusy && now >= this.siteAt) void this.ask(look);
    const { key } = this.own;
    if (!key) return;
    if (!look.quiet && !this.boardBusy && now >= this.boardAt) {
      const every = options.seconds * 1000 * key.slower * (look.idle ? 5 : 1);
      this.boardAt = now + every;
      this.boardBusy = true;
      key
        .board(every - 5000, options.platforms)
        .then(
          (s) => this.out.board({ ...s, every }),
          (e) => {
            this.failed(e);
            this.boardAt = Math.max(this.boardAt, nowMs() + 30_000);
          },
        )
        .finally(() => {
          this.boardBusy = false;
          this.out.change();
        });
    }
    if (this.site.fails && !this.notesBusy && now >= this.notesAt) {
      const gap = (look.urgent ? LIVE.noticesUrgent : LIVE.noticesEvery) * key.slower;
      this.notesAt = now + gap;
      this.notesBusy = true;
      key
        .notices(gap - 10_000)
        .then(
          (n) => {
            if (this.site.fails) this.out.notices(n);
          },
          (e) => this.failed(e),
        )
        .finally(() => {
          this.notesBusy = false;
          this.out.change();
        });
    }
  }
  private failed(e: unknown) {
    const m = e instanceof TdxError ? e.message : '連不上 TDX';
    note(`自己的金鑰：${m}`);
    if (e instanceof TdxError && e.fatal) this.own = { key: null, why: m };
  }
  private async ask(look: Look) {
    this.siteBusy = true;
    const { site } = this;
    try {
      const a = await askSite(this.had ? Math.round(this.had.at / 1000) : 0),
        b = boardOf(a, this.had);
      Object.assign(site, { state: a.state, mode: a.mode, fails: 0, why: '', every: a.every * 1000 });
      if (b) {
        this.had = b;
        this.out.board(b);
      }
      this.out.notices(noticesOf(a));
      // everybody a little differently, so that they do not all come at once
      const wait = Math.max(a.next, look.idle ? 300 : 0);
      this.siteAt = nowMs() + wait * 1000 + Math.random() * Math.min(10_000, wait * 100) + (wait > 10 ? 2000 : 0);
    } catch (e) {
      site.fails++;
      site.why = (e as Error).message;
      note(site.why);
      this.siteAt = nowMs() + HUB.waits[Math.min(site.fails, HUB.waits.length) - 1] * (1 + Math.random() * 0.1);
    } finally {
      this.siteBusy = false;
      this.out.change();
    }
  }
  /** Asks at once: after a change of settings, or when somebody presses the button. */
  again() {
    this.siteAt = this.boardAt = 0;
  }
}

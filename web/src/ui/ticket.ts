// Tickets and stored-value cards: which trains take a card, and what a journey costs either way.
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { getJson } from '../core/http.ts';
import { cardFare, type CardRates } from '../../../shared/fare.ts';

export interface Rules {
  checked: string;
  /** Day the fare table was last fetched; done by itself every week. */ fares?: string;
  effective: string;
  source: string;
  url: string;
  no: { typeCodes: Record<string, string>; typeNames: Record<string, string>; notes: Record<string, string> };
  notForSale: { notes: string[] };
  express: string[];
  rates: CardRates;
  fare: string;
  tpass: string;
}
/** One train of a journey: from its i-th to its j-th call. */
export interface Part {
  run: Run;
  i: number;
  j: number;
}
let rules: Rules | null = null,
  asked: Promise<Rules | null> | null = null;
export const loadRules = () =>
  (asked ??= getJson<Rules>('ticket-rules.json')
    .then((x) => (rules = x))
    .catch(() => {
      asked = null;
      return null;
    }));

const code = (app: App, run: Run) => app.data.types[app.data.known(run.train.cls)]?.code ?? '',
  table = new Map<string, Promise<Record<string, number[]> | null>>();
const fares = (from: string) =>
  table.get(from) ??
  table
    .set(
      from,
      getJson<Record<string, number[]>>(`fares/${from}.json`).catch(() => {
        table.delete(from);
        return null;
      }),
    )
    .get(from)!;
/** Which column of the fare table: 0 自強, 1 莒光, 2 區間車, 3 普快車. */
export const grade = (app: App, run: Run): number | undefined =>
  (({ 11: 0, 1: 0, 2: 0, 3: 0, 4: 1, 5: 2, 6: 2, 10: 2, 7: 3 }) as Record<string, number>)[code(app, run)];
const kmOf = (app: App, { run, i, j }: Part) => {
  const c = run.train.calls;
  let km = 0;
  for (let k = i; k < j; k++) km += app.data.net.section.get(`${c[k].c}>${c[k + 1].c}`)?.s.km ?? 0;
  return km;
};

/** What keeps a card off this train, in TRA's words; '' when it may be used; null while the rules are not loaded. */
export function noCard(app: App, run: Run): string | null {
  const t = app.data.types[run.train.cls];
  if (!rules || !t) return null;
  const { no } = rules,
    by = (list: Record<string, string>, text = '') => Object.entries(list).find(([k]) => text.includes(k))?.[1];
  return no.typeCodes[t.code] ?? by(no.notes, run.note) ?? by(no.typeNames, t.name) ?? '';
}
/** Kept off because of its kind, not because it is chartered or sold as a tour: a ticket for it can be bought. */
export const ordinary = (app: App, run: Run) =>
  !!rules?.no.typeCodes[code(app, run)] && !Object.keys(rules.no.notes).some((n) => run.note?.includes(n));
export const notSold = (run: Run) => !!rules?.notForSale.notes.some((n) => run.note?.includes(n));

/** Trains without reserved seats share one ticket for the whole stretch (旅客運送契約 第十三點), as long as nothing is ridden twice. */
function tickets(app: App, parts: Part[]): Part[][] {
  const open = (p: Part) => (grade(app, p.run) ?? 0) >= 2,
    onward = (l: Part[]) => {
      const c = l.flatMap((p, k) => p.run.train.calls.slice(p.i + (k ? 1 : 0), p.j + 1).map((x) => x.c));
      return new Set(c).size === c.length;
    },
    out: Part[][] = [];
  for (const p of parts) {
    const g = out.at(-1);
    if (g && open(p) && g.every(open) && onward([...g, p])) g.push(p);
    else out.push([p]);
  }
  return out;
}
/** Official adult fares for the way these trains really go round the island, and how many tickets that takes. */
export async function ticketPrice(app: App, parts: Part[]): Promise<{ price: number; count: number } | null> {
  const each = await Promise.all(
    tickets(app, parts).map(async (l) => {
      const a = l[0],
        b = l.at(-1)!,
        row = (await fares(a.run.train.calls[a.i].c))?.[b.run.train.calls[b.j].c],
        grades = l.map((p) => grade(app, p.run));
      if (!row || grades.includes(undefined)) return null;
      const km = l.reduce((n, p) => n + kmOf(app, p), 0),
        at = row[1] && row[6] ? (Math.abs(row[0] - km) <= Math.abs(row[5] - km) ? 0 : 5) : row[1] ? 0 : 5;
      return row[at + 1 + Math.min(...(grades as number[]))] || null;
    }),
  );
  return each.includes(null) ? null : { price: (each as number[]).reduce((n, p) => n + p, 0), count: each.length };
}
/** The same with a card, from gate to gate; null when one of the trains does not take it. */
export async function cardPrice(app: App, parts: Part[]): Promise<{ price: number; about: boolean } | null> {
  if (!rules || parts.some((p) => noCard(app, p.run) !== '')) return null;
  const a = parts[0],
    b = parts.at(-1)!,
    row = (await fares(a.run.train.calls[a.i].c))?.[b.run.train.calls[b.j].c];
  if (!row) return null;
  if (
    rules.rates.unknown &&
    parts.some((p) => rules!.express.includes(code(app, p.run))) &&
    Math.min(row[0] || Infinity, row[5] || Infinity) > rules.rates.whole
  )
    return null; // the fares have changed and what a card pays on top is not known
  const at = row[3] && row[8] ? (row[0] <= row[5] ? 0 : 5) : row[3] ? 0 : 5,
    local = row[at + 3],
    own = rules.express;
  if (!local) return null; // cards are charged by the shortest way
  return cardFare(
    rules.rates,
    local,
    row[at],
    parts.map((p) => ({ km: kmOf(app, p), express: own.includes(code(app, p.run)) })),
  );
}

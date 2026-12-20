// `env` is filled in by Vite; the checks import this file under plain Node, where it does not exist.
const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
declare const __DATA__: string;
const mark = typeof __DATA__ === 'string' && __DATA__ ? `?v=${__DATA__}` : '';
/** Reads one of the site's own data files. */
export async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${base}data/${path}${mark}`);
  if (!r.ok) throw new Error(`讀取 ${path} 失敗（HTTP ${r.status}）`);
  return r.json();
}

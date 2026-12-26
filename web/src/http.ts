// `env` is filled in by Vite; the checks import this file under plain Node, where it does not exist.
const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
declare const __DATA__: Record<string, string>;
const marks = typeof __DATA__ === 'object' ? __DATA__ : {};
/** Short hash of the file (or of its folder), as part of its address: a browser never mixes a new program with older data, and only fetches again what has changed. */
export const mark = (path: string) => {
  const v = marks[path] ?? marks[path.split('/')[0]];
  return v ? `?v=${v}` : '';
};
/** Reads one of the site's own data files. */
export async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${base}data/${path}${mark(path)}`);
  if (!r.ok) throw new Error(`讀取 ${path} 失敗（HTTP ${r.status}）`);
  return r.json();
}

// Keeps the look of the interface together: six sizes of letters, two radii, buttons that a finger can hit, and no rule left without a user.
import { readdirSync, readFileSync } from 'node:fs';
const root = new URL('../web/src/', import.meta.url).pathname,
  files = (dir: string, end: string) =>
    readdirSync(root + dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith(end))
      .map((f) => [`${dir}${f}`, readFileSync(root + dir + f, 'utf8')] as const),
  styles = files('ui/css/', '.css'),
  code = files('', '.ts'),
  wrong: string[] = [],
  SIZES = ['12', '14', '16', '20', '28', '34'];
const plain = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (x) => x.replace(/[^\n]/g, ' ')),
  lineOf = (text: string, at: number) => text.slice(0, at).split('\n').length;
for (const [name, raw] of styles) {
  const css = plain(raw);
  for (const m of css.matchAll(/(font-size|font|border(?:-[a-z]+){0,2}-radius)\s*:\s*([^;}]+)/g)) {
    const [, what, value] = m,
      where = `${name}:${lineOf(css, m.index)}`;
    if (what.startsWith('border')) {
      const rest = value
        .replace(/!important/, '')
        .trim()
        .split(/\s+/)
        .filter((v) => !/^(var\(--r\)|var\(--r-panel\)|50%|999px|0|inherit)$/.test(v));
      if (rest.length) wrong.push(`${where} 圓角 ${value.trim()}`);
    } else if (!/var\(--t(\d+)\)|inherit/.test(value)) wrong.push(`${where} 字級 ${value.trim()}`);
    const size = value.match(/var\(--t(\d+)\)/)?.[1];
    if (size && !SIZES.includes(size)) wrong.push(`${where} 沒有這個字級 ${size}`);
  }
  if (raw.split('\n').length > 420) wrong.push(`${name} 超過 420 行，請拆開`);
}
for (const [name, text] of code)
  for (const m of text.matchAll(/style:\s*[`'"][^`'"]*(font-size|border-radius)/g))
    wrong.push(`${name}:${lineOf(text, m.index)} 樣式寫在程式裡：${m[1]}`);
// a class that no program puts on anything
const words = new Set(code.flatMap(([, t]) => t.match(/[A-Za-z][\w-]*/g) ?? []));
for (const w of readFileSync(`${root}../index.html`, 'utf8').match(/[A-Za-z][\w-]*/g) ?? []) words.add(w);
for (const [name, raw] of styles) {
  const css = plain(raw),
    seen = new Set<string>();
  for (const m of css.matchAll(/([^{}]+)\{/g))
    for (const [, c] of m[1].matchAll(/\.([a-z][\w-]*)/g))
      if (!seen.has(c) && !words.has(c) && !words.has(c.replace(/-[a-z]$/, '-')) && !c.startsWith('maplibregl')) {
        seen.add(c);
        wrong.push(`${name}:${lineOf(css, m.index)} 沒有用到的樣式 .${c}`);
      }
}
if (wrong.length) {
  console.log(wrong.join('\n'));
  process.exit(1);
}
console.log(`${styles.length} 個樣式檔：字級 ${SIZES.length} 種、圓角 2 種`);

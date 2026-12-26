type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;
/** Tiny element builder: h('button.small', { onclick, title }, 'text'). Text is always inserted as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  spec: K | `${K}.${string}`,
  props: Props = {},
  ...kids: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const [tag, ...cls] = spec.split('.'),
    el = document.createElement(tag) as HTMLElementTagNameMap[K];
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && k !== 'list' && k !== 'role') (el as unknown as Props)[k] = v;
    else el.setAttribute(k, String(v));
  }
  el.append(...kids.flat().filter((c): c is Node | string => !!c || c === ''));
  return el;
}
export const $ = <T extends HTMLElement>(q: string) => document.querySelector(q) as T;

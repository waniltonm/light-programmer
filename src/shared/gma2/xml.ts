/** Leitor de XML pequeno e estrito. Guarda a posição de cada elemento, para alterar só o necessário. */
export interface El { name: string; attrs: Record<string, string>; children: El[]; text: string; start: number; end: number; open: number }
export class BadFile extends Error {}
const LIMIT = { nodes: 3_000_000, depth: 64 };
const ENT: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const code = (n: number) => { if (!(n === 9 || n === 10 || n === 13 || (n >= 32 && n <= 0xd7ff) || (n >= 0xe000 && n <= 0x10ffff && n !== 0xfffe && n !== 0xffff))) throw new BadFile('O XML tem um caractere inválido.'); return String.fromCodePoint(n); };
const decode = (s: string) => (s.includes('&') ? s.replace(/&([^;\s&]*)(;?)/g, (_m, k: string, end: string) => { if (!end) throw new BadFile('O XML tem um "&" solto.'); if (ENT[k]) return ENT[k]; const d = /^#(?:x([0-9a-f]{1,6})|(\d{1,7}))$/i.exec(k); if (!d) throw new BadFile(`O XML usa a entidade "&${k.slice(0, 20)};", que não é aceita.`); return code(d[1] ? parseInt(d[1], 16) : +d[2]); }) : s);

/** A grandMA2 grava sempre em UTF-8. Outros formatos são recusados em vez de adivinhados. */
export function decodeUtf8(b: Uint8Array): string {
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff) || (b[0] === 0x3c && b[1] === 0) || (b[0] === 0 && b[1] === 0x3c)) throw new BadFile('O arquivo está em UTF-16. A grandMA2 grava em UTF-8, então ele não é um export original.');
  let t: string; try { t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b); } catch { throw new BadFile('O arquivo não é um texto UTF-8 válido.'); }
  if (t.includes('\0')) throw new BadFile('O arquivo tem bytes nulos e não é um XML válido.');
  const d = /^\uFEFF?<\?xml\s[^>]*?encoding\s*=\s*["']([^"']+)/.exec(t); if (d && !/^utf-?8$/i.test(d[1])) throw new BadFile(`O XML declara a codificação ${d[1]}. A grandMA2 usa UTF-8.`);
  return t;
}
export function parseXml(t: string): El {
  let i = t.charCodeAt(0) === 0xfeff ? 1 : 0, nodes = 0, root: El | undefined; const stack: El[] = [], NAME = /[A-Za-z_][\w.\-:]*/y, WS = /\s*/y, ATTR = /\s+([A-Za-z_][\w.\-:]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  const until = (s: string, what: string) => { const e = t.indexOf(s, i); if (e < 0) throw new BadFile(`O XML termina no meio de ${what}.`); return e; };
  while (i < t.length) {
    if (t[i] !== '<') { let e = t.indexOf('<', i); if (e < 0) e = t.length; const s = t.slice(i, e), top = stack.at(-1); if (top) { if (s.trim()) top.text += decode(s); } else if (s.trim()) throw new BadFile('Há texto fora do elemento principal do XML.'); i = e; continue; }
    if (t.startsWith('<!--', i)) { i = until('-->', 'um comentário') + 3; continue; }
    if (t.startsWith('<?', i)) { i = until('?>', 'uma instrução') + 2; continue; }
    if (t.startsWith('<![CDATA[', i)) { const e = until(']]>', 'um bloco CDATA'); if (!stack.length) throw new BadFile('O XML está malformado.'); stack.at(-1)!.text += t.slice(i + 9, e); i = e + 3; continue; }
    if (t.startsWith('<!', i)) throw new BadFile('O XML tem DOCTYPE ou ENTITY. Exports da grandMA2 não usam isso, e o arquivo foi recusado por segurança.');
    if (t[i + 1] === '/') { NAME.lastIndex = i + 2; const n = NAME.exec(t)?.[0], top = stack.pop(); if (!n || !top || top.name !== n) throw new BadFile(`O XML está malformado: fechamento inesperado de "${n ?? '?'}".`); WS.lastIndex = NAME.lastIndex; WS.exec(t); if (t[WS.lastIndex] !== '>') throw new BadFile('O XML está malformado.'); i = WS.lastIndex + 1; top.end = i; continue; }
    if (root && !stack.length) throw new BadFile('O XML tem mais de um elemento principal.');
    const start = i; NAME.lastIndex = i + 1; const name = NAME.exec(t)?.[0]; if (!name) throw new BadFile('O XML está malformado.'); i = NAME.lastIndex; const attrs: Record<string, string> = Object.create(null);
    for (;;) { ATTR.lastIndex = i; const m = ATTR.exec(t); if (!m) break; if (m[1] in attrs) throw new BadFile(`O XML repete o atributo "${m[1]}".`); attrs[m[1]] = decode(m[2] ?? m[3] ?? ''); i = ATTR.lastIndex; }
    WS.lastIndex = i; WS.exec(t); i = WS.lastIndex; const self = t.startsWith('/>', i); if (!self && t[i] !== '>') throw new BadFile(`O XML está malformado no elemento "${name}".`); i += self ? 2 : 1;
    if (++nodes > LIMIT.nodes || stack.length > LIMIT.depth) throw new BadFile('O XML é grande ou profundo demais para ser lido com segurança.');
    const el: El = { name, attrs, children: [], text: '', start, open: i, end: i }; if (stack.length) stack.at(-1)!.children.push(el); else root = el; if (!self) stack.push(el);
  }
  if (stack.length || !root) throw new BadFile(root ? `O XML termina sem fechar "${stack.at(-1)!.name}".` : 'O arquivo não tem conteúdo XML.');
  return root;
}
export const kids = (e: El | undefined, n: string) => e?.children.filter(c => c.name === n) ?? [];
export const kid = (e: El | undefined, n: string) => e?.children.find(c => c.name === n);
export const isNil = (e: El) => e.attrs['xsi:nil'] === 'true';
export function walk(e: El, f: (e: El, path: string) => void, path = '') { const p = path ? `${path}/${e.name}` : e.name; f(e, p); for (const c of e.children) walk(c, f, p); }
export const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');

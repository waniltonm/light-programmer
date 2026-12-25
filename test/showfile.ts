/** Monta um show binário sintético com a estrutura observada em shows reais. Só para testes: não abre na mesa. */
type Node = (at: number) => Buffer;
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const rec = (id: number, ...parts: (Buffer | Node)[]): Node => at => { let o = at + 12; const out = parts.map(p => { const b = typeof p === 'function' ? p(o) : p; o += b.length; return b; }); return Buffer.concat([u32(id), u32(o), u32(0), ...out]); };
const many = (list: (Node | null)[]): Node => at => { let o = at + 4; const out: Buffer[] = [u32(list.length)]; for (const n of list) { const b = n ? n(o) : u32(0); out.push(b); o += b.length; } return Buffer.concat(out); };
const text = (s: string) => Buffer.concat([u32(Buffer.byteLength(s)), Buffer.from(s)]);
const named = (id: number, name: string, ...rest: (Buffer | Node)[]) => rec(id, Buffer.alloc(16), u32(0x10000), Buffer.alloc(12), text(name), ...rest), box = (id: number, pad: number, list: (Node | null)[]) => rec(id, Buffer.alloc(pad), many(list));
const hist = (v: number[], name: string, day: number) => rec(258, Buffer.alloc(24), Buffer.from(v), u32(0), u32(3600), u32(day + 719528), text(name));
export function fakeShow(v = [50, 60, 9, 3], extra: Node[] = []): Buffer {
  const seq = named(93, 'Abertura', many([null, rec(95, Buffer.alloc(40)), rec(95, Buffer.alloc(40))]));
  const roots = [box(2, 24, [hist([18, 60, 9, 3], 'novo', 18000), hist(v, 'turnê', 19000)]), rec(27, Buffer.alloc(40)), box(73, 24, [box(74, 32, [named(75, 'Beams'), null, named(75, 'Wash')])]), box(87, 24, [box(88, 32, [null, named(89, 'Liga')])]), box(91, 24, [box(92, 32, [seq])]), ...extra, rec(151, Buffer.alloc(8))];
  let b: Buffer = Buffer.concat([Buffer.from('MA DATA\0'), Buffer.from(v)]); for (const r of roots) b = Buffer.concat([b, r(b.length)]); return b;
}

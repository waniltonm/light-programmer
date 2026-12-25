export const BLOCK = 128;
export type DmxFrame = [block: number, values: number[]][];
/** Lê o DMX que a mesa calcula. A mesa corta linhas perto de 500 letras, por isso cada bloco vai em uma linha. */
export const readCommand = (tag: string, from: number, to: number) => `LUA "local g,f=gma.show.getdmx,string.format for b=${Math.trunc(from)},${Math.trunc(to)} do local t={} for i=1,${BLOCK} do t[i]=f('%02x',g(b*${BLOCK}+i) or 0) end gma.feedback('${tag}:'..b..':'..table.concat(t)..'#') end"`;
export function parseFrame(text: string, tag: string): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const m of text.matchAll(new RegExp(`${tag}:(\\d+):([0-9a-f]{${BLOCK * 2}})#`, 'g'))) out.set(+m[1], m[2].match(/../g)!.map(h => parseInt(h, 16)));
  return out;
}
/** Agrupa blocos vizinhos em comandos de até 8 blocos. */
export function runs(blocks: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const b of [...new Set(blocks)].sort((x, y) => x - y)) { const l = out.at(-1); if (l && b === l[1] + 1 && b - l[0] < 8) l[1] = b; else out.push([b, b]); }
  return out;
}

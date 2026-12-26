import type { Fixture, Profile } from './types.ts';
import { parsePatch } from './ma.ts';
import type { DeskType } from './patch.ts';

/** Um aparelho do patch da mesa. foot = canais do tipo, quando a mesa informou. */
export interface DeskRow { fid: number; universe: number; address: number; type: string; foot?: number }
/** same = o mesmo aparelho dos dois lados; absent = a mesa não tem esse ID; other = o ID existe lá, mas é outro aparelho. */
export type Match = 'same' | 'absent' | 'other';
const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Lê a resposta de "List Fixture". Lista vazia = a mesa não tem aparelhos. null = a mesa não informou o patch. */
export function readRows(reply: string, types: DeskType[] = []): DeskRow[] | null {
  const foot = new Map(types.map(t => [words(`${t.name} ${t.mode}`).join(' '), t.footprint])), rows = parsePatch(reply).map(r => ({ fid: r.fid, universe: r.universe, address: r.address, type: r.type, foot: foot.get(words(r.type).join(' ')) || undefined }));
  return rows.length || /NO OBJECTS FOUND/i.test(reply) ? rows : null;
}
/** Mesmo ID não basta: um projeto novo começa no 1, e a mesa pode ter outro aparelho nesse número. */
export function matchDesk(f: Fixture, p: Profile | undefined, d: DeskRow | undefined): Match {
  if (!d) return 'absent'; if (!p) return 'other';
  if (d.foot !== undefined && d.foot !== p.footprint && d.foot !== Math.max(0, ...p.channels.map(c => Math.max(c.coarse, c.fine ?? 0)))) return 'other';
  if (d.universe === f.universe && d.address === f.address) return 'same';
  const t = new Set(words(d.type)), m = words(p.model); return m.length && m.every(w => t.has(w)) ? 'same' : 'other';
}

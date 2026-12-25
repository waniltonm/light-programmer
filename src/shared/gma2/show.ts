import type { Ver } from './versions.ts';
import { cmp4 } from './versions.ts';
import { BadFile } from './xml.ts';
/**
 * Leitor do show binário da grandMA2, já descompactado. O formato é fechado e não documentado pela MA.
 * O que está aqui foi conferido em shows reais 3.9.60 e 3.9.61: tudo é validado contra o tamanho do arquivo,
 * e o que não encaixa exatamente fica como desconhecido. O leitor nunca grava e nunca executa nada.
 * Patch adaptado de technickirl/lighting-network-tools (MIT). Seções e classes conforme o estudo de
 * zxcPlaton/GrandMA_for_Arch_Linux (MIT).
 */
interface Rec { id: number; at: number; body: number; end: number }
export interface History { version: Ver; name: string; date: string | null }
export interface PatchRow { layer: string; name: string; fid: number; cid: number; universe: number; address: number; type: string; mode: string; pos?: { x: number; y: number; z: number }; dynamic?: boolean }
export interface Named { number: string | number; name: string; cues?: number }
export interface Count { n: number | null; items: Named[]; note?: string }
export interface ShowInfo { version: Ver; exact: boolean; sections: { id: number; name: string; bytes: number }[]; unknown: number[]; history: History[]; saved: string | null; patch: PatchRow[]; types: string[]; counts: Record<string, Count>; plugins: number; notes: string[] }

export const CLASS: Record<number, string> = { 2: 'Início e histórico', 3: 'Configuração de tempo', 4: 'Configurações globais', 5: 'Som', 7: 'Protocolos de rede', 17: 'Rede', 27: 'Patch e setup', 62: 'Presets', 66: 'Filtros', 67: 'Worlds', 72: 'Programmer', 73: 'Grupos', 77: 'Forms', 79: 'Efeitos', 87: 'Macros', 91: 'Sequences', 97: 'Masters', 100: 'Highlight', 101: 'Páginas e executores', 103: 'Páginas de canais', 106: 'Playbacks ativos', 107: 'Songs', 109: 'Agenda', 111: 'Timecodes', 113: 'Remotes', 116: 'Perfis de usuário', 149: 'Usuários', 151: 'Fim do show', 152: 'Vídeo', 196: 'Gels', 203: 'NDP', 224: 'MIDI', 229: 'Configurações do show', 230: 'Configurações locais', 261: 'Plugins', 268: 'CITP', 280: 'Gravações', 282: 'Snapshots DMX', 285: 'PSN', 290: 'Imagens', 295: 'Estado do timecode', 296: 'Timers', 299: 'Layouts', 303: 'Mensagens', 320: 'RDM' };
const latin = (b: Uint8Array) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('latin1').decode(b); } };

export function showVersion(d: Uint8Array): Ver {
  if (d.length < 12 || latin(d.subarray(0, 7)) !== 'MA DATA' || d[7] !== 0) throw new BadFile('O conteúdo não é um show da grandMA2.');
  // Shows antigos guardam o número em outro arranjo: major no terceiro byte e minor*100+stream nos dois primeiros.
  if (d[11]) return { major: d[11], minor: d[10], stream: d[9], build: d[8] };
  const n = d[8] + d[9] * 256; return { major: d[10], minor: Math.floor(n / 100), stream: n % 100, build: 0 };
}
export function readShow(d: Uint8Array): ShowInfo {
  const version = showVersion(d), v = new DataView(d.buffer, d.byteOffset, d.byteLength), wide = cmp4(version, { major: 2, minor: 7, stream: 83, build: 0 }) >= 0, H = wide ? 12 : 8, notes: string[] = [];
  const u = (o: number) => (o >= 0 && o + 4 <= d.length ? v.getUint32(o, true) : 0), end = (o: number) => (wide ? (u(o + 8) ? Infinity : u(o + 4)) : u(o + 4));
  const str = (o: number, max = 128): [string, number] | null => { const n = u(o); if (o + 4 + n > d.length || n > max) return null; const b = d.subarray(o + 4, o + 4 + n); let e = n; while (e && b[e - 1] === 0) e--; for (let i = 0; i < e; i++) if (b[i] < 32 && b[i] !== 9) return null; return [latin(b.subarray(0, e)), o + 4 + n]; };
  const roots: Rec[] = []; let o = 12, exact = true; while (o < d.length) { const e = end(o); if (o + H > d.length || !(e >= o + H) || e > d.length || roots.length > 4000) { exact = false; break; } roots.push({ id: u(o), at: o, body: o + H, end: e }); o = e; }
  if (!exact) notes.push('As seções do show não fecham exatamente. O arquivo pode estar incompleto ou ser de uma versão ainda não estudada.');
  /** Filhos de uma classe: só vale o bloco que termina exatamente no fim do pai. null = não reconhecido. */
  const children = (p: Rec | undefined, cls: number, span = 900): (Rec | null)[] | null => {
    if (!p) return null; const first = p.at + H + 24; let empty = false;
    for (let s = first; s + 4 <= p.end && s < p.at + span; s++) {
      const n = u(s); let q = s + 4, some = false, ok = n <= 100000; if (n === 0) { if (q === p.end) empty = true; continue; } const out: (Rec | null)[] = [];
      for (let i = 0; ok && i < n; i++) { if (q + 4 > p.end) { ok = false; break; } const id = u(q); if (!id) { out.push(null); q += 4; continue; } const e = end(q); if (id !== cls || !(e >= q + H) || e > p.end) { ok = false; break; } out.push({ id, at: q, body: q + H, end: e }); some = true; q = e; }
      if (ok && some && q === p.end) return out;
    }
    return empty ? [] : null;
  };
  /** Nome de um objeto de pool: cabeçalho, 16 bytes extras se marcado, tamanho e texto. */
  const name = (r: Rec) => { const b = r.body + 8, flags = u(b + 8); if (!(flags & 0x10000)) return ''; return str(b + 24 + (flags & 0x4000 ? 16 : 0))?.[0] ?? ''; };
  const root = (id: number) => roots.find(r => r.id === id), full = (a: (Rec | null)[] | null) => a?.flatMap(r => r ?? []) ?? null;
  const studied = exact && wide, na = (note: string): Count => ({ n: null, items: [], note });
  const pool = (collect: number, inner: number, cls: number, sub?: number): Count => {
    if (!root(collect)) return na('Seção não encontrada.'); const p = full(children(root(collect), inner)); if (!p?.length) return na('Estrutura não reconhecida.');
    const objs = children(p[0], cls); if (!objs) return na('Estrutura não reconhecida.');
    return { n: objs.filter(Boolean).length, items: objs.flatMap((r, i) => (r ? [{ number: i + 1, name: name(r), ...(sub ? { cues: full(children(r, sub))?.length } : {}) }] : [])) };
  };
  const counts: Record<string, Count> = {};
  if (studied) {
    counts.Grupos = pool(73, 74, 75); counts.Macros = pool(87, 88, 89); counts.Sequences = pool(91, 92, 93, 95); counts.Efeitos = pool(79, 80, 81); counts.Layouts = pool(299, 235, 75);
    const pc = full(children(root(62), 63))?.[0], types = pc && children(pc, 64);
    if (types) { const items = types.flatMap((t, k) => (t ? (children(t, 65) ?? []).flatMap((r, i) => (r ? [{ number: `${k}.${i + 1}`, name: name(r) }] : [])) : [])); counts.Presets = { n: items.length, items }; } else counts.Presets = na('Estrutura não reconhecida.');
    const pages = full(children(root(101), 103)), pg = pages?.[1] && children(pages[1], 104);
    if (pg) { const items = pg.flatMap((r, i) => (r ? [{ number: i + 1, name: name(r), cues: full(children(r, 105))?.length ?? 0 }] : [])); counts['Páginas'] = { n: items.length, items }; counts.Executores = { n: items.reduce((s, x) => s + (x.cues ?? 0), 0), items: [] }; } else counts['Páginas'] = na('Estrutura não reconhecida.');
    const tc = root(111), t = tc && children(tc, 112); counts.Timecodes = t ? { n: t.filter(Boolean).length, items: t.flatMap((r, i) => (r ? [{ number: i + 1, name: name(r) }] : [])) } : tc && tc.end - tc.at === 84 ? { n: 0, items: [] } : na('A seção tem conteúdo, mas a contagem não foi reconhecida.');
  }
  const plugins = full(children(root(261), 262))?.length ?? 0; if (studied) counts.Plugins = { n: plugins, items: [], note: 'O código Lua fica dentro do show e não foi executado.' };
  // Histórico: versão, nome do arquivo, dia (dias desde o ano 0) e segundos.
  const history: History[] = (studied ? full(children(root(2), 258)) ?? [] : []).flatMap(r => { const q = r.at + 36, n = str(q + 16, 256); if (!d[q + 3] || !n) return []; const day = u(q + 12) - 719528, sec = u(q + 8), date = day > 0 && day < 60000 && sec < 86400 ? new Date((day * 86400 + sec) * 1000).toISOString().slice(0, 19).replace('T', ' ') : null; return [{ version: { major: d[q + 3], minor: d[q + 2], stream: d[q + 1], build: d[q] }, name: n[0], date }]; });
  if (!studied) notes.push('Esta versão usa uma estrutura ainda não estudada. Só a versão e as seções foram lidas.');
  else if (version.major !== 3 || version.minor !== 9 || version.stream < 60 || version.stream > 61) notes.push('A leitura foi conferida em shows 3.9.60 e 3.9.61. Nesta versão, confira as contagens na mesa.');
  const { patch, types } = studied ? readPatch() : { patch: [], types: [] };
  return { version, exact, sections: roots.map(r => ({ id: r.id, name: CLASS[r.id] ?? `Seção ${r.id}`, bytes: r.end - r.at })), unknown: roots.filter(r => !CLASS[r.id]).map(r => r.id), history, saved: history.at(-1)?.date ?? null, patch, types, counts, plugins, notes };

  function readPatch(): { patch: PatchRow[]; types: string[] } {
    const s = root(27); if (!s) return { patch: [], types: [] }; const types: { name: string; mode: string }[] = [], patch: PatchRow[] = [];
    const find = (cls: number, f: (at: number) => boolean) => { for (let a = s.at; a + 40 <= s.end; a++) if (d[a] === cls && !d[a + 1] && !d[a + 2] && !d[a + 3] && end(a) <= s.end && end(a) > a && f(a)) return true; return false; };
    const named = (a: number) => !!(d[a + 0x16] & 1) && !!(d[a + 0x17] & 0x80);
    const type = (a: number) => { if (u(a) !== 0x23 || !named(a)) return null; const n = str(a + 0x24); if (!n?.[0]) return null; let q = n[1], m = ''; for (let i = 0; i < 4; i++) { const x = str(q); if (!x) return { name: n[0], mode: '' }; [m, q] = x; } return { name: n[0], mode: m }; };
    find(0x23, a => { for (let i = 8; i < 0x16; i++) if (d[a + i]) return false; if (!type(a)) return false; const seen = new Set<number>(); for (let q = a; !seen.has(q) && types.length < 10000; q = end(q)) { const t = type(q); if (!t) break; seen.add(q); types.push(t); } return true; });
    const rec = (a: number, cls: number) => { if (a + 40 > s.end || u(a) !== cls || !(d[a + 0x17] & 0x80)) return null; let q = a + 0x24, nm = ''; if (d[a + 0x16] & 1) { const x = str(q); if (!x) return null; [nm, q] = x; } const size = u(q); if (size > 65536 || q + 12 + size > s.end) return null; return { name: nm, a: u(q + 4), b: u(q + 8), size, end: q + 12 + size }; };
    find(0x2c, a => { const l = named(a) ? rec(a, 0x2c) : null; if (!l || l.size !== 12 || !l.name) return false; const n = u(l.end); if (n > 100000 || (n && u(l.end + 4) !== 0x2d)) return false;
      for (let i = 0, q = l.end + 4; i < n; i++) { const f = rec(q, 0x2d); if (!f || !named(q)) break; const row: PatchRow = { layer: l.name, name: f.name, fid: f.a, cid: f.b, universe: 0, address: 0, type: '', mode: '' }; const sub = u(f.end) ? rec(f.end + 4, 0x2e) : null; if (sub) { const at = v.getInt32(sub.end - 4, true), t = types[u(sub.end) & 0xffff]; if (at >= 0 && at < 64000 * 512) { row.universe = Math.floor(at / 512) + 1; row.address = (at % 512) + 1; } if (t) { row.type = t.name; row.mode = t.mode; } } if (row.fid || row.cid) patch.push(row); const next = end(q); if (!(next > q)) break; q = next; }
      return false; });
    return { patch, types: types.map(t => (t.mode ? `${t.name} (${t.mode})` : t.name)) };
  }
}

import type { Count, History, Named, PatchRow, ShowInfo } from './show.ts';
import { cmp, fmt, parseVer, type Ver } from './versions.ts';
import { BadFile, decodeUtf8, type El, isNil, kid, kids, parseXml, walk } from './xml.ts';

export interface Dep { from: string; to: string; found: boolean | null }
export interface Item { id: string; type: string; number: string; name: string; tag: string; notes: string[] }
export interface FileInfo {
  id: string; name: string; bytes: number; sha256: string; kind: 'show' | 'xml'; format: string;
  /** Escrita no cabeçalho do arquivo. */ declared: Ver | null; /** Versão citada no endereço do schema. */ schema: Ver | null;
  /** Só existe quando o arquivo guarda histórico. */ origin: Ver | null; lastSaved: Ver | null; history: History[]; date: string | null; showName: string | null;
  /** "certa" só quando vem do histórico gravado pela mesa. */ certainty: 'histórico' | 'declarada' | 'duvidosa' | 'desconhecida'; warnings: string[];
  items: Item[]; counts: Record<string, Count>; patch: PatchRow[]; types: string[]; deps: Dep[]; risky: string[]; features: string[]; sections?: ShowInfo['sections'];
}
export interface Analysis { files: FileInfo[]; rejected: { name: string; why: string }[] }

/** Nome do objeto por elemento, endereço raiz documentado e plural da contagem. */
export const KIND: Record<string, { type: string; plural: string }> = {
  Macro: { type: 'Macro', plural: 'Macros' }, Group: { type: 'Grupo', plural: 'Grupos' }, Sequ: { type: 'Sequence', plural: 'Sequences' }, Effect: { type: 'Efeito', plural: 'Efeitos' }, Preset: { type: 'Preset', plural: 'Presets' }, Timecode: { type: 'Timecode', plural: 'Timecodes' }, Page: { type: 'Página', plural: 'Páginas' }, Layer: { type: 'Camada de patch', plural: 'Camadas de patch' }, FixtureType: { type: 'Tipo de aparelho', plural: 'Tipos de aparelho' }, Plugin: { type: 'Plugin', plural: 'Plugins' }, View: { type: 'View', plural: 'Views' }, UserProfile: { type: 'Perfil de usuário', plural: 'Perfis de usuário' }, User: { type: 'Usuário', plural: 'Usuários' }, Camera: { type: 'Câmera', plural: 'Câmeras' }, Matricks: { type: 'MAtricks', plural: 'MAtricks' }, MAtricks: { type: 'MAtricks', plural: 'MAtricks' }, UserImage: { type: 'Imagem', plural: 'Imagens' }, World: { type: 'World', plural: 'Worlds' }, Filter: { type: 'Filtro', plural: 'Filtros' },
};
const ROOT: Record<string, string> = { 8: 'Imagem', 13: 'Macro', 17: 'Preset', 22: 'Grupo', 24: 'Efeito', 25: 'Sequence', 30: 'Executor', 35: 'Timecode', 38: 'Layout', 39: 'Perfil de usuário', 40: 'Usuário' };
/** Comandos que mudam ou apagam coisas fora do próprio objeto. Servem de aviso: nada é executado. */
const RISK = /^\s*(?:\[[^\]]*\]\s*)?(Delete|Remove|NewShow|LoadShow|SaveShow|DeleteShow|Shutdown|Restart|Reboot|Login|Logout|Update\s?Software|Blackout|Import|Export|Telnet|Oops|PSR|DropControl|EndSession|LeaveSession|Clear\s?All\s?Shows|Plugin|LUA)\b/i;
export const SAFE_LUA = 'Contém ou chama código Lua. Leia o código antes de importar.';

export function detectXml(root: El): { attr: Ver | null; schema: Ver | null; warnings: string[] } {
  const a = root.attrs, w: string[] = [], attr = parseVer(`${a.major_vers}.${a.minor_vers}.${a.stream_vers}`), schema = parseVer(/xml\/(\d+\.\d+\.\d+)\/MA\.xsd/.exec(a['xsi:schemaLocation'] ?? '')?.[1] ?? '');
  if (!attr && ['major_vers', 'minor_vers', 'stream_vers'].some(k => k in a)) w.push('Os números de versão estão incompletos ou ilegíveis. O arquivo foi editado fora da mesa.');
  if (attr && schema && cmp(attr, schema)) w.push(`O cabeçalho diz ${fmt(attr)}, mas o schema diz ${fmt(schema)}. Exports originais trazem o mesmo número, então este arquivo foi editado ou criado à mão.`);
  if (attr && attr.major < 2) w.push(`A versão ${fmt(attr)} não corresponde a uma grandMA2. O número foi escrito à mão.`);
  if (!attr && !schema) w.push('O arquivo não informa a versão.');
  return { attr, schema, warnings: w };
}
/** Objetos do arquivo, dentro ou fora de um elemento de coleção (Macros, Sequences...). */
export const objectsOf = (root: El): El[] => root.children.flatMap(c => (KIND[c.name] && !isNil(c) ? [c] : c.name === 'Info' || isNil(c) ? [] : c.children.filter(x => KIND[x.name] && !isNil(x))));
const numberOf = (e: El) => (e.attrs.index !== undefined && /^\d+$/.test(e.attrs.index) ? String(+e.attrs.index + 1) : '?');
const refOf = (e: El): string | null => { const n = kids(e, 'No').map(x => x.text.trim()); if (n.length < 2 || n.some(x => !/^\d+$/.test(x))) return null; const t = ROOT[n[0]]; return t ? `${t} ${(n.length === 3 && n[1] === '1' ? n.slice(2) : n.slice(1)).join('.')}` : null; };

export function analyzeXml(id: string, name: string, bytes: Uint8Array, sha256: string): { info: FileInfo; root: El; text: string } {
  const text = decodeUtf8(bytes), root = parseXml(text); if (root.name !== 'MA') throw new BadFile('O XML não é da grandMA2: falta o elemento MA.');
  const { attr, schema, warnings } = detectXml(root), i = kid(root, 'Info'), items: Item[] = [], counts: Record<string, Count> = {}, deps: Dep[] = [], risky: string[] = [], features = new Set<string>(), patch: PatchRow[] = [], types: string[] = [];
  const add = (k: string, it: Named) => { const c = (counts[k] ??= { n: 0, items: [] }); c.n!++; c.items.push(it); };
  const objs = objectsOf(root);
  for (const [k, o] of objs.entries()) {
    const layout = o.name === 'Group' && !!kid(o, 'LayoutData'), type = layout ? 'Layout' : KIND[o.name].type, number = numberOf(o), label = o.attrs.name ?? '', it: Item = { id: `${id}:${k}`, type, number, name: label, tag: o.name, notes: [] }, me = `${type} ${number}`; items.push(it);
    const cues = o.name === 'Sequ' ? kids(o, 'Cue').filter(c => !isNil(c)) : null; add(layout ? 'Layouts' : KIND[o.name].plural, { number, name: label, ...(cues ? { cues: cues.length } : {}) });
    if (cues) for (const _ of cues) add('Cues', { number: '', name: '' });
    if (o.name === 'Page') { const ex = kids(o, 'Exec').filter(x => !isNil(x)); for (const x of ex) add('Executores', { number: '', name: kid(x, 'Assignment')?.attrs.name ?? '' }); }
    if (o.name === 'Plugin') { if (o.attrs.luafile) deps.push({ from: me, to: `arquivo ${o.attrs.luafile}`, found: null }); it.notes.push(SAFE_LUA); if (o.attrs.execute_on_load && !/^(0|false)$/i.test(o.attrs.execute_on_load)) risky.push(`${me} "${label}" roda sozinho ao abrir o show.`); }
    if (o.name === 'Macro') for (const l of kids(o, 'Macroline')) { const t = kid(l, 'text')?.text.trim() ?? ''; if (RISK.test(t)) risky.push(`${me} "${label}": ${t.slice(0, 80)}`); }
    if (o.name === 'FixtureType') types.push(o.attrs.mode ? `${label} (${o.attrs.mode})` : label);
    if (o.name === 'Layer') for (const f of kids(o, 'Fixture')) {
      const subs = kids(f, 'SubFixture'), raw = Number(kid(kid(subs[0], 'Patch'), 'Address')?.text), t = kid(f, 'FixtureType')?.attrs.name ?? '', loc = kid(kid(subs[0], 'AbsolutePosition'), 'Location')?.attrs, n = (v?: string) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
      patch.push({ layer: label, name: f.attrs.name ?? '', fid: +(f.attrs.fixture_id ?? 0) || 0, cid: +(f.attrs.channel_id ?? 0) || 0, universe: raw > 0 ? Math.floor((raw - 1) / 512) + 1 : 0, address: raw > 0 ? ((raw - 1) % 512) + 1 : 0, type: t.replace(/^\d+ /, ''), mode: '', ...(loc ? { pos: { x: n(loc.x), y: n(loc.y), z: n(loc.z) } } : {}) });
    }
    walk(o, (e, p) => { features.add(p); for (const a of Object.keys(e.attrs)) features.add(`${p}@${a}`); if ((e.name === 'Object' || e.name === 'Assignment' || e.name === 'CObject') && kids(e, 'No').length) { const r = refOf(e); if (r) deps.push({ from: me, to: r, found: null }); } });
  }
  if (patch.length) counts.Aparelhos = { n: patch.length, items: patch.map(f => ({ number: String(f.fid || f.cid), name: f.name })) };
  if (!objs.length) warnings.push('Nenhum objeto conhecido foi encontrado neste XML.');
  const declared = attr ?? schema, uniq = [...new Map(deps.map(d => [`${d.from}|${d.to}`, d])).values()];
  return { text, root, info: { id, name, bytes: bytes.length, sha256, kind: 'xml', format: `XML da grandMA2 (${[...new Set(objs.map(o => KIND[o.name].plural))].join(', ') || root.children.find(c => c.name !== 'Info')?.name || 'vazio'})`, declared, schema, origin: null, lastSaved: null, history: [], date: i?.attrs.datetime?.replace('T', ' ') ?? null, showName: i?.attrs.showfile || null, certainty: !declared ? 'desconhecida' : warnings.some(w => /editado|à mão/.test(w)) ? 'duvidosa' : 'declarada', warnings, items, counts, patch, types, deps: uniq, risky, features: [...features] } };
}
export function analyzeShow(id: string, name: string, bytes: number, sha256: string, s: ShowInfo): FileInfo {
  const last = s.history.at(-1), first = s.history[0], items: Item[] = [], w = [...s.notes], T: Record<string, string> = { Grupos: 'Grupo', Macros: 'Macro', Sequences: 'Sequence', Efeitos: 'Efeito', Layouts: 'Layout', Presets: 'Preset', 'Páginas': 'Página', Timecodes: 'Timecode' };
  for (const [k, c] of Object.entries(s.counts)) if (T[k]) for (const i of c.items) items.push({ id: `${id}:${k}${i.number}`, type: T[k], number: String(i.number), name: i.name, tag: k, notes: [] });
  if (last && (last.version.build !== s.version.build || cmp(last.version, s.version))) w.push(`O cabeçalho diz ${fmt(s.version)}, mas a última gravação do histórico foi na ${fmt(last.version)}.`);
  if (!last) w.push('O histórico de versões não foi encontrado. Confirme a versão de origem.');
  const cues = s.counts.Sequences?.items.reduce((n, i) => n + (i.cues ?? 0), 0);
  return { id, name, bytes, sha256, kind: 'show', format: 'Show completo da grandMA2 (binário)', declared: s.version, schema: null, origin: first?.version ?? null, lastSaved: last?.version ?? null, history: s.history, date: s.saved, showName: last?.name ?? null, certainty: last ? 'histórico' : 'declarada', warnings: w, items, counts: { Aparelhos: { n: s.patch.length, items: s.patch.map(f => ({ number: String(f.fid || f.cid), name: f.name })) }, 'Tipos de aparelho': { n: s.types.length, items: s.types.map((n, i) => ({ number: i + 1, name: n })) }, ...s.counts, ...(cues === undefined || s.counts.Sequences.n === null ? {} : { Cues: { n: cues, items: [], note: 'Inclui só cues gravadas.' } }) }, patch: s.patch, types: s.types, deps: [], risky: s.plugins ? [`O show tem ${s.plugins} ${s.plugins === 1 ? 'plugin' : 'plugins'} com código Lua.`] : [], features: [], sections: s.sections };
}
/** Marca as dependências que estão no próprio conjunto de arquivos. */
export function resolveDeps(files: FileInfo[]) {
  const have = new Set(files.flatMap(f => f.items.map(i => `${i.type} ${i.number}`))), hasPage = files.some(f => f.items.some(i => i.type === 'Página'));
  for (const f of files) for (const d of f.deps) if (!d.to.startsWith('arquivo ')) d.found = have.has(d.to) || (d.to.startsWith('Executor') && hasPage && have.has(`Página ${d.to.split(/[ .]/)[1]}`));
}
export const universesOf = (p: PatchRow[]) => [...new Set(p.map(f => f.universe).filter(Boolean))].sort((a, b) => a - b);

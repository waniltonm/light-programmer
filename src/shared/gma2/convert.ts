import { type Block, list, maName } from '../ma.ts';
import { pluginLua } from '../exporter.ts';
import { type FileInfo, objectsOf } from './analyze.ts';
import { judge, sourceOf, STATUS, tally, type Verdict } from './compat.ts';
import { cmp, cmp4, fmt, type Ver } from './versions.ts';
import { type El, escXml, isNil, kid, kids, parseXml, walk } from './xml.ts';

export type Strategy = 'marcador' | 'objetos' | 'reconstrucao';
export const STRATEGY: Record<Strategy, { name: string; what: string }> = {
  marcador: { name: 'Trocar a versão', what: 'Altera só o número da versão. Todo o resto fica idêntico ao original.' },
  objetos: { name: 'Converter objetos', what: 'Troca a versão e retira dos XMLs o que se sabe que a versão de destino não conhece.' },
  reconstrucao: { name: 'Reconstruir', what: 'Recria grupos, sequences e macros a partir dos XMLs, com um plugin que não sobrescreve nada.' },
};
export interface Loaded { info: FileInfo; root?: El; text?: string; data?: Uint8Array }
export interface Option { strategy: Strategy; ok: boolean; why: string; risk: 'baixo' | 'médio' | 'alto'; losses: string[] }
export type Action = 'mantido' | 'convertido' | 'reconstruído' | 'removido' | 'manual';
export interface Change { file: string; object: string; action: Action; detail: string }
export interface Output { files: Record<string, string | Uint8Array>; changes: Change[]; losses: string[]; warnings: string[]; confidence: 'média' | 'baixa'; manual: string[] }
const v3 = (v: Ver): Ver => ({ major: v.major, minor: v.minor, stream: v.stream });

/** O que cada estratégia pode fazer com este conjunto, e por quê. */
export function options(files: Loaded[], target: Ver, confirmed?: Ver | null): { options: Option[]; verdicts: Verdict[]; blocked: string | null } {
  const verdicts = files.flatMap(f => judge(f.info, target, confirmed)), has = (s: string) => verdicts.some(x => x.status === s), xml = files.filter(f => f.root), shows = files.filter(f => f.info.kind === 'show');
  const unsure = files.filter(f => !sourceOf(f.info, confirmed)); if (unsure.length) return { verdicts, options: [], blocked: `Confirme a versão de origem de ${unsure.map(f => f.info.name).join(', ')}.` };
  if (files.every(f => (f.info.kind === 'show' ? cmp4 : cmp)(target, sourceOf(f.info, confirmed)!) >= 0)) return { verdicts, options: [], blocked: `A versão ${fmt(target)} já abre estes arquivos. Não é preciso converter.` };
  const lossy = cutList(files, target), out: Option[] = [], showBad = shows.length && verdicts.some(x => x.rule === 'show-antigo' && x.item), oldShow = shows.some(f => { const s = sourceOf(f.info, confirmed)!; return !(s.major === 3 && s.minor === 9 && s.stream >= 60 && s.stream <= 63 && target.major === 3 && target.minor === 9 && target.stream >= 60); });
  out.push({ strategy: 'marcador', ok: !oldShow && !showBad && !has('necessita conversão') && !has('necessita reconstrução') && !has('não disponível'), why: oldShow ? 'Não há prova de que este show binário funcione na versão escolhida. Exporte o show em XML na versão de origem.' : has('necessita conversão') || has('necessita reconstrução') ? 'Há objetos que a versão de destino não aceita só com a troca do número.' : 'Nenhuma incompatibilidade conhecida impede a troca.', risk: has('desconhecida') ? 'alto' : 'médio', losses: ['A mesa pode ignorar, sem avisar na tela, recursos que só existem na versão nova.'] });
  out.push({ strategy: 'objetos', ok: xml.length > 0, why: xml.length ? (lossy.length ? `Trechos incompatíveis a retirar: ${lossy.length}.` : 'Nenhum trecho incompatível conhecido foi encontrado. O resultado será igual ao da troca de versão.') : 'Precisa de arquivos XML exportados. O show binário não pode ser alterado por dentro com segurança.', risk: has('desconhecida') ? 'alto' : 'médio', losses: [...new Set(lossy.map(c => c.loss))] });
  const can = xml.some(f => f.info.items.some(i => ['Grupo', 'Sequence', 'Macro'].includes(i.type)));
  out.push({ strategy: 'reconstrucao', ok: can || files.some(f => f.info.patch.length > 0) || shows.length > 0, why: can ? 'Grupos, macros e sequences podem ser recriados. O resto precisa de trabalho manual.' : shows.length ? 'Do show binário saem a lista de patch e as macros que exportam e importam o show por XML.' : 'Só a lista de patch pode ser aproveitada.', risk: 'alto', losses: ['Presets, efeitos, layouts, timecodes e páginas não são recriados: vão como XML convertido, para conferência.', 'Vínculos das cues com presets viram valores fixos.', 'Os valores são recriados como aparecem no XML. Confira a unidade de leitura (percentual ou natural) na mesa.'] });
  return { options: out, verdicts, blocked: null };
}
interface Cut { file: string; object: string; start: number; end: number; put: string; loss: string; empty: boolean }
/** Trechos comprovadamente desconhecidos pela versão de destino. */
function cutList(files: Loaded[], target: Ver): Cut[] {
  const old = cmp(target, { major: 3, minor: 3, stream: 4 }) <= 0, out: Cut[] = []; if (cmp(target, { major: 3, minor: 8, stream: 0 }) >= 0) return out;
  for (const f of files) if (f.root && f.text) for (const o of objectsOf(f.root)) { const object = `${o.name} ${o.attrs.index === undefined ? '' : +o.attrs.index + 1} ${o.attrs.name ?? ''}`.trim(); walk(o, (e, p) => {
    if (old && o.name === 'Sequ' && e.name === 'CuePartPresetTiming') { let used = false; walk(e, x => { if (Object.keys(x.attrs).length || x.text.trim()) used = true; }); out.push({ file: f.info.id, object, start: e.start, end: e.end, put: '', empty: !used, loss: 'Tempos por tipo de preset nas cues (CuePartPresetTiming).' }); }
    else if (old && o.name === 'FixtureType' && e.name.startsWith('EncryptedInfo_')) out.push({ file: f.info.id, object, start: e.start, end: e.end, put: '', empty: false, loss: 'Informação criptografada do tipo de aparelho (EncryptedInfo_).' });
    else if (o.name === 'FixtureType' && e.name === 'media' && /Slot\/media$/.test(p)) out.push({ file: f.info.id, object, start: e.start, end: e.end, put: '', empty: false, loss: 'Vínculo de mídia dos slots.' });
    else if (o.name === 'FixtureType' && e.name === 'Slot' && 'media' in e.attrs) { const tag = f.text!.slice(e.start, e.open), m = /\smedia\s*=\s*("[^"]*"|'[^']*')/.exec(tag)!; out.push({ file: f.info.id, object, start: e.start + m.index, end: e.start + m.index + m[0].length, put: '', empty: false, loss: 'Vínculo de mídia dos slots.' }); }
  }); }
  return out.filter((c, i) => !out.some((d, j) => j !== i && d.file === c.file && d.start <= c.start && d.end >= c.end && (d.start < c.start || d.end > c.end)));
}
/** Troca só os números de versão do elemento MA. Todo o resto do texto é preservado. */
export function rewriteMarker(text: string, root: El, t: Ver): string {
  let tag = text.slice(root.start, root.open).replace(/(xml\/)\d+\.\d+\.\d+(?=\/MA\.xsd)/, `$1${fmt(v3(t))}`); for (const [k, n] of [['major_vers', t.major], ['minor_vers', t.minor], ['stream_vers', t.stream]] as const) tag = tag.replace(new RegExp(`(\\s${k}\\s*=\\s*["'])\\d+(?=["'])`), `$1${n}`); return text.slice(0, root.start) + tag + text.slice(root.open);
}
export const patchShowVersion = (d: Uint8Array, t: Ver): Uint8Array => { const o = d.slice(); o.set([t.build ?? 0, t.stream, t.minor, t.major], 8); return o; };

const doc = (body: string, t: Ver, at: string) => `<?xml version="1.0" encoding="utf-8"?>
<MA xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="http://schemas.malighting.de/grandma2/xml/MA" xsi:schemaLocation="http://schemas.malighting.de/grandma2/xml/MA http://schemas.malighting.de/grandma2/xml/${fmt(v3(t))}/MA.xsd" major_vers="${t.major}" minor_vers="${t.minor}" stream_vers="${t.stream}">
\t<Info datetime="${at.slice(0, 19)}" showfile="Light Programmer" />
${body}
</MA>
`;
const macro = (i: number, name: string, lines: { text: string; info?: string; delay?: string; disabled?: string }[]) => `\t<Macro index="${i}" name="${escXml(name)}">\n${lines.map((l, k) => `\t\t<Macroline index="${k}"${l.delay ? ` delay="${escXml(l.delay)}"` : ''}${l.disabled ? ` disabled="${escXml(l.disabled)}"` : ''}>\n\t\t\t<text>${escXml(l.text)}</text>\n${l.info ? `\t\t\t<info>${escXml(l.info)}</info>\n` : ''}\t\t</Macroline>`).join('\n')}\n\t</Macro>`;
/** Coleções exportáveis pela linha de comando, na ordem em que devem voltar. */
const POOLS: [string, number, string][] = [['UserImagePool', 8, 'Imagem'], ['Effects', 24, 'Efeito'], ['Groups', 22, 'Grupo'], ['Layouts', 38, 'Layout'], ['Presets', 17, 'Preset'], ['Sequence', 25, 'Sequence'], ['ExecutorPages', 30, 'Página'], ['Timecodes', 35, 'Timecode'], ['Macros', 13, 'Macro']];
export const exportMacro = (t: Ver, at: string) => doc(macro(0, 'LP Exportar show', [{ text: 'ChangeDest 11' }, { text: 'ChangeDest 3' }, { text: 'Export * "LP_FixtureType"' }, { text: 'ChangeDest /' }, { text: 'ChangeDest 11' }, { text: 'ChangeDest 4' }, { text: 'Export * "LP_FixtureLayers"' }, { text: 'ChangeDest /' }, ...POOLS.map(([n, r]) => ({ text: `Export Root ${r} "LP_${n}"` }))]), t, at);
const importMacro = (names: { file: string; root: number }[], t: Ver, at: string) => doc(macro(0, 'LP Importar show', names.map(n => ({ text: `Import "${n.file}" At Root ${n.root}` }))), t, at);
const csv = (rows: (string | number | undefined)[][]) => '\ufeff' + rows.map(r => r.map(v => { const s = String(v ?? ''); return `"${(/^[=+@]|^-(?!\d)/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(';')).join('\r\n');
const patchCsv = (files: Loaded[]) => csv([['ID', 'Channel ID', 'Nome', 'Camada', 'Tipo', 'Modo', 'Universo', 'Endereço', 'X', 'Y', 'Z'], ...files.flatMap(f => f.info.patch).map(p => [p.fid || '', p.cid || '', p.name, p.layer, p.type, p.mode, p.universe || 'sem patch', p.address || '', p.pos?.x, p.pos?.y, p.pos?.z])]);

const num = (s?: string) => (s !== undefined && /^-?\d+(\.\d+)?$/.test(s.trim()) ? s.trim() : null);
function groupBlock(o: El, n: number): { block: Block | null; lost: string[] } {
  const subs = kids(kid(o, 'Subfixtures'), 'Subfixture'), lost: string[] = [], lines = subs.flatMap(s => { const id = num(s.attrs.fix_id), sub = num(s.attrs.sub_index); if (!id) { lost.push('Aparelho sem Fixture ID.'); return []; } if (s.attrs.sub_index !== undefined && !sub) { lost.push(`Subaparelho ilegível no Fixture ${id}.`); return []; } return [`SelFix Fixture ${id}${sub ? `.${sub}` : ''}`]; });
  if (subs.some(s => s.attrs.sub_index !== undefined)) lost.push('O grupo usa subaparelhos. Confira a seleção na mesa.'); if (!lines.length) return { block: null, lost: lost.length ? lost : ['Grupo sem aparelhos legíveis.'] };
  const name = maName(o.attrs.name ?? `Grupo ${n}`); return { lost, block: { type: 'Grupo', name, ref: `Group ${n}`, needs: [], warnings: [], lines: ['ClearAll', ...lines, `Store Group ${n} /nc`, `Label Group ${n} "${name}"`, 'ClearAll'] } };
}
function sequBlock(o: El, n: number): { block: Block | null; lost: string[]; cues: number } {
  const lost = new Set<string>(), lines: string[] = []; let cues = 0;
  for (const a of Object.keys(o.attrs)) if (!['index', 'name', 'timecode_slot', 'forced_position_mode'].includes(a)) lost.add(`Opção "${a}" da sequence.`);
  for (const c of kids(o, 'Cue').filter(x => !isNil(x))) {
    const nr = kid(c, 'Number'), a = num(nr?.attrs.number), b = num(nr?.attrs.sub_number) ?? '0'; if (!a) { lost.add('Uma cue sem número legível.'); continue; } const cue = +b ? `${a}.${String(+b).padStart(3, '0').replace(/0+$/, '')}` : a, by = new Map<string, number[]>(), parts = kids(c, 'CuePart').filter(x => !isNil(x));
    for (const d of kids(kid(c, 'CueDatas'), 'CueData')) { const ch = kid(d, 'Channel'), id = num(ch?.attrs.fixture_id), at = ch?.attrs.attribute_name, val = num(kid(d, 'Value')?.text); if (d.attrs.value_multipart_index && d.attrs.value_multipart_index !== '0') lost.add('Divisão da cue em partes.'); if (d.children.some(x => x.name !== 'Channel' && x.name !== 'Value')) lost.add('Dados de cue além do valor, como tempo individual, preset ou efeito.'); if (!id || !at || !/^[\w ]+$/.test(at) || val === null || Object.keys(ch!.attrs).some(k => k !== 'fixture_id' && k !== 'attribute_name')) { lost.add('Valor de cue em formato não reconhecido.'); continue; } const k = `${at}|${val}`; by.set(k, [...(by.get(k) ?? []), +id]); }
    const p = parts[0]; if (parts.length > 1) lost.add('Partes extras da cue.'); for (const x of Object.keys(p?.attrs ?? {})) if (!['index', 'name', 'basic_fade', 'basic_outfade'].includes(x)) lost.add(`Opção "${x}" da cue.`); for (const x of p?.children ?? []) if (x.name !== 'CuePartPresetTiming' || x.children.some(y => Object.keys(y.attrs).length)) lost.add(`Conteúdo "${x.name}" da cue.`); for (const x of c.children) if (!['Number', 'CueDatas', 'CuePart'].includes(x.name)) lost.add(`Conteúdo "${x.name}" da cue.`);
    cues++; lines.push('ClearAll', ...[...by].map(([k, ids]) => { const [at, val] = k.split('|'); return `Fixture ${list(ids)}; Attribute "${at}" At ${val}`; }), `Store Sequence ${n} Cue ${cue} /nc`); if (p?.attrs.name) lines.push(`Label Sequence ${n} Cue ${cue} "${maName(p.attrs.name)}"`); const f = num(p?.attrs.basic_fade), of = num(p?.attrs.basic_outfade); if (f) lines.push(`Assign Fade ${f} Sequence ${n} Cue ${cue}`); if (of) lines.push(`Assign OutFade ${of} Sequence ${n} Cue ${cue}`);
  }
  if (!cues) return { block: null, lost: ['Sequence sem cues legíveis.'], cues }; const name = maName(o.attrs.name ?? `Sequence ${n}`); return { cues, lost: [...lost], block: { type: 'Sequence', name, ref: `Sequence ${n}`, needs: [], warnings: [], lines: [...lines, `Label Sequence ${n} "${name}"`, 'ClearAll'] } };
}

export function run(files: Loaded[], target: Ver, strategy: Strategy, at: string, confirmed?: Ver | null): Output {
  const { options: opts, verdicts, blocked } = options(files, target, confirmed); if (blocked) throw new Error(blocked); const opt = opts.find(o => o.strategy === strategy); if (!opt?.ok) throw new Error(opt?.why ?? 'Estratégia inválida.');
  const out: Record<string, string | Uint8Array> = {}, changes: Change[] = [], losses = new Set<string>(), warnings: string[] = [], manual = new Set<string>(), taken = new Set<string>(), t3 = fmt(v3(target)), cuts = strategy === 'marcador' ? [] : cutList(files, target);
  const put = (dir: string, name: string, ext: string, c: string | Uint8Array) => { const safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 90) || 'arquivo'; let p = `${dir}${safe}${ext}`; for (let i = 2; taken.has(p.toLowerCase()); i++) p = `${dir}${safe}_${i}${ext}`; taken.add(p.toLowerCase()); out[p] = c; return p; }, label = (i: { type: string; number: string; name: string }) => `${i.type} ${i.number}${i.name ? ` "${i.name}"` : ''}`;
  const imports: { file: string; root: number; order: number }[] = [], blocks: Block[] = [], macros: string[] = [], dir = strategy === 'reconstrucao' ? 'xml_convertido/' : 'importexport/';
  for (const f of files) {
    const base = f.info.name.replace(/(\.show)?\.(gz|xml|show)$/i, ''), stamp = `${base}_LP_${t3.replace(/\./g, '_')}`;
    if (f.data) {
      if (strategy === 'marcador') { put('', `${base} (${fmt(target)})`, '.show.gz', patchShowVersion(f.data, target)); for (const i of f.info.items) changes.push({ file: f.info.name, object: label(i), action: 'mantido', detail: `Conteúdo idêntico. Só a versão do show mudou para ${fmt(target)}.` }); continue; }
      const src = sourceOf(f.info, confirmed)!; put('na_versao_original/macros/', 'LP_Exportar_show', '.xml', exportMacro(src, at)); for (const i of f.info.items) changes.push({ file: f.info.name, object: label(i), action: 'manual', detail: 'Exporte o show em XML na versão de origem e abra os XMLs aqui.' }); manual.add('Rode a macro "LP Exportar show" no onPC da versão original e traga os XMLs para este programa.'); continue;
    }
    // Objetos que a versão de destino não tem, ou que a fazem fechar, não entram no arquivo convertido.
    const objs = objectsOf(f.root!), jd = judge(f.info, target, confirmed), gone = new Set(f.info.items.flatMap((_, k) => (jd[k].status === 'não disponível' || jd[k].rule === 'perfil' ? [k] : []))), left = objs.filter((_, k) => !gone.has(k));
    for (const k of gone) { const i = f.info.items[k]; changes.push({ file: f.info.name, object: label(i), action: 'removido', detail: jd[k].why }); losses.add(`${label(i)}: ${jd[k].why}`); manual.add(`Recrie ou substitua na mesa: ${label(i)}.`); }
    if (!left.length) continue;
    const mine = [...cuts.filter(c => ![...gone].some(k => objs[k].start <= c.start && objs[k].end >= c.end)), ...[...gone].map(k => ({ file: f.info.id, object: '', start: objs[k].start, end: objs[k].end, put: '', empty: true, loss: '' }))].filter(c => c.file === f.info.id).sort((a, b) => b.start - a.start), marked = rewriteMarker(f.text!, f.root!, target); const shift = marked.length - f.text!.length; let text = marked; for (const c of mine) { text = text.slice(0, c.start + shift) + c.put + text.slice(c.end + shift); if (!c.empty) losses.add(c.loss); }
    // Confere o resultado: mesmo número de objetos, com os mesmos números e nomes.
    const again = parseXml(text), sig = (r: El[]) => r.map(o => `${o.name}|${o.attrs.index}|${o.attrs.name}`).join('\n'); if (sig(objectsOf(again)) !== sig(left)) throw new Error(`A conferência de ${f.info.name} falhou: os objetos mudaram. Nada foi gravado.`);
    const kinds = new Set(f.info.items.filter((_, k) => !gone.has(k)).map(i => i.type)), layer = kinds.has('Camada de patch'), ftype = kinds.has('Tipo de aparelho'), path = put(strategy === 'reconstrucao' ? dir : layer ? 'fixture_layers/' : ftype ? 'library/' : dir, stamp, '.xml', text), pool = kinds.size === 1 ? POOLS.findIndex(p => p[2] === [...kinds][0]) : -1; if (pool >= 0) imports.push({ file: path.split('/').at(-1)!.slice(0, -4), root: POOLS[pool][1], order: pool }); else if (!layer && !ftype) manual.add(`Importe ${path} pelo menu do pool correspondente.`);
    f.info.items.forEach((i, k) => {
      if (gone.has(k)) return;
      const o = objs[k], n = o.attrs.index === undefined ? 0 : +o.attrs.index + 1, cut = mine.filter(c => c.start >= o.start && c.end <= o.end), detail = cut.length ? `Retirado: ${[...new Set(cut.map(c => c.loss))].join(' ')}${cut.every(c => c.empty) ? ' O trecho estava vazio, então nada se perde.' : ''}` : `Versão trocada para ${t3}. Conteúdo sem alteração.`;
      if (strategy !== 'reconstrucao') { changes.push({ file: f.info.name, object: label(i), action: cut.length ? 'convertido' : 'mantido', detail }); return; }
      const done = (lost: string[], what: string) => { for (const l of lost) losses.add(l); changes.push({ file: f.info.name, object: label(i), action: 'reconstruído', detail: `${what}${lost.length ? ` Não recriado: ${lost.join(' ')}` : ''}` }); }, hand = (why: string) => { changes.push({ file: f.info.name, object: label(i), action: 'manual', detail: `${why} O XML convertido foi incluído em ${path}.` }); manual.add(`${label(i)}: ${why}`); };
      if (!n) return hand('O objeto não tem número.');
      if (i.type === 'Grupo') { const g = groupBlock(o, n); if (g.block) { blocks.push(g.block); done(g.lost, `Seleção de ${g.block.lines.length - 4} ${g.block.lines.length === 5 ? 'aparelho' : 'aparelhos'}.`); } else hand(g.lost.join(' ')); }
      else if (i.type === 'Sequence') { const s = sequBlock(o, n); if (s.block) { blocks.push(s.block); done(s.lost, `${s.cues} ${s.cues === 1 ? 'cue' : 'cues'}.`); } else hand(s.lost.join(' ')); }
      else if (i.type === 'Macro') { const ls = kids(o, 'Macroline').map(l => ({ text: kid(l, 'text')?.text.trim() ?? '', info: kid(l, 'info')?.text.trim(), delay: l.attrs.delay, disabled: l.attrs.disabled })); macros.push(macro(n - 1, i.name || `Macro ${n}`, ls)); done([], `${ls.length} ${ls.length === 1 ? 'linha regravada' : 'linhas regravadas'}, sem mudança nos comandos.`); }
      else hand(`Não há reconstrução segura para ${i.type.toLowerCase()}.`);
    });
  }
  const dup = blocks.filter((b, i) => blocks.findIndex(x => x.ref === b.ref) !== i); if (dup.length) throw new Error(`O conjunto tem mais de um objeto em ${[...new Set(dup.map(b => b.ref))].join(', ')}. Converta em partes separadas.`);
  if (blocks.length) { out['plugins/LP_Reconstruir.lua'] = pluginLua([...blocks].sort((a, b) => Number(b.type === 'Grupo') - Number(a.type === 'Grupo')), 'Reconstruir show'); out['plugins/LP_Reconstruir.xml'] = doc('\t<Plugin index="0" execute_on_load="0" name="LP Reconstruir" luafile="LP_Reconstruir.lua" />', target, at); }
  if (macros.length) out['macros/LP_Macros.xml'] = doc(macros.join('\n'), target, at);
  if (imports.length && strategy === 'objetos' || (imports.length > 1 && strategy === 'marcador')) out['macros/LP_Importar_show.xml'] = importMacro(imports.sort((a, b) => a.order - b.order), target, at);
  if (files.some(f => f.info.patch.length)) out['Patch.csv'] = patchCsv(files);
  for (const f of files) for (const d of f.info.deps) if (d.found === false) warnings.push(`${d.from} usa ${d.to}, que não está neste conjunto. Ele precisa existir no show de destino.`); else if (d.to.startsWith('arquivo ')) warnings.push(`${d.from} precisa do ${d.to} na pasta plugins.`);
  for (const f of files) for (const r of f.info.risky) warnings.push(r);
  if (files.some(f => f.info.items.some(i => i.type === 'Camada de patch'))) manual.add('Crie um aparelho qualquer no patch antes de importar as camadas: um show vazio recusa a importação.');
  if (strategy !== 'reconstrucao' || files.some(f => f.root)) { manual.add('Reveja layouts ligados a views e valores padrão feitos com presets.'); } manual.add('Compare a quantidade de objetos na mesa com a deste relatório.'); manual.add('Rode as cues principais em um show de laboratório antes de usar no evento.');
  const weak = verdicts.some(x => x.status === 'desconhecida') || strategy === 'reconstrucao'; return { files: out, changes, losses: [...losses], warnings: [...new Set(warnings)], confidence: weak ? 'baixa' : 'média', manual: [...manual] };
}

export interface Validation { at: string; onpc: string; loaded: 'abriu' | 'fechou com erro' | 'não abriu' | 'não testado'; detail: string; checks: Record<string, boolean> }
export const CHECKS = ['O show ou os objetos abriram sem mensagem de erro', 'A quantidade de objetos confere', 'O patch está correto', 'Grupos e presets funcionam', 'As cues principais tocam certo', 'Efeitos e timecodes rodam certo'];
export interface Report { app: string; at: string; source: { name: string; sha256: string; declared: string; lastSaved: string; confirmed: string }[]; target: string; strategy: string; verdicts: { status: string; n: number }[]; output: Omit<Output, 'files'> & { files: { name: string; sha256: string; bytes: number }[] }; validation: Validation | null; confidence: string }
/** "Alta" só existe depois de abrir na versão certa e de uma pessoa conferir tudo. */
export const confidence = (o: { confidence: string }, v: Validation | null) => (v && (v.loaded === 'fechou com erro' || v.loaded === 'não abriu') ? 'reprovada' : v?.loaded === 'abriu' && CHECKS.every(c => v.checks[c]) ? 'alta' : v && Object.values(v.checks).some(Boolean) && o.confidence === 'baixa' ? 'média' : o.confidence);
export const buildReport = (app: string, at: string, files: Loaded[], target: Ver, strategy: Strategy, o: Output, sums: Report['output']['files'], confirmed: Ver | null, validation: Validation | null): Report => { const { files: _f, ...rest } = o; return { app, at, source: files.map(f => ({ name: f.info.name, sha256: f.info.sha256, declared: fmt(f.info.declared), lastSaved: fmt(f.info.lastSaved), confirmed: confirmed ? fmt(confirmed) : 'não informada' })), target: fmt(target), strategy: STRATEGY[strategy].name, verdicts: tally(files.flatMap(f => judge(f.info, target, confirmed))).map(s => ({ status: s.label, n: s.n })), output: { ...rest, files: sums }, validation, confidence: confidence(o, validation) }; };
export function reportHtml(r: Report): string {
  const e = escXml, ul = (a: string[], none: string) => (a.length ? `<ul>${a.map(x => `<li>${e(x)}</li>`).join('')}</ul>` : `<p>${none}</p>`), by = (a: Action) => r.output.changes.filter(c => c.action === a), sec = (t: string, a: Action) => { const x = by(a); return x.length ? `<h2>${t} (${x.length})</h2><table><tr><th>Objeto<th>Arquivo<th>Detalhe</tr>${x.map(c => `<tr><td>${e(c.object)}<td>${e(c.file)}<td>${e(c.detail)}</tr>`).join('')}</table>` : ''; };
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Relatório de conversão</title><style>body{font:15px/1.55 "Segoe UI",sans-serif;max-width:960px;margin:32px auto;padding:0 20px;color:#1c2226}h1{font-size:26px;margin:0}h2{font-size:18px;margin:28px 0 8px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #d5dadd;padding:7px 9px;text-align:left;vertical-align:top;overflow-wrap:anywhere}code{font-size:12px}.c{display:inline-block;padding:4px 12px;border-radius:6px;background:#1c2226;color:#fff}</style>
<h1>Relatório de conversão</h1><p>${e(r.at.slice(0, 19).replace('T', ' '))}, Light Programmer ${e(r.app)}</p><p class="c">Confiança: ${e(r.confidence)}</p>
<h2>Arquivos originais</h2><table><tr><th>Arquivo<th>Versão declarada<th>Última gravação<th>Origem confirmada<th>SHA-256</tr>${r.source.map(s => `<tr><td>${e(s.name)}<td>${e(s.declared)}<td>${e(s.lastSaved)}<td>${e(s.confirmed)}<td><code>${s.sha256}</code></tr>`).join('')}</table>
<h2>Conversão</h2><p>Destino: <b>${e(r.target)}</b>. Estratégia: <b>${e(r.strategy)}</b>.</p><h2>Compatibilidade</h2>${ul(r.verdicts.map(v => `${v.status}: ${v.n}`), 'Nenhum objeto foi listado.')}
${sec('Objetos mantidos', 'mantido')}${sec('Objetos convertidos', 'convertido')}${sec('Objetos reconstruídos', 'reconstruído')}${sec('Objetos removidos', 'removido')}${sec('Objetos que precisam de trabalho manual', 'manual')}
<h2>Recursos perdidos ou alterados</h2>${ul(r.output.losses, 'Nenhuma perda conhecida.')}<h2>Avisos</h2>${ul(r.output.warnings, 'Nenhum aviso.')}
<h2>Validação no onPC</h2>${r.validation ? `<p>${e(r.validation.onpc)}: <b>${e(r.validation.loaded)}</b>. ${e(r.validation.detail)}</p>${ul(CHECKS.map(c => `${r.validation!.checks[c] ? 'Conferido' : 'Não conferido'}: ${c}`), '')}` : '<p>Ainda não foi feita. Esta conversão não foi testada em um onPC.</p>'}
<h2>O que conferir à mão</h2>${ul(r.output.manual, 'Nada.')}<h2>Arquivos gerados</h2><table><tr><th>Arquivo<th>Bytes<th>SHA-256</tr>${r.output.files.map(f => `<tr><td>${e(f.name)}<td>${f.bytes}<td><code>${f.sha256}</code></tr>`).join('')}</table></html>`;
}
export { STATUS };

import type { Block } from '../shared/ma.ts';
import { fxNo, macroBlock, maName, nameIn, nativeCue, objectExists, presetRef } from '../shared/ma.ts';
import type { Project } from '../shared/types.ts';
import { keyAt, keyClash, keyError, readExec } from '../shared/deskkey.ts';
import { collect, type DeskBlock, EVERYTHING, fidsOf, forDesk } from '../shared/exporter.ts';
import { isNative } from '../shared/fx.ts';
import { api, ask, attempt, byIds, confirm, edit, fxClash, get, LABEL, seqClash, setSetting, toast } from './store.ts';
import { absent, outside, quiet, release, valuesOf } from './engine.ts';

/** O que este programa já criou na mesa, para saber se um objeto mudou aqui desde então. */
const sig = (b: Block) => { let h = 5381; for (const c of b.lines.join('\n')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const key = (b: Block) => `${get().project!.id}|${b.ref}`;
export const remember = (b: Block) => setSetting('sent', { ...get().settings.sent, [key(b)]: sig(b) });
/** Ligação da sequence com um botão ou fader da mesa. Nada que esteja no executor é trocado sem confirmação. */
interface Link { ref: string; at: string; lines: string[]; page: number; newPage: boolean; taken: string; old: string }
const linkKey = (ref: string) => `${get().project!.id}|Executor de ${ref}`;
async function planLink(id: string, b: Block, fresh: boolean): Promise<Link | null | string> {
  const p = get().project!, k = [...p.effects, ...p.motions].find(x => x.id === id)?.key, was = get().settings.sent[linkKey(b.ref)]?.split('|')[0] ?? '', seq = Number(b.ref.split(' ')[1]); if (!k && !was) return null;
  if (k) { const bad = keyError(k); if (bad) return bad; const same = keyClash(p, id, k); if (same) return `O executor ${keyAt(k)} também está em "${same}". Escolha outro botão ou fader.`; }
  const look = async (at: string) => { const [r] = await api.send([`List Executor ${at}`]); if (!r || (r.status !== 'ok' && r.status !== 'error')) throw new Error(r?.error ?? 'A mesa não respondeu.'); return readExec(r.reply, at); };
  let old = ''; if (was && was !== (k && keyAt(k))) { const o = await look(was); if (o.state === 'busy' && o.seq === seq) old = was; }
  if (!k || !b.key) return { ref: b.ref, at: '', lines: [], page: 0, newPage: false, taken: '', old };
  const x = await look(b.key.at), ours = x.state === 'busy' && x.seq === seq; if (ours && !fresh && !old && get().settings.sent[linkKey(b.ref)] === [b.key.at, ...b.key.lines].join('|')) return null;
  return { ref: b.ref, at: b.key.at, lines: b.key.lines, page: b.key.page, newPage: x.state === 'nopage', taken: x.state === 'busy' && !ours ? x.name || 'outro objeto' : '', old };
}
async function doLink(l: Link): Promise<string> {
  const key = linkKey(l.ref), sent = { ...get().settings.sent };
  if (l.old) { const [r] = await api.send([`Delete Executor ${l.old} /nc`], true); if (r?.status !== 'ok' && !/#14\b/.test(r?.error ?? '')) return `A mesa não liberou o executor ${l.old}: ${r?.error ?? 'sem resposta'}`; }
  if (!l.at) { delete sent[key]; setSetting('sent', sent); return ''; }
  if (l.taken) { const [r] = await api.send([`Delete Executor ${l.at} /nc`], true); if (r?.status !== 'ok') return `A mesa não liberou o executor ${l.at}: ${r?.error ?? 'sem resposta'}`; }
  const r = await api.send([...(l.newPage ? [`Store Page ${l.page}`] : []), ...l.lines, `List Executor ${l.at}`]), bad = r.find(x => x.status !== 'ok'); if (bad) return `Executor ${l.at}: ${bad.error ?? 'sem confirmação da mesa'}`;
  const x = readExec(r.at(-1)!.reply, l.at); if (x.state !== 'busy' || x.seq !== Number(l.ref.split(' ')[1])) return `A mesa não confirmou o executor ${l.at}.`;
  setSetting('sent', { ...sent, [key]: [l.at, ...l.lines].join('|') }); return '';
}
/** Usado pela tela Mesa depois de criar a sequence. Executor ocupado fica como está e volta como aviso. */
export async function linkAfter(b: Block): Promise<string> {
  if (!b.key || get().link.mode !== 'real') return ''; const p = get().project!, n = Number(b.ref.split(' ')[1]), o = [...p.effects, ...p.motions].find(x => x.maId === n && x.key); if (!o) return '';
  const l = await planLink(o.id, b, true); return !l ? '' : typeof l === 'string' ? l : l.taken ? `O executor ${l.at} já tem "${l.taken}" e não foi trocado.` : doLink(l);
}
const plain = (s: string) => s.replace(/[^\x20-\x7e]+/g, '').replace(/\s+/g, ' ').trim();

/** Objetos do projeto como vão para a mesa, sem os aparelhos que ela não tem. */
export const blocksFor = (gone: Set<number>): DeskBlock[] => { const { project, profiles } = get(); if (!project) return [];
  // Uma macro que chama outra vai depois dela.
  const c = { project, profiles }, all = project.macros.map(m => ({ ...macroBlock(c, m), left: [] as number[] })), macros: DeskBlock[] = [], walk = (b: DeskBlock, up: DeskBlock[] = []) => { if (macros.includes(b) || up.includes(b)) return; for (const d of all) if (b.needs.includes(d.ref)) walk(d, [...up, b]); macros.push(b); }; all.forEach(b => walk(b));
  return [...forDesk(c, gone, x => collect(x, { ...EVERYTHING, macros: false })), ...macros]; };
export const leftText = (l: number[]) => (!l.length ? '' : l.length === 1 ? `O aparelho ${l[0]} não está na mesa e fica de fora. ` : `Os aparelhos ${l.slice(0, 8).join(', ')}${l.length > 8 ? ` e mais ${l.length - 8}` : ''} não estão na mesa e ficam de fora. `);
/** O objeto e tudo de que ele depende, na ordem em que precisam ser criados. */
export function chainOf(id: string, gone = new Set<number>()): DeskBlock[] | null {
  const { project: p, profiles } = get(); if (!p) return null; const c = { project: p, profiles }, all = new Map(blocksFor(gone).map(b => [b.ref, b])), e = p.effects.find(x => x.id === id), mac = p.macros.find(x => x.id === id), o = e ?? p.scenes.find(x => x.id === id) ?? p.motions.find(x => x.id === id) ?? mac; if (!o) return null;
  const top = e && isNative(e) ? forDesk(c, gone, x => [nativeCue(x, e)])[0] : all.get(`${mac ? 'Macro 1.' : 'Sequence '}${o.maId}`); if (!top) return null;
  const out: DeskBlock[] = [], walk = (b: DeskBlock) => { if (out.includes(b)) return; for (const n of b.needs) { const d = all.get(n); if (d && d !== b) walk(d); } out.push(b); }; walk(top); return out;
}
let busy = false;
/** Cria na mesa o que faltar, confere e dispara. Com play desligado, só grava. Nada que não seja deste projeto é substituído. */
async function once(id: string, name: string, play: boolean) {
  if (busy) return toast('Aguarde a criação em andamento terminar.', 'info'); busy = true;
  try { await attempt(() => go(id, name, play)); } finally { busy = false; }
}
export const runOnDesk = (id: string, name: string) => once(id, name, true);
export const saveOnDesk = (id: string, name: string) => once(id, name, false);
async function go(id: string, name: string, play: boolean) {
  const chain = chainOf(id, await absent()); if (!chain) return toast(`${name} não foi encontrado neste projeto.`, 'bad'); const top = chain[chain.length - 1], n = Number(top.ref.split(' ')[1]);
  if (top.type === 'Macro' ? get().project!.macros.some(m => m.id !== id && `Macro 1.${m.maId}` === top.ref) : seqClash(id, n)) return toast(`${top.ref} também é usada por outro item deste projeto. Troque um dos números.`, 'bad');
  const fx = chain.find(b => b.ref.startsWith('Effect 1.')); if (fx && top.type === 'Efeito nativo' && fxClash(id, Number(fx.ref.slice(9)))) return toast(`${fx.ref} também é usado por outro efeito deste projeto. Troque um dos números.`, 'bad');
  const empty = chain.find(b => !b.lines.length); if (empty) return toast(`${empty.name}: ${empty.warnings[0] ?? 'não gera nada para a mesa.'}`, 'bad');
  const used = fidsOf(chain.flatMap(b => b.lines)), left = [...new Set(chain.flatMap(b => b.left))].sort((a, b) => a - b), other = outside().filter(x => x.other && used.has(x.fid)); if (other.length) return toast(`"${name}" usa os IDs ${other.slice(0, 8).map(x => x.fid).join(', ')}, que na mesa são outros aparelhos. Troque os IDs em Aparelhos antes de enviar.`, 'bad');
  const todo: { b: DeskBlock; old: boolean }[] = [];
  for (const b of chain) {
    const [r] = await api.send([`List ${b.ref}`]); if (!r || r.status === 'unverified' || r.status === 'blocked') return toast(r?.error ?? 'A mesa não respondeu.', 'bad');
    if (!objectExists(r.reply)) { todo.push({ b, old: false }); continue; }
    const label = b.lines.find(l => l.startsWith(`Label ${b.ref} "`))?.split('"')[1] ?? '', known = get().settings.sent[key(b)], there = nameIn(r.reply, b.ref);
    if (label && there && plain(there) !== plain(label) && !known) return toast(`${b.ref} já existe na mesa com outro nome e não foi alterado. Troque o número de "${b.name}" aqui.`, 'bad');
    if ((known && known !== sig(b)) || b.needs.some(x => todo.some(t => t.old && t.b.ref === x && !/^(Group|Preset) /.test(x)))) todo.push({ b, old: true });
  }
  const link = await planLink(id, top, todo.length > 0); if (typeof link === 'string') return toast(link, 'bad'); let made = '';
  if (todo.length || link) {
    const wire = !link ? '' : `${link.at ? `O executor ${link.at} passa a comandar "${name}". ` : ''}${link.taken ? `Ele tem "${link.taken}", que sai do executor mas continua na mesa. ` : ''}${link.newPage ? `A página ${link.page} será criada. ` : ''}${link.old ? `O executor ${link.old}, usado antes, fica livre. ` : ''}`;
    const fresh = todo.filter(t => !t.old), old = todo.filter(t => t.old), names = (l: typeof todo) => l.map(t => `${t.b.name} (${t.b.ref})`).join(', ');
    if (!(await confirm(!todo.length ? (link!.at ? `Ligar "${name}" ao executor ${link!.at}?` : `Soltar o executor ${link!.old}?`) : old.length ? `Atualizar "${name}" na mesa?` : play ? `Criar "${name}" na mesa e rodar?` : `Gravar "${name}" na mesa?`, `${wire}${fresh.length ? `Serão criados: ${names(fresh)}. ` : ''}${old.length ? `Mudaram aqui e serão substituídos na mesa: ${names(old)}. ` : ''}${leftText(left)}${todo.some(t => t.b.type !== 'Macro') ? 'O programmer do usuário conectado será limpo.' : ''}`, `${!todo.length ? 'Aplicar' : old.length ? 'Atualizar' : play ? 'Criar' : 'Gravar na mesa'}${play ? ' e rodar' : ''}`, old.length > 0 || !!link?.taken))) return;
    toast(`Criando "${name}" na mesa. Aguarde.`, 'info');
    const bad = await quiet(async () => {
      for (const { b, old: had } of todo) {
        const soft = /^(Group|Preset) /.test(b.ref);
        if (had && !soft) { if (b.ref.startsWith('Sequence')) await api.send([`Off ${b.ref}`]); const [d] = await api.send([`Delete ${b.ref} /nc`], true); if (d?.status !== 'ok') return `A mesa não apagou a versão antiga de ${b.ref}: ${d?.error ?? 'sem resposta'}`; }
        const r = await api.create(b, had && soft); if (r.status !== 'created') return `${b.name}: ${r.detail}`; remember(b);
      }
      if (link) { const e = await doLink(link); if (e) return e; made = link.at ? ` No executor ${link.at}.` : ''; }
      return '';
    });
    if (bad) return toast(bad, 'bad');
  }
  if (!play) return toast(todo.length || link ? `"${name}" está na mesa: ${top.ref}.${made} Salve o show na mesa para guardar.` : `"${name}" já está na mesa: ${top.ref}.`);
  // O programador tem prioridade sobre a sequence: o que o efeito usa precisa estar livre.
  const text = chain.flatMap(b => b.lines).join('\n'), attrs = [...new Set([...text.matchAll(/Attribute "(\w+)"/g)].map(m => m[1]))], fids = fidsOf([text]), ids = get().project!.fixtures.filter(f => fids.has(f.fid)).map(f => f.id);
  await release('prog', ids, attrs);
  // Go Sequence ignora o fader, e só o executor aceita o botão para desligar.
  const [r] = await api.send([top.key ? `Go Executor ${top.key.at}` : `Go ${top.ref}`]); if (r?.status !== 'ok') return toast(`A mesa não disparou "${name}": ${r?.error ?? 'sem resposta'}`, 'bad');
  toast(`"${name}" está rodando na mesa.${made}${top.key?.lines.some(l => l.startsWith('Assign Master')) ? ' A luz segue o fader: se ele estiver em zero, levante.' : ''}${!attrs.includes('DIM') && ids.length && ids.every(i => (valuesOf(i).DIM ?? 100) < 1) ? ' Os aparelhos estão apagados: aumente o dimmer para ver.' : ''}`);
}
/** Off Sequence não desliga o que o executor disparou. O executor só é tocado se ainda tiver esta sequence. Devolve o erro, ou vazio. */
async function offKey(n: number, at?: string): Promise<string> {
  if (!at) return ''; const [l] = await api.send([`List Executor ${at}`]), x = readExec(l?.reply ?? '', at); if (x.state !== 'busy' || x.seq !== n) return '';
  const [o] = await api.send([`Off Executor ${at}`]); return o?.status === 'ok' ? '' : `executor ${at}: ${o?.error ?? 'sem confirmação'}`;
}
const sentAt = (n: number) => get().settings.sent[linkKey(`Sequence ${n}`)]?.split('|')[0];
/** Executores em que a sequence pode ter sido ligada: o escolhido no efeito, o da cena e o último enviado. */
function execsOf(id: string, n: number): string[] {
  const p = get().project!, k = [...p.effects, ...p.motions].find(i => i.id === id)?.key, s = p.scenes.find(i => i.id === id)?.executor ?? '';
  return [...new Set([k && !keyError(k) ? keyAt(k) : '', /^\d+\.\d+$/.test(s) ? s : '', sentAt(n) ?? ''])].filter(Boolean);
}
/** Desliga tudo do projeto. Um item que não está na mesa, ou que falha, não impede os outros. */
export async function stopAll(list: { id: string; n: number }[]) {
  const bad: string[] = []; let off = 0;
  for (const x of list) {
    for (const at of execsOf(x.id, x.n)) { const e = await offKey(x.n, at); if (e) bad.push(e); }
    const [r] = await api.send([`Off Sequence ${x.n}`]); if (r?.status === 'ok') off++; else if (!/#(14|72)\b/.test(r?.error ?? '')) bad.push(`Sequence ${x.n}: ${r?.error ?? 'sem confirmação'}`);
  }
  toast(bad.length ? `A mesa não desligou tudo. ${bad.slice(0, 3).join('; ')}` : off ? 'Cenas, efeitos e movimentos deste projeto desligados na mesa.' : 'Nada deste projeto está na mesa.', bad.length ? 'bad' : 'info');
}
export async function stopOnDesk(id: string, name: string) {
  const chain = chainOf(id); if (!chain) return; const top = chain[chain.length - 1], n = Number(top.ref.split(' ')[1]);
  const bad = await attempt(async () => { for (const at of execsOf(id, n)) { const e = await offKey(n, at); if (e) return e; } return ''; }); if (bad === undefined) return; if (bad) return toast(`A mesa não desligou o ${bad}`, 'bad');
  const [r] = (await attempt(() => api.send([`Off ${top.ref}`]))) ?? [];
  if (r?.status === 'ok') toast(`"${name}" foi desligado na mesa.`); else if (r) toast(/#(14|72)\b/.test(r.error ?? '') ? `"${name}" ainda não foi criado na mesa.` : `A mesa não desligou "${name}": ${r.error ?? 'sem confirmação'}`, 'info');
}

export type Kind = 'groups' | 'presets' | 'effects' | 'motions' | 'scenes' | 'macros';
export interface Item { c: Kind; id: string }
const ORDER: Kind[] = ['macros', 'scenes', 'motions', 'effects', 'presets', 'groups'];
/** Item do projeto que gerou um objeto da lista da tela Mesa. */
export function ownerOf(ref: string): Item | null {
  const p = get().project; if (!p) return null; const n = Number(ref.split(/[ .]/).pop()), hit = (c: Kind, f: (x: never) => boolean): Item[] => (p[c] as { id: string }[]).filter(x => f(x as never)).map(x => ({ c, id: x.id }));
  const all = ref.startsWith('Group ') ? hit('groups', (x: Project['groups'][0]) => x.maId === n) : ref.startsWith('Preset ') ? hit('presets', (x: Project['presets'][0]) => presetRef(x) === ref) : ref.startsWith('Macro ') ? hit('macros', (x: Project['macros'][0]) => x.maId === n) : ref.startsWith('Effect ') ? hit('effects', (x: Project['effects'][0]) => isNative(x) && fxNo(x) === n)
    : [...hit('scenes', (x: Project['scenes'][0]) => x.maId === n), ...hit('motions', (x: Project['motions'][0]) => x.maId === n), ...hit('effects', (x: Project['effects'][0]) => x.maId === n && (!isNative(x) || !!x.key))];
  return all.length === 1 ? all[0] : null;
}
/** O que o item pode ter deixado na mesa, na ordem de apagar. Um efeito nativo tem a sequence que o chama e o próprio efeito. */
function refsOf(i: Item): string[] {
  const p = get().project!; if (i.c === 'groups') return p.groups.filter(x => x.id === i.id).map(x => `Group ${x.maId}`); if (i.c === 'presets') return p.presets.filter(x => x.id === i.id).map(presetRef); if (i.c === 'macros') return p.macros.filter(x => x.id === i.id).map(x => `Macro 1.${x.maId}`);
  if (i.c === 'effects') return p.effects.filter(x => x.id === i.id).flatMap(x => [...(!isNative(x) || x.key || (get().settings.sent[`${p.id}|Sequence ${x.maId}`] && !seqClash(x.id, x.maId)) ? [`Sequence ${x.maId}`] : []), ...(isNative(x) ? [`Effect 1.${fxNo(x)}`] : [])]); return (p[i.c] as { id: string; maId: number }[]).filter(x => x.id === i.id).map(x => `Sequence ${x.maId}`);
}
/** Apaga da mesa só o que saiu deste projeto: enviado por aqui ou com o mesmo nome. Devolve o que ficou por ter outro nome. */
async function wipe(list: Item[]): Promise<string[]> {
  const p = get().project!, kept: string[] = [];
  for (const i of list) for (const ref of refsOf(i)) {
    const o = (p[i.c] as { id: string; name: string; maId: number }[]).find(x => x.id === i.id)!, id = `${p.id}|${ref}`, [r] = await api.send([`List ${ref}`]); if (!r || (r.status !== 'ok' && r.status !== 'error')) throw new Error(r?.error ?? 'A mesa não respondeu.');
    const forget = () => { const sent = { ...get().settings.sent }; delete sent[id]; delete sent[linkKey(ref)]; setSetting('sent', sent); };
    if (r.status === 'error' || !objectExists(r.reply)) { forget(); continue; }
    if (!get().settings.sent[id] && plain(nameIn(r.reply, ref)) !== plain(maName(o.name))) { kept.push(ref); continue; }
    if (ref.startsWith('Sequence ')) {
      const n = Number(ref.split(' ')[1]);
      for (const at of execsOf(i.id, n)) { const [l] = await api.send([`List Executor ${at}`]), x = readExec(l?.reply ?? '', at); if (x.state !== 'busy' || x.seq !== n) continue; const d = (await api.send([`Off Executor ${at}`, `Delete Executor ${at} /nc`], true)).find(z => z.status !== 'ok'); if (d) throw new Error(`A mesa não liberou o executor ${at}: ${d.error ?? 'sem confirmação'}`); }
      await api.send([`Off ${ref}`]);
    }
    const [d] = await api.send([`Delete ${ref} /nc`], true), [again] = await api.send([`List ${ref}`]); if (d?.status !== 'ok' || !again || again.status === 'unverified' || (again.status === 'ok' && objectExists(again.reply))) throw new Error(`A mesa não apagou ${ref}: ${d?.error ?? 'ele continua lá'}`); forget();
  }
  return kept;
}
/** Exclui itens do projeto e, se o operador marcar, também da mesa. */
export async function removeItems(items: Item[]): Promise<boolean> {
  const p = get().project; if (!p) return false; const list = ORDER.flatMap(c => items.filter(i => i.c === c && (p[c] as { id: string }[]).some(x => x.id === i.id))); if (!list.length) return false;
  const ids = new Set(list.map(i => i.id)), nameOf = (i: Item) => (p[i.c] as { id: string; name: string }[]).find(x => x.id === i.id)!.name, has = (x?: string) => !!x && ids.has(x), gone = new Set(p.macros.filter(m => ids.has(m.id)).map(m => String(m.maId)));
  const users = [...p.scenes.filter(s => s.cues.some(q => has(q.macroId) || q.items.some(t => has(t.refId) || has(t.groupId)))), ...p.effects.filter(e => has(e.groupId)), ...p.macros.filter(m => m.steps.some(s => has(s.ref) || (s.kind === 'macro' && gone.has(s.text ?? ''))))].filter(x => !ids.has(x.id)).map(x => `"${x.name}"`);
  const real = get().link.state === 'online' && get().link.mode === 'real', short = (l: string[]) => l.slice(0, 6).join(', ') + (l.length > 6 ? ` e mais ${l.length - 6}` : '');
  const v = await ask({ title: list.length === 1 ? `Excluir ${LABEL[list[0].c]} "${nameOf(list[0])}"?` : `Excluir ${list.length} itens?`, text: `${list.length > 1 ? `${short(list.map(nameOf))}. ` : ''}${users.length ? `Em uso por ${short(users)}, que ficará sem este conteúdo. ` : ''}No programa, você pode restaurar depois em Ajustes > Histórico. ${real ? 'Na mesa, não.' : 'Para apagar também da mesa, conecte em modo Real.'}`, ok: 'Excluir', danger: true, check: real ? 'Apagar também da mesa' : undefined }); if (v === null) return false;
  let kept: string[] = [];
  if (v === 'check') { const r = await quiet(() => attempt(() => wipe(list))); if (!r) return false; kept = r; }
  edit(q => Object.fromEntries(ORDER.map(c => [c, (q[c] as { id: string }[]).filter(x => !ids.has(x.id))])) as Partial<Project>);
  if (kept.length) toast(`Excluído do programa. Na mesa, ${short(kept)} tem outro nome e não foi apagado.`, 'info'); else if (v === 'check') toast(`${list.length === 1 ? 'Excluído' : 'Excluídos'} do programa e da mesa. Salve o show na mesa para guardar.`);
  return true;
}

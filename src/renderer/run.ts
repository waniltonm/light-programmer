import type { Block } from '../shared/ma.ts';
import { nameIn, nativeCue, objectExists } from '../shared/ma.ts';
import { keyAt, keyClash, keyError, readExec } from '../shared/deskkey.ts';
import { collect, EVERYTHING } from '../shared/exporter.ts';
import { isNative } from '../shared/fx.ts';
import { api, attempt, byIds, confirm, fxClash, get, seqClash, setSetting, toast } from './store.ts';
import { outside, quiet, release, valuesOf } from './engine.ts';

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

/** O objeto e tudo de que ele depende, na ordem em que precisam ser criados. */
export function chainOf(id: string): Block[] | null {
  const { project: p, profiles } = get(); if (!p) return null; const c = { project: p, profiles }, all = new Map(collect(c, { ...EVERYTHING, macros: false }).map(b => [b.ref, b])), e = p.effects.find(x => x.id === id), o = e ?? p.scenes.find(x => x.id === id) ?? p.motions.find(x => x.id === id); if (!o) return null;
  const top = e && isNative(e) ? nativeCue(c, e) : all.get(`Sequence ${o.maId}`); if (!top) return null;
  const out: Block[] = [], walk = (b: Block) => { if (out.includes(b)) return; for (const n of b.needs) { const d = all.get(n); if (d && d !== b) walk(d); } out.push(b); }; walk(top); return out;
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
  const chain = chainOf(id); if (!chain) return toast(`${name} não foi encontrado neste projeto.`, 'bad'); const top = chain[chain.length - 1], n = Number(top.ref.split(' ')[1]);
  if (seqClash(id, n)) return toast(`${top.ref} também é usada por outro item deste projeto. Troque um dos números.`, 'bad');
  const fx = chain.find(b => b.ref.startsWith('Effect 1.')); if (fx && top.type === 'Efeito nativo' && fxClash(id, Number(fx.ref.slice(9)))) return toast(`${fx.ref} também é usado por outro efeito deste projeto. Troque um dos números.`, 'bad');
  const empty = chain.find(b => !b.lines.length); if (empty) return toast(`${empty.name}: ${empty.warnings[0] ?? 'não gera nada para a mesa.'}`, 'bad');
  const used = new Set(chain.flatMap(b => b.lines).flatMap(l => [...l.matchAll(/Fixture ([\d+ ]+)/g)].flatMap(m => m[1].split('+').map(Number)))), other = outside().filter(x => x.other && used.has(x.fid)); if (other.length) return toast(`"${name}" usa os IDs ${other.slice(0, 8).map(x => x.fid).join(', ')}, que na mesa são outros aparelhos. Troque os IDs em Aparelhos antes de enviar.`, 'bad');
  const todo: { b: Block; old: boolean }[] = [];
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
    if (!(await confirm(!todo.length ? (link!.at ? `Ligar "${name}" ao executor ${link!.at}?` : `Soltar o executor ${link!.old}?`) : old.length ? `Atualizar "${name}" na mesa?` : play ? `Criar "${name}" na mesa e rodar?` : `Gravar "${name}" na mesa?`, `${wire}${fresh.length ? `Serão criados: ${names(fresh)}. ` : ''}${old.length ? `Mudaram aqui e serão substituídos na mesa: ${names(old)}. ` : ''}${todo.length ? 'O programmer do usuário conectado será limpo.' : ''}`, `${!todo.length ? 'Aplicar' : old.length ? 'Atualizar' : play ? 'Criar' : 'Gravar na mesa'}${play ? ' e rodar' : ''}`, old.length > 0 || !!link?.taken))) return;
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
  const text = chain.flatMap(b => b.lines).join('\n'), attrs = [...new Set([...text.matchAll(/Attribute "(\w+)"/g)].map(m => m[1]))], fids = new Set([...text.matchAll(/Fixture ([\d+ ]+)/g)].flatMap(m => m[1].split('+').map(Number))), ids = get().project!.fixtures.filter(f => fids.has(f.fid)).map(f => f.id);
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
/** Desliga tudo do projeto. Um item que não está na mesa, ou que falha, não impede os outros. */
export async function stopAll(list: { id: string; n: number }[]) {
  const p = get().project!, items = [...p.effects, ...p.motions], bad: string[] = []; let off = 0;
  for (const x of list) {
    const k = items.find(i => i.id === x.id)?.key; for (const at of new Set([k && keyAt(k), sentAt(x.n)])) { const e = await offKey(x.n, at); if (e) bad.push(e); }
    const [r] = await api.send([`Off Sequence ${x.n}`]); if (r?.status === 'ok') off++; else if (!/#(14|72)\b/.test(r?.error ?? '')) bad.push(`Sequence ${x.n}: ${r?.error ?? 'sem confirmação'}`);
  }
  toast(bad.length ? `A mesa não desligou tudo. ${bad.slice(0, 3).join('; ')}` : off ? 'Cenas, efeitos e movimentos deste projeto desligados na mesa.' : 'Nada deste projeto está na mesa.', bad.length ? 'bad' : 'info');
}
export async function stopOnDesk(id: string, name: string) {
  const chain = chainOf(id); if (!chain) return; const top = chain[chain.length - 1], n = Number(top.ref.split(' ')[1]), at = top.key?.at ?? sentAt(n);
  const bad = await attempt(() => offKey(n, at)); if (bad) return toast(`A mesa não desligou o ${bad}`, 'bad');
  const [r] = (await attempt(() => api.send([`Off ${top.ref}`]))) ?? [];
  if (r?.status === 'ok') toast(`"${name}" foi desligado na mesa.`); else if (r) toast(/#(14|72)\b/.test(r.error ?? '') ? `"${name}" ainda não foi criado na mesa.` : `A mesa não desligou "${name}": ${r.error ?? 'sem confirmação'}`, 'info');
}

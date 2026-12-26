import type { Block } from '../shared/ma.ts';
import { nameIn, objectExists, sceneBlock } from '../shared/ma.ts';
import { collect, EVERYTHING } from '../shared/exporter.ts';
import { isNative } from '../shared/fx.ts';
import { api, attempt, byIds, confirm, get, seqClash, setSetting, toast } from './store.ts';
import { outside, quiet, release, valuesOf } from './engine.ts';

/** O que este programa já criou na mesa, para saber se um objeto mudou aqui desde então. */
const sig = (b: Block) => { let h = 5381; for (const c of b.lines.join('\n')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const key = (b: Block) => `${get().project!.id}|${b.ref}`;
export const remember = (b: Block) => setSetting('sent', { ...get().settings.sent, [key(b)]: sig(b) });
const plain = (s: string) => s.replace(/[^\x20-\x7e]+/g, '').replace(/\s+/g, ' ').trim();

/** O objeto e tudo de que ele depende, na ordem em que precisam ser criados. */
export function chainOf(id: string): Block[] | null {
  const { project: p, profiles } = get(); if (!p) return null; const c = { project: p, profiles }, all = new Map(collect(c, { ...EVERYTHING, macros: false }).map(b => [b.ref, b])), e = p.effects.find(x => x.id === id), o = e ?? p.scenes.find(x => x.id === id) ?? p.motions.find(x => x.id === id); if (!o) return null;
  // Um efeito nativo precisa de uma cue que o chame para poder rodar e parar sozinho.
  const top = e && isNative(e) ? { ...sceneBlock(c, { id: e.id, maId: e.maId, name: e.name, category: '', executor: '', cues: [{ id: 'q', name: e.name, fade: 0.5, delay: 0, trig: 'go', trigTime: 0, items: [{ id: 'i', groupId: e.groupId, kind: 'effect', refId: e.id }] }] }), type: 'Efeito nativo' } : all.get(`Sequence ${o.maId}`); if (!top) return null;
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
  if (todo.length) {
    const fresh = todo.filter(t => !t.old), old = todo.filter(t => t.old), names = (l: typeof todo) => l.map(t => `${t.b.name} (${t.b.ref})`).join(', ');
    if (!(await confirm(old.length ? `Atualizar "${name}" na mesa?` : play ? `Criar "${name}" na mesa e rodar?` : `Gravar "${name}" na mesa?`, `${fresh.length ? `Serão criados: ${names(fresh)}. ` : ''}${old.length ? `Mudaram aqui e serão substituídos na mesa: ${names(old)}. ` : ''}O programmer do usuário conectado será limpo.`, `${old.length ? 'Atualizar' : play ? 'Criar' : 'Gravar na mesa'}${play ? ' e rodar' : ''}`, old.length > 0))) return;
    toast(`Criando "${name}" na mesa. Aguarde.`, 'info');
    const bad = await quiet(async () => {
      for (const { b, old: had } of todo) {
        const soft = /^(Group|Preset) /.test(b.ref);
        if (had && !soft) { if (b.ref.startsWith('Sequence')) await api.send([`Off ${b.ref}`]); const [d] = await api.send([`Delete ${b.ref} /nc`], true); if (d?.status !== 'ok') return `A mesa não apagou a versão antiga de ${b.ref}: ${d?.error ?? 'sem resposta'}`; }
        const r = await api.create(b, had && soft); if (r.status !== 'created') return `${b.name}: ${r.detail}`; remember(b);
      }
      return '';
    });
    if (bad) return toast(bad, 'bad');
  }
  if (!play) return toast(todo.length ? `"${name}" está na mesa: ${top.ref}. Salve o show na mesa para guardar.` : `"${name}" já está na mesa: ${top.ref}.`);
  // O programador tem prioridade sobre a sequence: o que o efeito usa precisa estar livre.
  const text = chain.flatMap(b => b.lines).join('\n'), attrs = [...new Set([...text.matchAll(/Attribute "(\w+)"/g)].map(m => m[1]))], fids = new Set([...text.matchAll(/Fixture ([\d+ ]+)/g)].flatMap(m => m[1].split('+').map(Number))), ids = get().project!.fixtures.filter(f => fids.has(f.fid)).map(f => f.id);
  await release('prog', ids, attrs);
  const [r] = await api.send([`Go ${top.ref}`]); if (r?.status !== 'ok') return toast(`A mesa não disparou "${name}": ${r?.error ?? 'sem resposta'}`, 'bad');
  toast(`"${name}" está rodando na mesa.${!attrs.includes('DIM') && ids.length && ids.every(i => (valuesOf(i).DIM ?? 100) < 1) ? ' Os aparelhos estão apagados: aumente o dimmer para ver.' : ''}`);
}
export async function stopOnDesk(id: string, name: string) {
  const chain = chainOf(id); if (!chain) return; const [r] = (await attempt(() => api.send([`Off ${chain[chain.length - 1].ref}`]))) ?? [];
  if (r?.status === 'ok') toast(`"${name}" foi desligado na mesa.`); else if (r) toast(/#(14|72)\b/.test(r.error ?? '') ? `"${name}" ainda não foi criado na mesa.` : `A mesa não desligou "${name}": ${r.error ?? 'sem confirmação'}`, 'info');
}

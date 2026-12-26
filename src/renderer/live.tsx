import { useState } from 'react';
import { planPatch, type PatchPlan, noPlace, profileFromDesk, typeTree, type DeskType } from '../shared/patch.ts';
import { parseMount, parsePatch, type DeskFixture, type DeskMount } from '../shared/ma.ts';
import { type Fixture, type Mount, type Profile, uid } from '../shared/types.ts';
import { checkLink, type CheckRow } from './engine.ts';
import { remount } from '../shared/geometry.ts';
import { api, attempt, confirm, edit, toast, useP, useS, get, set } from './store.ts';
import { Btn, Modal, Pick, Seg } from './ui.tsx';

/** Envia valores a cada aparelho, lê a saída da mesa e compara. */
export function LinkTest() {
  const real = useS(s => s.link.state === 'online' && s.link.mode === 'real'), has = useS(s => !!s.project?.fixtures.length), [busy, setBusy] = useState(false), [res, setRes] = useState<{ rows: CheckRow[]; ms: number } | null>(null);
  const test = async () => { if (!(await confirm('Testar os dois lados?', 'Todos os aparelhos do projeto vão se mover e acender por alguns segundos, com valores diferentes, e depois são liberados.', 'Testar', false))) return; setBusy(true); try { const r = await attempt(checkLink); if (r) setRes(r); else toast('O teste não começou. Confira a conexão e o modo Real.', 'bad'); } finally { setBusy(false); } };
  return <><Btn icon="check" tip="Envia valores a cada aparelho, lê o que saiu da mesa e mostra quem não bateu." disabled={!real || !has || busy} why={busy ? 'Aguarde o teste atual.' : !has ? 'Abra um projeto com aparelhos.' : 'Conecte e entre no modo Real.'} onClick={() => void test()}>{busy ? 'Testando' : 'Testar os dois lados'}</Btn>
    {res && <Modal title={res.rows.every(r => r.ok) ? 'Os dois lados estão iguais' : 'Há diferenças entre os dois lados'} close={() => setRes(null)}><p>{res.rows.filter(r => r.ok).length} de {res.rows.length} aparelhos certos{res.ms ? `, com resposta em ${(res.ms / 1000).toFixed(1).replace('.', ',')} s` : ''}.</p><div className="scroll"><table><thead><tr><th>ID</th><th>Aparelho</th><th>Resultado</th></tr></thead><tbody>{res.rows.map((r, i) => <tr key={i}><td>{r.fid}</td><td>{r.name}</td><td className={r.ok ? 'good' : 'bad'}>{r.note}</td></tr>)}</tbody></table></div><div className="row foot"><i className="gap" /><Btn kind="primary" tip="Fecha o resultado." onClick={() => setRes(null)}>Fechar</Btn></div></Modal>}</>;
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Perfil mais provável: o que o projeto já usa para esse tipo, ou o modelo cujo nome inteiro está no tipo da mesa. */
export function guessProfile(type: string, rows: DeskFixture[], fixtures: Fixture[], profiles: Profile[]): string {
  const ids = new Set(rows.filter(r => r.type === type).map(r => r.fid)), known = fixtures.find(f => ids.has(f.fid)); if (known) return known.profileId;
  const t = new Set(plain(type)); return profiles.map(p => ({ id: p.id, w: plain(p.model) })).filter(x => x.w.length && x.w.every(w => t.has(w))).sort((a, b) => b.w.length - a.w.length)[0]?.id ?? '';
}
export const readPatch = async (): Promise<DeskFixture[] | null> => { const r = (await attempt(() => api.send(['List Fixture'])))?.[0]; if (!r) return null; if (r.status !== 'ok') { toast(r.status === 'simulated' ? 'Passe para o modo Teste ou Real para ler a mesa.' : r.error || 'A mesa não respondeu.', 'bad'); return null; } const d = parsePatch(r.reply); if (!d.length) { toast('A mesa não tem aparelhos com endereço.', 'bad'); return null; } return d; };
const typeName = (t: DeskType) => `${t.name} ${t.mode}`.trim(), same = (a: string, b: string) => plain(a).join() === plain(b).join();
/** Lê o tipo na mesa e guarda como perfil na biblioteca. */
export async function profileOfType(t: DeskType): Promise<Profile | undefined> {
  return attempt(async () => { const d = await api.deskType(t.no), tree = typeTree(d.text, d.tag); if (!tree) throw new Error('A mesa não enviou os dados do aparelho. Tente de novo.'); const r = profileFromDesk(t, tree); if (!r.profile.channels.length) throw new Error(`${t.name} não tem canais para trazer.`); await api.saveProfile(r.profile); set({ profiles: [r.profile, ...get().profiles] }); toast(`Perfil "${t.name}" criado com ${r.profile.channels.length} atributos.`); r.notes.forEach(n => toast(n, 'info')); return r.profile; });
}
/** Lista os tipos da mesa para virar perfil, mesmo sem aparelho no patch. */
export function DeskTypes({ types, close, open }: { types: DeskType[]; close: () => void; open: (p: Profile) => void }) {
  const [busy, setBusy] = useState(0), ps = useS(s => s.profiles);
  return <Modal title="Criar perfil pela mesa" close={close}><p>Escolha um tipo de aparelho do show aberto na mesa. O programa copia canais, faixas, rodas e cores.</p><div className="scroll"><table><thead><tr><th>Tipo</th><th>Modo</th><th>Canais</th><th /></tr></thead><tbody>{types.map(t => <tr key={t.no}><td>{t.maker} {t.name}{ps.some(p => same(p.model, t.name) && p.footprint === t.footprint) && <small> (já na biblioteca)</small>}</td><td>{t.mode}</td><td>{t.footprint}</td><td><Btn tip={`Cria um perfil com os dados de ${t.name} e abre para conferência.`} disabled={busy > 0} why="Lendo a mesa." onClick={async () => { setBusy(t.no); const p = await profileOfType(t); setBusy(0); if (p) open(p); }}>{busy === t.no ? 'Lendo...' : 'Criar perfil'}</Btn></td></tr>)}</tbody></table></div><p className="muted">A mesa não é alterada.</p><div className="row foot"><i className="gap" /><Btn tip="Fecha a lista." onClick={close}>Fechar</Btn></div></Modal>;
}
/** Compara o projeto com o patch da mesa, para mostrar o que será criado nela. */
export async function readPlan(): Promise<PatchPlan | null> {
  const p = get().project; if (!p) return null; const r = (await attempt(() => api.send(['List Fixture'])))?.[0]; if (r?.status !== 'ok') { if (r) toast(r.error || 'A mesa não respondeu.', 'bad'); return null; } const types = await attempt(() => api.deskTypes()); return types ? planPatch(p.fixtures, get().profiles, parsePatch(r.reply), types) : null;
}
export function SendPatch({ plan, close }: { plan: PatchPlan; close: () => void }) {
  const [busy, setBusy] = useState(false), n = plan.add.length, fresh = plan.types.filter(t => t.isNew), lost = fresh.flatMap(t => noPlace(t.profile).map(a => `${a} (${t.profile.model})`)), real = useS(s => s.link.mode === 'real');
  const go = async () => { setBusy(true); const r = await attempt(() => api.deskPatch(plan.types, plan.add)); setBusy(false); if (!r) return; if (r.missing.length) toast(`A mesa não confirmou os aparelhos ${r.missing.join(', ')}.`, 'bad'); else { toast(`${r.made.length} ${r.made.length === 1 ? 'aparelho criado e conferido' : 'aparelhos criados e conferidos'} na mesa.`); close(); } };
  return <Modal wide title="Enviar patch para a mesa" close={busy ? () => {} : close}><p>{n} {n === 1 ? 'aparelho novo' : 'aparelhos novos'}, {plan.same.length} já na mesa e {plan.blocked.length} com conflito. Nada que já existe na mesa é alterado.</p>
    {n > 0 && <div className="scroll"><table><thead><tr><th>ID</th><th>Nome</th><th>Endereço</th><th>Tipo na mesa</th></tr></thead><tbody>{plan.add.map(f => { const t = plan.types.find(x => x.profile.id === f.profileId)!; return <tr key={f.id}><td>{f.fid}</td><td>{f.name}</td><td>{f.universe}.{String(f.address).padStart(3, '0')}</td><td>{t.label}{t.isNew ? ' (novo)' : ''}</td></tr>; })}</tbody></table></div>}
    {plan.blocked.length > 0 && <ul className="issues">{plan.blocked.slice(0, 8).map(b => <li key={b.f.id} className="erro">{b.f.name}: {b.why}.</li>)}{plan.blocked.length > 8 && <li>E mais {plan.blocked.length - 8}.</li>}</ul>}
    {lost.length > 0 && <p className="warn">Estes canais não têm equivalente conhecido e não vão para a mesa: {lost.join(', ')}.</p>}
    <p className="muted">Salve o show na mesa antes e feche o Setup na tela dela. A mesa recarrega o patch ao terminar, então não faça isso durante o evento.</p><div className="row foot"><i className="gap" /><Btn tip="Fecha sem enviar." disabled={busy} why="Aguarde o envio terminar." onClick={close}>Cancelar</Btn><Btn kind="primary" tip="Cria os tipos e os aparelhos novos no show aberto na mesa." disabled={!n || busy || !real} why={busy ? 'Enviando.' : !n ? 'Não há aparelho novo para criar.' : 'Passe para o modo Real primeiro.'} onClick={() => void go()}>{busy ? 'Enviando...' : 'Criar na mesa'}</Btn></div></Modal>;
}
/** Traz para o projeto os aparelhos do patch da mesa. Não apaga nada e não muda a mesa. */
const DESK = '@mesa';
export function DeskPatch({ rows, types: known, close }: { rows: DeskFixture[]; types: DeskType[]; close: () => void }) {
  const p = useP(), ps = useS(s => s.profiles), types = [...new Set(rows.map(r => r.type))], [map, setMap] = useState<Record<string, string>>(() => Object.fromEntries(types.map(t => [t, guessProfile(t, rows, p.fixtures, ps) || (known.some(k => same(typeName(k), t)) ? DESK : '')]))), [busy, setBusy] = useState(false);
  const mine = new Map(p.fixtures.map(f => [f.fid, f])), fresh = rows.filter(r => !mine.has(r.fid)), moved = rows.filter(r => { const f = mine.get(r.fid); return f && (f.universe !== r.universe || f.address !== r.address); }), ids = new Set(rows.map(r => r.fid)), extra = p.fixtures.filter(f => !ids.has(f.fid)), add = fresh.filter(r => map[r.type]), swap = rows.filter(r => { const f = mine.get(r.fid); return f && map[r.type] && f.profileId !== map[r.type]; });
  const apply = async () => {
    const ids: Record<string, string> = { ...map }; setBusy(true);
    for (const t of types) if (ids[t] === DESK) { const k = known.find(x => same(typeName(x), t)), n = k && (await profileOfType(k)); if (!n) return setBusy(false); ids[t] = n.id; setMap(m => ({ ...m, [t]: n.id })); }
    const pid = new Map(swap.map(r => [r.fid, ids[r.type]])), w = p.stage.width * 0.8, n = add.length, made = add.map((r, i): Fixture => ({ id: uid('fx'), fid: r.fid, name: r.name || `Aparelho ${r.fid}`, profileId: ids[r.type], universe: r.universe, address: r.address, pos: { x: +(n > 1 ? -w / 2 + (w * i) / (n - 1) : 0).toFixed(2), y: +(p.stage.depth * 0.6).toFixed(1), z: p.stage.height }, yaw: 0, mount: 'hang' })), at = new Map(moved.map(r => [r.fid, r]));
    edit(q => ({ fixtures: [...q.fixtures.map(f => { const r = at.get(f.fid); const q2 = pid.get(f.fid), g = q2 ? { ...f, profileId: q2 } : f; return r ? { ...g, universe: r.universe, address: r.address } : g; }), ...made] })); toast(`${n} ${n === 1 ? 'aparelho adicionado' : 'aparelhos adicionados'}, ${moved.length} com endereço acertado${swap.length ? ` e ${swap.length} com perfil trocado` : ''}.`); close();
  };
  return <Modal title="Patch da mesa" close={close}><p>{rows.length} aparelhos na mesa: {fresh.length} novos, {moved.length} com endereço diferente e {rows.length - fresh.length - moved.length} iguais.{extra.length > 0 && ` Só neste projeto: ${extra.slice(0, 8).map(f => f.fid).join(', ')}${extra.length > 8 ? '...' : ''}. Eles ficam como estão.`}</p>
    {types.map(t => <Pick key={t} label={`${t} (${rows.filter(r => r.type === t).length})`} tip="Perfil que este programa usa para desenhar e calcular este modelo. Precisa ter o mesmo modo DMX da mesa." value={map[t]} empty="Não trazer" opts={[...(known.some(k => same(typeName(k), t)) ? [[DESK, 'Criar perfil com os dados da mesa'] as [string, string]] : []), ...ps.map((x): [string, string] => [x.id, `${x.model} (${x.mode || `${x.footprint} canais`})`])]} set={v => setMap({ ...map, [t]: v })} />)}
    {swap.length > 0 && <p className="warn">{swap.length} {swap.length === 1 ? 'aparelho deste projeto troca' : 'aparelhos deste projeto trocam'} de perfil. Presets gravados podem ter valores que o perfil novo não usa.</p>}<p className="muted">A mesa não é alterada. Depois, ponha os aparelhos novos no lugar certo em Palco e grupos ou no Ambiente 3D.</p><div className="row foot"><i className="gap" /><Btn tip="Fecha sem mudar nada." onClick={close}>Cancelar</Btn><Btn kind="primary" tip="Aplica as mudanças neste projeto." disabled={busy || (!add.length && !moved.length && !swap.length)} why={busy ? 'Lendo a mesa.' : 'Não há nada para trazer.'} onClick={() => void apply()}>{busy ? 'Lendo a mesa...' : 'Trazer para o projeto'}</Btn></div></Modal>;
}

export interface MountRow { fid: number; m: DeskMount }
/** Lê do Stage da mesa a posição e a rotação dos aparelhos deste projeto. */
export async function readMounts(fixtures: Fixture[]): Promise<MountRow[] | null> {
  const on = await readPatch(); if (!on) return null; const has = new Set(on.map(r => r.fid)), fids = fixtures.map(f => f.fid).filter(x => has.has(x)); if (!fids.length) { toast('Nenhum aparelho deste projeto está no patch da mesa.', 'bad'); return null; }
  const r = await attempt(() => api.send(fids.map(n => `List Fixture ${n}.1`))); if (!r) return null;
  const rows = r.flatMap((x, i) => { const m = x.status === 'ok' ? parseMount(x.reply) : null; return m ? [{ fid: fids[i], m }] : []; }); if (!rows.length) { toast('A mesa não informou a posição dos aparelhos.', 'bad'); return null; } return rows;
}
const NAME: Record<Mount, string> = { hang: 'Pendurado', floor: 'No chão', wall: 'Na parede' }, xyz = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z].map(n => n.toFixed(2).replace('.', ',')).join(' / ');
/** Mesmo Pan e Tilt só apontam para o mesmo lugar se a montagem for igual nos dois lados. */
export function MountCheck({ rows, close }: { rows: MountRow[]; close: () => void }) {
  const p = useP(), [as, setAs] = useState<'keep' | 'floor' | 'hang'>('keep'), by = new Map(p.fixtures.map(f => [f.fid, f])), all = rows.flatMap(r => { const f = by.get(r.fid); return f ? [{ ...r, f, far: Math.hypot(f.pos.x - r.m.pos.x, f.pos.y - r.m.pos.y, f.pos.z - r.m.pos.z) }] : []; }), off = all.filter(r => r.far > 0.05), odd = all.filter(r => r.m.rot.x || r.m.rot.y || r.m.rot.z || r.m.panInvert || r.m.tiltInvert || r.m.panOffset || r.m.tiltOffset);
  const apply = () => { const at = new Map(all.map(r => [r.f.id, r.m.pos])); edit(q => ({ fixtures: q.fixtures.map(f => { const v = at.get(f.id); return v ? { ...(as === 'keep' ? f : remount(f, as, q.stage)), pos: { ...v } } : f; }) })); toast(`Montagem de ${all.length} aparelhos trazida da mesa.`); close(); };
  return <Modal wide title="Montagem na mesa e no projeto" close={close}><p>{off.length ? `${off.length} de ${all.length} aparelhos estão em lugares diferentes. Com o mesmo Pan e Tilt, o Stage da mesa e este programa apontam para pontos diferentes.` : `Os ${all.length} aparelhos estão na mesma posição nos dois lados.`}</p>
    <div className="scroll"><table><thead><tr><th>ID</th><th>Na mesa: X / Y / Z (m)</th><th>Rotação X / Y / Z</th><th>No projeto: X / Y / Z (m)</th><th>Montagem</th><th>Distância</th></tr></thead><tbody>{all.map(r => <tr key={r.fid}><td>{r.fid}</td><td>{xyz(r.m.pos)}</td><td>{xyz(r.m.rot)}</td><td>{xyz(r.f.pos)}</td><td>{NAME[r.f.mount]}</td><td className={r.far > 0.05 ? 'bad' : 'good'}>{r.far.toFixed(2).replace('.', ',')} m</td></tr>)}</tbody></table></div>
    {odd.length > 0 && <p className="warn">Rotação, inversão ou deslocamento de Pan e Tilt na mesa: {odd.map(r => r.fid).join(', ')}. Esses ajustes não são trazidos. Acerte o giro em Palco e grupos.</p>}
    <div className="row"><span>Como eles aparecem no Stage</span><Seg label="Como eles aparecem no Stage" value={as} set={setAs} opts={[['keep', 'Manter o projeto', 'Muda só o lugar. A montagem continua como está no projeto.'], ['floor', 'No chão', 'A base fica no chão e o ponto zero aponta para o teto.'], ['hang', 'Pendurados', 'A base fica no alto e o ponto zero aponta para o chão.']]} /></div>
    <p className="muted">A mesa não é alterada. Para conferir, use Ponto zero e compare os dois lados.</p><div className="row foot"><i className="gap" /><Btn tip="Fecha sem mudar nada." onClick={close}>Fechar</Btn><Btn kind="primary" tip="Põe os aparelhos do projeto no lugar em que estão no Stage da mesa." disabled={!off.length && as === 'keep'} why="Os dois lados já estão iguais." onClick={apply}>Usar a montagem da mesa</Btn></div></Modal>;
}

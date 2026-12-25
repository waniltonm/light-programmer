import { useState } from 'react';
import { parseMount, parsePatch, type DeskFixture, type DeskMount } from '../shared/ma.ts';
import { type Fixture, type Mount, type Profile, uid } from '../shared/types.ts';
import { checkLink, type CheckRow } from './engine.ts';
import { remount } from '../shared/geometry.ts';
import { api, attempt, confirm, edit, toast, useP, useS } from './store.ts';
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
/** Traz para o projeto os aparelhos do patch da mesa. Não apaga nada e não muda a mesa. */
export function DeskPatch({ rows, close }: { rows: DeskFixture[]; close: () => void }) {
  const p = useP(), ps = useS(s => s.profiles), types = [...new Set(rows.map(r => r.type))], [map, setMap] = useState<Record<string, string>>(() => Object.fromEntries(types.map(t => [t, guessProfile(t, rows, p.fixtures, ps)])));
  const mine = new Map(p.fixtures.map(f => [f.fid, f])), fresh = rows.filter(r => !mine.has(r.fid)), moved = rows.filter(r => { const f = mine.get(r.fid); return f && (f.universe !== r.universe || f.address !== r.address); }), ids = new Set(rows.map(r => r.fid)), extra = p.fixtures.filter(f => !ids.has(f.fid)), add = fresh.filter(r => map[r.type]);
  const apply = () => {
    const w = p.stage.width * 0.8, n = add.length, made = add.map((r, i): Fixture => ({ id: uid('fx'), fid: r.fid, name: r.name || `Aparelho ${r.fid}`, profileId: map[r.type], universe: r.universe, address: r.address, pos: { x: +(n > 1 ? -w / 2 + (w * i) / (n - 1) : 0).toFixed(2), y: +(p.stage.depth * 0.6).toFixed(1), z: p.stage.height }, yaw: 0, mount: 'hang' })), at = new Map(moved.map(r => [r.fid, r]));
    edit(q => ({ fixtures: [...q.fixtures.map(f => { const r = at.get(f.fid); return r ? { ...f, universe: r.universe, address: r.address } : f; }), ...made] })); toast(`${n} ${n === 1 ? 'aparelho adicionado' : 'aparelhos adicionados'}, ${moved.length} com endereço acertado.`); close();
  };
  return <Modal title="Patch da mesa" close={close}><p>{rows.length} aparelhos na mesa: {fresh.length} novos, {moved.length} com endereço diferente e {rows.length - fresh.length - moved.length} iguais.{extra.length > 0 && ` Só neste projeto: ${extra.slice(0, 8).map(f => f.fid).join(', ')}${extra.length > 8 ? '...' : ''}. Eles ficam como estão.`}</p>
    {types.map(t => <Pick key={t} label={`${t} (${rows.filter(r => r.type === t).length})`} tip="Perfil que este programa usa para desenhar e calcular este modelo. Precisa ter o mesmo modo DMX da mesa." value={map[t]} empty="Não trazer" opts={ps.map(x => [x.id, `${x.model} (${x.mode || `${x.footprint} canais`})`])} set={v => setMap({ ...map, [t]: v })} />)}
    <p className="muted">A mesa não é alterada. Depois, ponha os aparelhos novos no lugar certo em Palco e grupos ou no Ambiente 3D.</p><div className="row foot"><i className="gap" /><Btn tip="Fecha sem mudar nada." onClick={close}>Cancelar</Btn><Btn kind="primary" tip="Aplica as mudanças neste projeto." disabled={!add.length && !moved.length} why="Não há nada para trazer." onClick={apply}>Trazer para o projeto</Btn></div></Modal>;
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

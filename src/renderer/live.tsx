import { useEffect, useState } from 'react';
import { aim } from '../shared/geometry.ts';
import { channelOf, colorValues } from '../shared/profiles.ts';
import { parsePatch, type DeskFixture } from '../shared/ma.ts';
import { type Fixture, type Profile, uid, type Vec3 } from '../shared/types.ts';
import { checkLink, type CheckRow, deskRate, progValues, release, setProg, takeDesk, useEngine, valuesOf } from './engine.ts';
import { api, attempt, byIds, confirm, edit, profileOf, toast, useP, useS } from './store.ts';
import { Btn, Colors, Modal, Panel, Pick, Slide } from './ui.tsx';

export const aimLights = (ids: string[], p: Vec3) => setProg(ids, f => { const pr = profileOf(f), w = valuesOf(f.id), a = pr && aim(f, pr, p, w.PAN === undefined ? undefined : { pan: w.PAN, tilt: w.TILT }); return a && { PAN: a.pan, TILT: a.tilt }; });

/** Operação da mesa dentro do Ambiente 3D. */
export function LivePanel({ sel }: { sel: string[] }) {
  useEngine(); const p = useP(), link = useS(s => s.link), out = useS(s => s.out), desk = useS(s => s.desk), fs = byIds(sel), v = fs[0] ? progValues(fs[0].id) : {}, real = link.state === 'online' && link.mode === 'real', [hex, setHex] = useState<string>(), [rate, setRate] = useState(0), [busy, setBusy] = useState(false), [res, setRes] = useState<{ rows: CheckRow[]; ms: number } | null>(null);
  useEffect(() => { if (!desk) return; const h = setInterval(() => setRate(deskRate()), 1000); return () => clearInterval(h); }, [desk]);
  const has = (a: string) => fs.some(f => channelOf(profileOf(f), a)), cmd = (c: string) => void attempt(async () => { const [r] = await api.send([c]); if (r && r.status !== 'ok') toast(`${c}: ${r.error || 'sem confirmação da mesa'}`, 'bad'); });
  const test = async () => { if (!(await confirm('Testar os dois lados?', 'Todos os aparelhos do projeto vão se mover e acender por alguns segundos, com valores diferentes, e depois são liberados.', 'Testar', false))) return; setBusy(true); try { const r = await attempt(checkLink); if (r) setRes(r); else toast('O teste não começou. Confira a conexão e o modo Real.', 'bad'); } finally { setBusy(false); } };
  return <Panel title="Mesa ao vivo"><p className={desk && out ? 'good' : 'muted'}>{link.state !== 'online' ? 'Conecte na tela Mesa para operar daqui.' : `${desk ? `Recebendo da mesa, ${rate.toFixed(0)} leituras por segundo` : 'Ver a mesa desligado'}. ${out ? 'Enviando ao vivo.' : 'Saída ao vivo desligada: o que você mexer fica só na tela.'}`}</p>
    {fs.length > 0 && <>{has('DIM') && <Slide label="Dimmer" tip="Intensidade dos aparelhos selecionados." value={v.DIM} set={DIM => setProg(sel, () => ({ DIM }))} />}{has('ZOOM') && <Slide label="Zoom" tip="Abertura do facho dos aparelhos selecionados." value={v.ZOOM} set={ZOOM => setProg(sel, () => ({ ZOOM }))} />}{(has('COLORRGB1') || has('COLOR1')) && <Colors value={hex} set={c => { setHex(c); setProg(sel, f => colorValues(profileOf(f)!, c)?.values); }} />}
      <div className="row"><Btn icon="desk" tip="Copia para o programador o que a mesa mostra nestes aparelhos." disabled={!desk} why="Ligue Ver a mesa primeiro." onClick={() => void attempt(() => takeDesk(sel))}>Trazer</Btn><Btn icon="undo" tip="Solta a seleção e devolve o controle ao show da mesa." onClick={() => void release('prog', sel)}>Soltar</Btn></div></>}
    {p.scenes.length > 0 && <ul className="list small">{p.scenes.map(s => <li key={s.id} className="row"><span>{s.name}</span><Btn icon="play" label={`Dispara ${s.name}`} tip={`Dispara a próxima cue de ${s.name} na mesa.`} disabled={!real} why="Conecte e entre no modo Real." onClick={() => cmd(`Go Sequence ${s.maId}`)} /><Btn icon="stop" label={`Desliga ${s.name}`} tip={`Desliga ${s.name} na mesa.`} disabled={!real} why="Conecte e entre no modo Real." onClick={() => cmd(`Off Sequence ${s.maId}`)} /></li>)}</ul>}
    <Btn icon="check" tip="Envia valores a cada aparelho, lê o que saiu da mesa e mostra quem não bateu." disabled={!real || busy} why={busy ? 'Aguarde o teste atual.' : 'Conecte e entre no modo Real.'} onClick={() => void test()}>{busy ? 'Testando' : 'Testar os dois lados'}</Btn>
    {res && <Modal title={res.rows.every(r => r.ok) ? 'Os dois lados estão iguais' : 'Há diferenças entre os dois lados'} close={() => setRes(null)}><p>{res.rows.filter(r => r.ok).length} de {res.rows.length} aparelhos certos{res.ms ? `, com resposta em ${(res.ms / 1000).toFixed(1).replace('.', ',')} s` : ''}.</p><div className="scroll"><table><thead><tr><th>ID</th><th>Aparelho</th><th>Resultado</th></tr></thead><tbody>{res.rows.map((r, i) => <tr key={i}><td>{r.fid}</td><td>{r.name}</td><td className={r.ok ? 'good' : 'bad'}>{r.note}</td></tr>)}</tbody></table></div><div className="row foot"><i className="gap" /><Btn kind="primary" tip="Fecha o resultado." onClick={() => setRes(null)}>Fechar</Btn></div></Modal>}</Panel>;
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

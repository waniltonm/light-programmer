import { useEffect, useRef, useState } from 'react';
import { aim } from '../../shared/geometry.ts';
import { channelOf, colorValues } from '../../shared/profiles.ts';
import type { PresetCategory, Vec3 } from '../../shared/types.ts';
import { api, attempt, byIds, get, profileOf, set, setSetting, toast, useP, useS } from '../store.ts';
import { flash, isTracking, live, type MountRow, mountOff, muteMounts, noteAim, progValues, release, setProg, takeDesk, trackPos, useEngine, valuesOf, zero } from '../engine.ts';
import { Btn, Colors, Num, Panel, Seg } from '../ui.tsx';
import { lightColor, Stage } from '../stage.tsx';
import { type Options, SpaceView } from '../space/view.ts';
import { applyPreset, CATS, Groups, ProgPanels, PTile } from './create.tsx';
import { moveTarget, TargetPanels } from './operate.tsx';
import { pick } from './prepare.tsx';
import { runOnDesk, stopAll, stopOnDesk } from '../run.ts';
import { MountCheck, readMounts } from '../live.tsx';

type Tab = 'prog' | 'presets' | 'cenas' | 'alvo';
const aimLights = (ids: string[], p: Vec3) => { noteAim(ids); return setProg(ids, f => { const pr = profileOf(f), w = get().desk ? valuesOf(f.id) : { ...valuesOf(f.id), ...progValues(f.id) }, a = pr && aim(f, pr, p, w.PAN === undefined ? undefined : { pan: w.PAN, tilt: w.TILT }); return a && { PAN: a.pan, TILT: a.tilt }; }); };
const LIVE: Options = { snap: 0, ambient: 26, beams: false, ids: true };
interface Mark { pos: Vec3; color: string; name: string; on: boolean; ghost?: Vec3 }

/** O ambiente do projeto em 3D, para operar. As peças não saem do lugar aqui. */
function Live3D({ onAim, free, marks }: { onAim: (p: Vec3) => void; free: boolean; marks: Mark[] }) {
  useEngine(); const p = useP(), profiles = useS(s => s.profiles), sel = useS(s => s.sel), box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), v3 = useRef<SpaceView | null>(null), [hint, setHint] = useState(''), [tool, setTool] = useState<'view' | 'aim'>('view'), [failed, setFailed] = useState(''), cb = useRef({ onAim, free }); cb.current = { onAim, free };
  useEffect(() => {
    let v: SpaceView; try {
      v = new SpaceView(box.current!, cv.current!, { begin: () => {}, move: () => {}, resize: () => {}, create: () => {}, hint: setHint, aim: q => cb.current.onAim(q), free: () => cb.current.free, pick: (id, more) => { if (id === null) set({ sel: [] }); else if (get().project!.fixtures.some(f => f.id === id)) pick(id, more); } }, valuesOf, lightColor);
    } catch (e) { setFailed((e as Error).message); return; }
    v3.current = v; if (window.lpTest) window.lpSpace = v; v.setTool('view'); return () => { v.dispose(); v3.current = null; window.lpSpace = undefined; };
  }, []);
  useEffect(() => { v3.current?.sync(p, profiles, sel, LIVE); }, [p, profiles, sel]);
  const key = JSON.stringify(marks.map(m => [m.ghost ?? m.pos, m.color, m.on])); useEffect(() => { v3.current?.mark(marks.map(m => ({ pos: m.ghost ?? m.pos, color: m.color, on: m.on }))); }, [key]); v3.current?.wake();
  if (failed) return <p className="bad">O 3D não abriu neste computador. Use a vista 2D. Detalhe: {failed}</p>;
  return <div className="s3d" ref={box}><canvas ref={cv} data-tip={tool === 'aim' ? 'Arraste no piso ou em uma parede para apontar os fachos.' : 'Toque nos aparelhos para selecionar. Arraste para girar a câmera e use a roda para aproximar.'} aria-label="Palco em 3D" />
    <div className="over"><Seg label="Ponteiro no 3D" value={tool} set={t => { setTool(t); v3.current?.setTool(t); }} opts={[['view', 'Câmera', 'Arrastar gira a câmera. Tocar seleciona aparelhos.'], ['aim', 'Mirar', 'Arrastar aponta os fachos para o ponto tocado.']]} /><Btn icon="full" label="Enquadrar" tip="Enquadra a seleção, ou tudo." onClick={() => v3.current?.fit()} /></div>{hint && <output>{hint}</output>}</div>;
}

interface Run { id: string; name: string; n: number; kind: string }
const useRuns = (): Run[] => { const p = useP(); return [...p.scenes.map(s => ({ id: s.id, name: s.name, n: s.maId, kind: 'Cena' })), ...p.effects.map(e => ({ id: e.id, name: e.name, n: e.maId, kind: 'Efeito' })), ...p.motions.map(m => ({ id: m.id, name: m.name, n: m.maId, kind: 'Movimento' }))]; };
const cmd = (c: string) => void attempt(async () => { const [r] = await api.send([c]); if (r && r.status !== 'ok') toast(r.status === 'simulated' ? 'Modo Simulação: nada foi enviado.' : `${c}: ${r.error || 'sem confirmação da mesa'}`, r.status === 'simulated' ? 'info' : 'bad'); });
const WHY = 'Conecte à mesa e entre no modo Real.';
const useReal = () => useS(s => s.link.state === 'online' && s.link.mode === 'real');

function ScenePanels() {
  const runs = useRuns(), real = useReal();
  return <Panel title="Cenas e efeitos">{runs.length ? <ul className="list small">{runs.map(r => <li key={r.id} className="row"><span>{r.name}<small className="muted">{r.kind}</small></span><Btn icon="play" label={`Dispara ${r.name}`} tip={`Roda ${r.name} na mesa. Se ainda não estiver lá, o programa cria antes. De novo, avança para a próxima cue.`} disabled={!real} why={WHY} onClick={() => void runOnDesk(r.id, r.name)} /><Btn icon="stop" label={`Desliga ${r.name}`} tip={`Desliga ${r.name} na mesa.`} disabled={!real} why={WHY} onClick={() => void stopOnDesk(r.id, r.name)} /></li>)}</ul> : <p className="muted">As cenas criadas em Cenas aparecem aqui, prontas para disparar.</p>}<p className="muted">O que ainda não estiver na mesa é criado na primeira vez que você rodar.</p></Panel>;
}
function PresetPanels() {
  const p = useP(); return p.presets.length ? <>{(Object.keys(CATS) as PresetCategory[]).map(c => { const l = p.presets.filter(x => x.category === c); return l.length > 0 && <Panel key={c} title={CATS[c]}><div className="tiles">{l.map(x => <PTile key={x.id} p={x} tip={`Aplica ${x.name} nos aparelhos selecionados.`} click={() => applyPreset(x)} />)}</div></Panel>; })}</> : <Panel title="Presets"><p className="muted">Ajuste os aparelhos e use Gravar preset. Os presets aparecem aqui.</p></Panel>;
}

/* Layout de mesa: encoders, faders e teclas, no jeito de trabalhar de um console com wing. */
const PAGES: { id: string; label: string; attrs: [string, string][] }[] = [
  { id: 'dim', label: 'Dimmer', attrs: [['DIM', 'Dimmer'], ['SHUTTER', 'Shutter']] }, { id: 'pos', label: 'Posição', attrs: [['PAN', 'Pan'], ['TILT', 'Tilt'], ['POSITIONMSPEED', 'Veloc. P/T']] },
  { id: 'cor', label: 'Cor', attrs: [['COLORRGB1', 'Vermelho'], ['COLORRGB2', 'Verde'], ['COLORRGB3', 'Azul'], ['CTO', 'CTO'], ['COLOR1', 'Roda']] }, { id: 'gobo', label: 'Gobo', attrs: [['GOBO1', 'Gobo'], ['GOBO1_POS', 'Rotação'], ['GOBO2', 'Gobo 2'], ['PRISMA1', 'Prisma']] },
  { id: 'beam', label: 'Beam', attrs: [['IRIS', 'Íris'], ['FROST', 'Frost'], ['ZOOM', 'Zoom'], ['FOCUS', 'Foco']] },
];
/** Encoder relativo: soma a mesma mudança a cada aparelho e mantém as diferenças entre eles. */
function Encoder({ attr, label, ids }: { attr: string; label: string; ids: string[] }) {
  const f = byIds(ids).find(x => channelOf(profileOf(x), attr)), c = f && channelOf(profileOf(f), attr), at = useRef<number | null>(null), cur = (id: string, def: number) => (get().desk && attr !== 'DIM' ? undefined : progValues(id)[attr]) ?? valuesOf(id)[attr] ?? def, v = f && c ? cur(f.id, c.def) : undefined, held = !!f && progValues(f.id)[attr] !== undefined;
  const lo = c ? Math.min(c.from, c.to) : 0, hi = c ? Math.max(c.from, c.to) : 100, k = v === undefined ? 0 : (v - lo) / (hi - lo || 1), turn = (d: number) => { if (c) setProg(ids, x => { const q = channelOf(profileOf(x), attr); return q && { [attr]: cur(x.id, q.def) + d }; }); }, step = (hi - lo) / 200, unit = attr === 'PAN' || attr === 'TILT' ? '°' : '%', a = (k * 270 - 135) * (Math.PI / 180);
  return <div className={`enc ${held ? 'on' : ''}`} role="slider" tabIndex={c ? 0 : -1} aria-label={label} aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={v ?? lo} aria-disabled={!c || undefined} data-tip={c ? `${label}: arraste para cima ou para baixo, ou use a roda. Com Shift, ajuste fino.` : `${label}: selecione aparelhos com este atributo.`}
    onPointerDown={e => { if (!c) return; e.currentTarget.setPointerCapture(e.pointerId); at.current = e.clientY; }} onPointerMove={e => { if (at.current === null) return; const d = at.current - e.clientY; if (!d) return; at.current = e.clientY; turn(d * step * (e.shiftKey ? 0.1 : 1)); }} onPointerUp={() => { at.current = null; }} onPointerCancel={() => { at.current = null; }}
    onWheel={e => turn((e.deltaY < 0 ? 1 : -1) * step * (e.shiftKey ? 0.2 : 2))} onKeyDown={e => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); turn(d * step * (e.shiftKey ? 0.2 : 2)); } }}>
    <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" className="rim" /><circle cx="32" cy="32" r="27" className="arc" pathLength={360} strokeDasharray={`${c ? k * 270 : 0} 360`} transform="rotate(135 32 32)" /><circle cx="32" cy="32" r="19" className="cap" />{c && <line x1={32 + Math.sin(a) * 8} y1={32 - Math.cos(a) * 8} x2={32 + Math.sin(a) * 17} y2={32 - Math.cos(a) * 17} />}</svg><span>{label}</span><output>{v === undefined ? '' : `${v.toFixed(unit === '°' ? 1 : 0)}${unit}`}</output></div>;
}
function Strip({ name, color, ids }: { name: string; color: string; ids: string[] }) {
  const sel = useS(s => s.sel), id = ids.find(x => channelOf(profileOf(byIds([x])[0]), 'DIM')), v = id ? progValues(id).DIM : undefined, on = ids.length > 0 && ids.every(x => sel.includes(x)), [hot, setHot] = useState(false), hit = (b: boolean) => { if (!id || b === hot) return; setHot(b); flash(ids, b); };
  return <div className="strip" style={{ '--c': color } as React.CSSProperties}><b title={name}>{name}</b><output>{v === undefined ? 'livre' : `${Math.round(v)}%`}</output><input type="range" className="vert" aria-label={`Intensidade de ${name}`} data-tip={id ? `Intensidade de ${name}.` : `${name} não tem dimmer.`} min={0} max={100} step={1} disabled={!id} value={v ?? 0} style={{ '--f': `${v ?? 0}%` } as React.CSSProperties} onChange={e => setProg(ids, () => ({ DIM: +e.target.value }))} />
    <Btn on={on} tip={`Seleciona ${name}.`} onClick={() => set({ sel: ids })}>Sel</Btn><button type="button" className={`btn ${hot ? 'live' : ''}`} data-tip={`Acende ${name} em 100% enquanto você segura.`} aria-disabled={!id || undefined} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); hit(true); }} onPointerUp={() => hit(false)} onPointerCancel={() => hit(false)} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hit(true); } }} onKeyUp={() => hit(false)} onBlur={() => hit(false)}>Flash</button></div>;
}
function RunStrip({ r }: { r: Run }) {
  const at = useS(s => [...s.project!.effects, ...s.project!.motions].find(x => x.id === r.id)?.key), real = useReal(), K = ({ icon, label, tip, c }: { icon: string; label: string; tip: string; c: string }) => <Btn icon={icon} label={`${label} ${r.name}`} tip={tip} disabled={!real} why={WHY} onClick={() => cmd(at ? `${c} Executor ${at.page}.${at.no}` : `${c} Sequence ${r.n}`)} />;
  return <div className="strip run" style={{ '--c': r.kind === 'Cena' ? '#ffb020' : r.kind === 'Efeito' ? '#38c6d9' : '#e8618c' } as React.CSSProperties}><b title={r.name}>{r.name}</b><output>{r.kind}</output><Btn className="go" icon="play" tip={`Go: dispara ${r.name} ou avança para a próxima cue.`} disabled={!real} why={WHY} onClick={() => void runOnDesk(r.id, r.name)}>Go</Btn><div className="row"><K icon="undo" label="Volta" tip={`Volta uma cue em ${r.name}.`} c="GoBack" /><K icon="pause" label="Pausa" tip={`Pausa ${r.name}.`} c="Pause" /></div><Btn icon="stop" tip={`Desliga ${r.name} na mesa.`} disabled={!real} why={WHY} onClick={() => void stopOnDesk(r.id, r.name)}>Off</Btn></div>;
}
const SLOTS = 8;
function Wing() {
  useEngine(); const p = useP(), sel = useS(s => s.sel), desk = useS(s => s.desk), runs = useRuns(), [pg, setPg] = useState('dim'), [bank, setBank] = useState<'grupos' | 'cenas'>('grupos'), [n, setN] = useState(0), [hex, setHex] = useState<string>(), page = PAGES.find(x => x.id === pg)!, total = bank === 'grupos' ? p.groups.length : runs.length, last = Math.max(0, Math.ceil(total / SLOTS) - 1), at = Math.min(n, last), cut = <T,>(l: T[]) => l.slice(at * SLOTS, at * SLOTS + SLOTS), empty = SLOTS - (total ? Math.min(SLOTS, total - at * SLOTS) : 0);
  const fs = byIds(sel), shown = page.attrs.filter(([a]) => !fs.length || fs.some(f => channelOf(profileOf(f), a)));
  return <section className="wing" aria-label="Controles no layout de mesa">
    <div className="encs"><Seg label="Atributos dos encoders" value={pg} set={setPg} opts={PAGES.map(x => [x.id, x.label, `Coloca ${x.label} nos encoders.`])} /><div className="knobs">{(shown.length ? shown : page.attrs).slice(0, 5).map(([a, l]) => <Encoder key={a} attr={a} label={l} ids={sel} />)}</div>{pg === 'cor' && <Colors value={hex} set={c => { setHex(c); setProg(sel, f => colorValues(profileOf(f)!, c)?.values); }} />}<p className="muted">{fs.length ? `${fs.length} ${fs.length === 1 ? 'aparelho selecionado' : 'aparelhos selecionados'}` : 'Nenhum aparelho selecionado'}</p></div>
    <div className="bank"><div className="row"><Seg label="Banco" value={bank} set={b => { setBank(b); setN(0); }} opts={[['grupos', 'Grupos', 'Um fader de intensidade por grupo.'], ['cenas', 'Cenas', 'Go, volta, pausa e Off de cada cena, efeito em cues e movimento.']]} /><i className="gap" /><Btn icon="up" label="Página anterior" tip="Página anterior de faders." disabled={!at} why="Esta é a primeira." onClick={() => setN(at - 1)} /><span className="muted">{at + 1} de {last + 1}</span><Btn icon="down" label="Próxima página" tip="Próxima página de faders." disabled={at >= last} why="Esta é a última." onClick={() => setN(at + 1)} /></div>
      <div className="strips">{bank === 'grupos' ? cut(p.groups).map(g => <Strip key={g.id} name={g.name} color={g.color} ids={g.fixtureIds} />) : cut(runs).map(r => <RunStrip key={r.id} r={r} />)}{Array.from({ length: empty }, (_, i) => <div key={i} className="strip none" aria-hidden="true" />)}</div></div>
    <div className="keys"><Btn tip="Seleciona todos os aparelhos." onClick={() => set({ sel: p.fixtures.map(f => f.id) })}>Todos</Btn><Btn tip="Limpa a seleção." onClick={() => set({ sel: [] })}>Nenhum</Btn><Btn tip="Leva Pan e Tilt ao centro nos aparelhos selecionados. Sem seleção, em todos." onClick={() => zero(sel)}>Zero</Btn><Btn icon="undo" tip="Limpa os valores do programador e devolve o controle ao show." onClick={() => void release('prog')}>Clear</Btn><Btn icon="desk" tip="Copia para o programador o que a mesa mostra agora nos aparelhos selecionados." disabled={!desk || !sel.length} why={desk ? 'Selecione aparelhos primeiro.' : 'Ligue Ver a mesa primeiro.'} onClick={() => void attempt(() => takeDesk(sel))}>Trazer</Btn><Btn icon="stop" tip="Desliga na mesa todas as cenas, efeitos e movimentos deste projeto, inclusive os de botão ou fader." disabled={!runs.length || !get().link || get().link.mode !== 'real'} why={WHY} onClick={() => void attempt(() => stopAll(runs))}>Off tudo</Btn></div>
  </section>;
}

/** O mesmo Pan e Tilt só cai no mesmo ponto se a montagem for igual no Stage da mesa. */
function MountWarn() {
  useEngine(); const p = useP(), [rows, setRows] = useState<MountRow[] | null>(null), l = mountOff();
  return <>{l.length > 0 && <div className="banner armed mountoff" role="status"><span>{l.length === 1 ? 'O aparelho' : 'Os aparelhos'} {l.slice(0, 8).join(', ')}{l.length > 8 ? '...' : ''} {l.length === 1 ? 'está' : 'estão'} em outro lugar ou {l.length === 1 ? 'virado' : 'virados'} no Stage da mesa. No Stage e no MA 3D, o facho cai em outro ponto.</span><Btn icon="stage" tip="Compara os dois lados e iguala a posição e o giro." onClick={async () => setRows(await readMounts(p.fixtures))}>Igualar</Btn><Btn icon="x" kind="quiet" tip="Esconde este aviso enquanto a mesa estiver conectada." onClick={muteMounts}>Ignorar</Btn></div>}{rows && <MountCheck rows={rows} close={() => setRows(null)} />}</>;
}
export function Control() {
  useEngine(); const p = useP(), sel = useS(s => s.sel), ctl = useS(s => s.settings.ctl), [tab, setTab] = useState<Tab>('prog'), [picked, setTid] = useState(p.targets[0]?.id ?? ''), tid = (p.targets.find(x => x.id === picked) ?? p.targets[0])?.id ?? '', [high, setHigh] = useState(0), top = p.stage.height, wing = ctl.layout === 'mesa', t = p.targets.find(x => x.id === tid), held = useS(s => s.desk && s.out) ? live.layers.get('prog')?.values.size ?? 0 : 0, following = !wing && tab === 'alvo' && !!t, save = (v: Partial<typeof ctl>) => setSetting('ctl', { ...ctl, ...v });
  const onAim = (q: { x: number; y: number; z?: number }) => { if (following) moveTarget(t, { pos: { ...t.pos, x: q.x, y: q.y } }); else aimLights(sel, { x: q.x, y: q.y, z: q.z ?? high }); };
  const marks: Mark[] = p.targets.filter(x => following || isTracking(x.id)).map(x => ({ pos: x.pos, color: x.color, name: x.name, on: isTracking(x.id), ghost: x.id === tid || isTracking(x.id) ? trackPos(x.id) : undefined }));
  const view = <div className="col main"><div className="bar tools"><Seg label="Vista do palco" value={ctl.viz} set={viz => save({ viz })} opts={[['2d', '2D', 'Palco visto de cima.'], ['3d', '3D', 'Palco e ambiente em 3D.']]} />{ctl.viz === '2d' && !following && <><Seg label="Mirar em" value={String(high)} set={v => setHigh(+v)} opts={[['0', 'Chão', 'O ponto tocado no palco fica no piso.'], ['1.6', 'Rosto', 'O ponto tocado fica a 1,6 m, na altura do rosto.'], [String(top), 'Teto', `O ponto tocado fica a ${top} m, na altura da estrutura.`]]} /><Num label="Altura" unit="m" tip="Altura do ponto tocado no palco. Use para mirar em uma parede ou em um cenário." min={0} max={60} step={0.1} value={high} set={setHigh} /></>}<i className="gap" />
      {!wing && <Seg label="Posição dos controles" value={ctl.dock} set={dock => save({ dock })} opts={[['side', 'Lateral', 'Põe os controles ao lado do palco.'], ['bottom', 'Embaixo', 'Põe os controles embaixo do palco.']]} />}<Seg label="Layout dos controles" value={ctl.layout} set={layout => save({ layout })} opts={[['padrao', 'Padrão', 'Controles em painéis, com abas.'], ['mesa', 'Mesa', 'Encoders, faders e teclas, no estilo de um console com wing.']]} /></div>
    {held > 0 && <div className="banner held" role="status"><span>{held === 1 ? '1 aparelho segue' : `${held} aparelhos seguem`} os valores deste programa, e não a cena da mesa.</span><Btn icon="undo" tip="Limpa o programador daqui e devolve os aparelhos à cena da mesa." onClick={() => void release('prog')}>Devolver à mesa</Btn></div>}
    <MountWarn />{ctl.viz === '3d' ? <Live3D onAim={onAim} free={following} marks={marks} /> : <Stage tip={following ? 'Arraste no palco para mover o alvo.' : 'Toque em um aparelho para selecionar. Arraste no palco para mirar a seleção.'} onPick={following ? undefined : pick} onAim={onAim} targets={marks} />}</div>;
  if (wing) return <div className="console"><div className="split">{view}<div className="col side pools"><Panel title="Grupos"><Groups /></Panel><PresetPanels /></div></div><Wing /></div>;
  return <div className={`split dock-${ctl.dock}`}>{view}<div className="col side wide"><Seg label="Controles" value={tab} set={setTab} opts={[['prog', 'Ajustar', 'Grupos, posição, cor e intensidade.'], ['presets', 'Presets', 'Aplica looks gravados.'], ['cenas', 'Cenas', 'Dispara cenas e efeitos na mesa.'], ['alvo', 'Seguir alvo', 'Os aparelhos acompanham um ponto no palco.']]} /><div className="dock">{tab === 'prog' ? <ProgPanels /> : tab === 'presets' ? <><Panel title="Grupos"><Groups /></Panel><PresetPanels /></> : tab === 'cenas' ? <ScenePanels /> : <TargetPanels id={tid} setId={setTid} />}</div></div></div>;
}

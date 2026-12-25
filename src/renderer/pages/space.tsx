import { useEffect, useMemo, useRef, useState } from 'react';
import { add, api, attempt, edit, get, set, toast, useP, useS } from '../store.ts';
import { useEngine, valuesOf } from '../engine.ts';
import { lightColor } from '../stage.tsx';
import { aimLights, LivePanel } from '../live.tsx';
import { MountPanel } from '../mount.tsx';
import { Build, lift, type Row, Sizes } from './build.tsx';
import { Btn, Check, Empty, Num, Panel, Pick, Seg, Slide, Text } from '../ui.tsx';
import { type Fixture, type Profile, type Project, type Prop, type Vec3, uid } from '../../shared/types.ts';
import { nextPatch, shapeOf } from '../../shared/profiles.ts';
import { CATEGORIES } from '../space/catalog.ts';
import { ITEMS, type Options, paramsOf, SpaceView, thumb, type Tool, type ViewName } from '../space/view.ts';

/** Desfazer do ambiente: guarda só o que esta tela altera. */
type Snap = Pick<Project, 'fixtures' | 'props' | 'groups' | 'targets'>;
const hist: { id: string; past: Snap[]; next: Snap[] } = { id: '', past: [], next: [] };
const snap = (): Snap => { const { fixtures, props, groups, targets } = get().project!; return { fixtures, props, groups, targets }; };
const mark = () => { const id = get().project!.id; if (hist.id !== id) Object.assign(hist, { id, past: [], next: [] }); hist.past = [...hist.past.slice(-59), snap()]; hist.next = []; };
const TOOLS: [Tool, string, string, string, string][] = [
  ['select', 'cursor', 'Selecionar', 'Toque para selecionar e arraste para mover. No vazio, gira a câmera.', 'V'], ['aim', 'tracking', 'Mirar', 'Selecione os aparelhos e arraste no piso ou em uma parede: os fachos vão para o ponto.', 'A'], ['move', 'move', 'Mover', 'Move com setas, inclusive na altura.', 'M'], ['rotate', 'rotate', 'Girar', 'Gira a seleção em torno do próprio eixo.', 'R'],
  ['pull', 'pull', 'Puxar', 'Arraste uma face para aumentar ou diminuir a peça.', 'P'], ['block', 'cube', 'Bloco', 'Desenha um retângulo no chão. Depois puxe o topo para dar altura.', 'B'], ['wall', 'wall', 'Parede', 'Arraste no chão para desenhar uma parede.', 'L'], ['measure', 'ruler', 'Medir', 'Arraste entre dois pontos para criar uma cota.', 'T'],
];
function Thumb({ type }: { type: string }) { const ref = useRef<HTMLSpanElement>(null), [src, setSrc] = useState(''); useEffect(() => { let t = 0; const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { o.disconnect(); t = window.setTimeout(() => setSrc(thumb(type)), 0); } }); o.observe(ref.current!); return () => { o.disconnect(); clearTimeout(t); }; }, [type]); return <span ref={ref} className="th">{src && <img src={src} alt="" />}</span>; }
export { Thumb };

/** Reduz a imagem para não pesar no projeto. */
const shrink = (src: string) => new Promise<string>((ok, no) => { const i = new Image(); i.onerror = () => no(new Error('Não foi possível ler a imagem.')); i.onload = () => { const k = Math.min(1, 1024 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.85)); }; i.src = src; });

export function SpacePage() {
  useEngine(); const p = useP(), profiles = useS(s => s.profiles), [sel, setSel] = useState<string[]>(() => get().sel.filter(id => get().project!.fixtures.some(f => f.id === id))), [tool, setTool] = useState<Tool>('select'), [view, setView] = useState<ViewName>('3d'), [opt, setOpt] = useState<Options>({ snap: 0.1, ambient: 45, beams: true, ids: true });
  const [cat, setCat] = useState('luzes'), [q, setQ] = useState(''), [qty, setQty] = useState(1), [building, setBuilding] = useState(false), [hint, setHint] = useState(''), [failed, setFailed] = useState(''), box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), v3 = useRef<SpaceView | null>(null);
  const selRef = useRef(sel); selRef.current = sel;
  const choose = (ids: string[]) => { selRef.current = ids; setSel(ids); const F = new Set(get().project!.fixtures.map(f => f.id)); set({ sel: ids.filter(i => F.has(i)) }); };
  const change = (f: (p: Project) => Partial<Project>) => { mark(); edit(f); };
  const undo = () => { const s = hist.id === get().project!.id && hist.past.pop(); if (!s) return; hist.next.push(snap()); edit(() => s); choose([]); }, redo = () => { const s = hist.id === get().project!.id && hist.next.pop(); if (!s) return; hist.past.push(snap()); edit(() => s); choose([]); };
  const useTool = (t: Tool) => { setTool(t); v3.current?.setTool(t); };
  const go = (v: ViewName) => { setView(v); v3.current?.setView(v); };

  const putProp = (type: string, pos: Vec3, yaw = 0, params = paramsOf(type)) => { const it = ITEMS[type], same = get().project!.props.filter(x => x.type === type).length, o: Prop = { id: uid('prop'), name: same ? `${it.name} ${same + 1}` : it.name, type, pos, yaw, params }; add('props', o); return o.id; };
  /** Espalha as peças novas lado a lado a partir do centro da vista. */
  const addItem = (type: string) => { const c = v3.current?.center() ?? { x: 0, y: 0, z: 0 }, q0 = paramsOf(type), step = (q0.w ?? q0.len ?? q0.s ?? 0.6) + 0.4; mark(); choose(Array.from({ length: qty }, (_, i) => putProp(type, { ...c, x: +(c.x + (i - (qty - 1) / 2) * step).toFixed(2) }))); useTool('select'); };
  const createAll = (rows: Row[], raise: boolean) => { mark(); if (raise) edit(x => lift(x, rows)); choose(rows.map(r => putProp(r.type, r.pos, r.yaw, r.params))); setBuilding(false); useTool('select'); setTimeout(() => v3.current?.fit(), 60); toast(rows.length === 1 ? '1 peça criada.' : `${rows.length} peças criadas.`, 'info'); };
  const addLight = (pr: Profile) => {
    const pj = get().project!, it = ITEMS[shapeOf(pr)], hang = !['uplight', 'canhao'].includes(it.id), racks = selRef.current.flatMap(id => (v3.current?.mounts(id) ?? []).map(m => ({ m, sec: pj.props.find(o => o.id === id)?.params.sec ?? 0.3 }))), rails = racks.map(x => x.m), low = (i: number) => rails.length > 0 && Math.max(...rails[i % rails.length].map(q => q.z)) < 1, c = v3.current?.center() ?? { x: 0, y: 0, z: 0 }, ly = it.light!.y;
    const spot = (i: number): Vec3 => { if (rails.length) { const k = i % rails.length, per = Math.ceil((qty - k) / rails.length), j = Math.floor(i / rails.length), [a, b] = rails[k], t = (j + 0.5) / per; return { x: +(a.x + (b.x - a.x) * t).toFixed(2), y: +(a.y + (b.y - a.y) * t).toFixed(2), z: +(a.z + (b.z - a.z) * t + (low(i) ? racks[k].sec + ly : -ly)).toFixed(2) }; } return { x: +(c.x + (i - (qty - 1) / 2) * 1).toFixed(2), y: c.y, z: hang ? pj.stage.height : ly }; };
    const patch = nextPatch(pj.fixtures, profiles, pr, qty), fs: Fixture[] = patch.map((a, i): Fixture => ({ id: uid('fx'), ...a, name: `${pr.model} ${a.fid}`, profileId: pr.id, pos: spot(i), yaw: 0, mount: low(i) ? 'floor' : rails.length || hang ? 'hang' : 'floor' })); change(x => ({ fixtures: [...x.fixtures, ...fs] })); choose(fs.map(f => f.id)); useTool('select');
    toast(rails.length ? low(0) ? `${qty} ${qty === 1 ? 'aparelho apoiado' : 'aparelhos apoiados'} em cima da estrutura, porque ela está no chão.` : `${qty} ${qty === 1 ? 'aparelho pendurado' : 'aparelhos pendurados'} na estrutura.` : `${qty} ${qty === 1 ? 'aparelho adicionado' : 'aparelhos adicionados'}. O ID e o endereço foram sugeridos: confira com o patch da mesa.`, 'info');
  };
  const del = () => { const S = new Set(selRef.current); if (!S.size) return; const k = <T extends { fixtureIds: string[] }>(g: T) => ({ ...g, fixtureIds: g.fixtureIds.filter(x => !S.has(x)) }); change(x => ({ props: x.props.filter(o => !S.has(o.id)), fixtures: x.fixtures.filter(o => !S.has(o.id)), groups: x.groups.map(k), targets: x.targets.map(k) })); choose([]); toast('Excluído. Use Desfazer para voltar.', 'info'); };
  const dup = () => {
    const S = new Set(selRef.current), pj = get().project!; if (!S.size) return; const shift = (v: Vec3) => ({ ...v, x: +(v.x + 0.5).toFixed(2), y: +(v.y - 0.5).toFixed(2) }), props = pj.props.filter(o => S.has(o.id)).map(o => ({ ...structuredClone(o), id: uid('prop'), name: `${o.name} (cópia)`, pos: shift(o.pos) })); let all = pj.fixtures; const fixtures: Fixture[] = [];
    for (const f of pj.fixtures.filter(o => S.has(o.id))) { const pr = profiles.find(x => x.id === f.profileId), n: Fixture = { ...structuredClone(f), id: uid('fx'), pos: shift(f.pos), cal: undefined, ...(pr ? nextPatch(all, profiles, pr, 1)[0] : { fid: Math.max(...all.map(x => x.fid)) + 1 }) }; n.name = `${f.name.replace(/ \d+$/, '')} ${n.fid}`; fixtures.push(n); all = [...all, n]; }
    change(x => ({ props: [...x.props, ...props], fixtures: [...x.fixtures, ...fixtures] })); choose([...props, ...fixtures].map(o => o.id));
  };
  const acts = useRef({ undo, redo, del, dup, choose, useTool }); acts.current = { undo, redo, del, dup, choose, useTool };

  useEffect(() => {
    let v: SpaceView; try {
      v = new SpaceView(box.current!, cv.current!, {
        begin: mark, hint: setHint, pick: (id, more) => { const s = selRef.current; acts.current.choose(id === null ? [] : more ? (s.includes(id) ? s.filter(x => x !== id) : [...s, id]) : [id]); },
        move: m => edit(x => ({ props: x.props.map(o => (m.has(o.id) ? { ...o, ...m.get(o.id) } : o)), fixtures: x.fixtures.map(o => (m.has(o.id) ? { ...o, ...m.get(o.id) } : o)) })),
        aim: p => { aimLights(selRef.current, p); }, resize: (id, params, pos) => edit(x => ({ props: x.props.map(o => (o.id === id ? { ...o, params, pos } : o)) })),
        create: (type, pos, yaw, params) => { mark(); acts.current.choose([putProp(type, pos, yaw, params)]); if (type === 'bloco') { acts.current.useTool('pull'); toast('Agora arraste o topo do bloco para dar altura.', 'info'); } },
      }, valuesOf, lightColor);
    } catch (e) { setFailed((e as Error).message); return; }
    v3.current = v; if (process.env.NODE_ENV !== 'production' || window.lpTest) window.lpSpace = v;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input,textarea,select,.modal')) return; const k = e.key.toLowerCase(), a = acts.current, c = e.ctrlKey || e.metaKey; const run = (f: () => void) => { e.preventDefault(); f(); };
      if (c && k === 'z') run(e.shiftKey ? a.redo : a.undo); else if (c && k === 'y') run(a.redo); else if (c && k === 'd') run(a.dup); else if (k === 'delete' || k === 'backspace') run(a.del); else if (k === 'escape') run(() => { v.cancel(); a.useTool('select'); a.choose([]); }); else if (!c && !e.altKey && k === 'f') run(() => v.fit()); else if (!c && !e.altKey) { const t = TOOLS.find(x => x[4].toLowerCase() === k); if (t) run(() => a.useTool(t[0])); }
    };
    addEventListener('keydown', key); return () => { removeEventListener('keydown', key); v.dispose(); v3.current = null; window.lpSpace = undefined; };
  }, []);
  useEffect(() => { v3.current?.sync(p, profiles, sel, opt); }, [p, profiles, sel, opt]); v3.current?.wake();

  const found = useMemo(() => { const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), t = n(q.trim()); const items = Object.values(ITEMS).filter(i => !i.light && !i.hidden && (t ? n(`${i.name} ${i.tag ?? ''}`).includes(t) : i.cat === cat)); return { items, lights: t ? profiles.filter(x => n(`${x.maker} ${x.model} ${x.category} ${ITEMS[shapeOf(x)]?.tag ?? ''}`).includes(t)) : cat === 'luzes' ? profiles : [] }; }, [q, cat, profiles]);
  const one = sel.length === 1 ? sel[0] : '', prop = p.props.find(o => o.id === one), fx = p.fixtures.find(o => o.id === one), it = prop && ITEMS[prop.type], up = (v: Partial<Prop>) => change(x => ({ props: x.props.map(o => (o.id === one ? { ...o, ...v } : o)) })), fu = (v: Partial<Fixture>) => change(x => ({ fixtures: x.fixtures.map(o => (o.id === one ? { ...o, ...v } : o)) }));
  const obj = prop ?? fx, setPos = (v: Partial<Vec3>) => obj && (prop ? up({ pos: { ...obj.pos, ...v } }) : fu({ pos: { ...obj.pos, ...v } })), rails = sel.some(id => { const o = p.props.find(x => x.id === id); return o && ITEMS[o.type]?.mounts; }), prf = fx && profiles.find(x => x.id === fx.profileId);
  const mounted = (fn: (f: Fixture) => Fixture) => change(x => ({ fixtures: x.fixtures.map(f => (sel.includes(f.id) ? fn(f) : f)) }));
  if (failed) return <Empty title="O 3D não abriu neste computador" text={`A placa de vídeo não aceitou o modo 3D. Atualize o driver de vídeo ou use a tela Palco e grupos. Detalhe: ${failed}`} />;
  return <div className="split space">{building && <Build close={() => setBuilding(false)} create={createAll} />}<div className="col lib3"><input type="search" aria-label="Buscar na biblioteca" data-tip="Procura peças e aparelhos pelo nome." placeholder="Buscar" value={q} onChange={e => setQ(e.target.value)} /><div className="grid2"><Pick label="Categoria" tip="Tipo de peça mostrado na biblioteca." value={cat} opts={(CATEGORIES as string[][]).map(c => [c[0], c[1]])} set={v => { setCat(v); setQ(''); }} /><Num label="Quantidade" tip="Quantas peças adicionar por toque." min={1} max={50} value={qty} set={n => setQty(Math.round(n))} /></div><Btn icon="ruler" tip="Recria o local digitando as medidas de palcos, paredes e box truss." onClick={() => setBuilding(true)}>Montar por medidas</Btn>
    <div className="things scroll fill">{found.lights.map(x => <button type="button" key={x.id} data-tip={rails ? `Pendura ${qty} ${x.model} na estrutura selecionada.` : `Adiciona ${qty} ${x.model} ao show.`} onClick={() => addLight(x)}><Thumb type={shapeOf(x)} /><b>{x.model}</b></button>)}{found.items.map(i => <button type="button" key={i.id} data-tip={`Adiciona ${qty} ${i.name} ao ambiente.`} onClick={() => addItem(i.id)}><Thumb type={i.id} /><b>{i.name}</b></button>)}{!found.lights.length && !found.items.length && <p className="muted">Nada encontrado.</p>}</div></div>
    <div className="col main"><div className="bar tools">{TOOLS.map(([t, icon, name, tip, k]) => <Btn key={t} icon={icon} on={tool === t} label={name} tip={`${name}: ${tip} Tecla ${k}.`} onClick={() => useTool(t)} />)}<i className="gap" /><Btn icon="undo" tip="Desfaz a última mudança do ambiente (Ctrl+Z)." disabled={hist.id !== p.id || !hist.past.length} why="Não há o que desfazer." onClick={undo} /><Btn icon="redo" tip="Refaz o que foi desfeito (Ctrl+Y)." disabled={hist.id !== p.id || !hist.next.length} why="Não há o que refazer." onClick={redo} /><Btn icon="full" label="Enquadrar" tip="Enquadra a seleção, ou tudo (tecla F)." onClick={() => v3.current?.fit()} /><Seg label="Vista" value={view} set={go} opts={[['3d', '3D', 'Vista livre. Arraste no vazio para girar.'], ['top', 'Planta', 'Vista de cima, sem perspectiva.'], ['front', 'Frente', 'Vista da plateia, sem perspectiva.'], ['side', 'Lado', 'Vista lateral, sem perspectiva.']]} /></div>
      <div className="s3d" ref={box}><canvas ref={cv} data-tip="Arraste no vazio para girar, use o botão direito para deslizar e a roda para aproximar." aria-label="Ambiente em 3D" />{hint && <output>{hint}</output>}</div></div>
    <div className="col side"><LivePanel sel={sel} />{sel.length > 1 && <Panel title={`${sel.length} selecionados`}><p className="muted">Mova ou gire todos juntos pelas ferramentas.</p><MountPanel fixtures={p.fixtures.filter(f => sel.includes(f.id))} apply={mounted} /></Panel>}
      {obj && <Panel title={prop ? it?.name ?? 'Peça' : prf?.model ?? 'Aparelho'}><Text label="Nome" tip="Nome desta peça no projeto." value={obj.name} set={name => (prop ? up({ name }) : fu({ name }))} />
        {prop && it && <><div className="grid2"><Sizes type={prop.type} params={prop.params} set={params => up({ params })} /></div>
          {it.label && it.label.kind !== 'cota' && <Text label="Texto" tip="Texto escrito na peça." value={prop.text ?? it.label.text ?? ''} set={text => up({ text })} />}<div className="row">{(it.color || ['bloco', 'parede', 'cortina', 'palco'].includes(prop.type)) && <label className="field" data-tip="Cor da peça."><span>{it.color ?? 'Cor'}</span><input type="color" value={prop.color ?? '#c8ccd0'} onChange={e => up({ color: e.target.value })} /></label>}{it.screen && <Btn icon="image" tip="Escolhe uma imagem para mostrar nesta tela." onClick={() => attempt(async () => { const i = await api.pickImage(); if (i) up({ image: await shrink(i) }); })}>Imagem</Btn>}{(prop.color || prop.image) && <Btn icon="undo" tip="Volta à aparência original." onClick={() => up({ color: undefined, image: undefined })}>Original</Btn>}</div></>}
        {fx && <><p className="muted">ID {fx.fid}, endereço {fx.universe}.{fx.address}</p><MountPanel fixtures={[fx]} apply={mounted} /></>}
        <div className="grid2"><Num label="X" unit="m" tip="Posição para os lados. Zero é o centro." step={0.1} value={obj.pos.x} set={x => setPos({ x })} /><Num label="Y" unit="m" tip="Distância da frente do palco para o fundo. Negativo fica na plateia." step={0.1} value={obj.pos.y} set={y => setPos({ y })} /><Num label="Elevação" unit="m" tip={fx ? 'Altura da saída de luz.' : 'Altura da base da peça.'} min={0} max={60} step={0.1} value={obj.pos.z} set={z => setPos({ z })} /><Num label="Giro" unit="°" tip="Giro em torno da vertical." min={-360} max={360} step={5} value={obj.yaw} set={yaw => (prop ? up({ yaw }) : fu({ yaw }))} /></div></Panel>}
      {sel.length > 0 ? <div className="row"><Btn icon="copy" tip="Duplica a seleção (Ctrl+D)." onClick={dup}>Duplicar</Btn><Btn icon="trash" tip="Exclui a seleção (Delete). Dá para desfazer." onClick={del}>Excluir</Btn></div> : <Panel title="Seleção"><p className="muted">Toque em uma peça para ver e mudar suas medidas. Escolha itens à esquerda para adicionar.</p></Panel>}
      {rails && <p className="good">Estrutura selecionada: escolha uma luz à esquerda para pendurar nela.</p>}
      <Panel title="Cena"><Slide label="Luz geral" tip="Claridade do ambiente. Diminua para ver melhor os fachos." value={opt.ambient} set={ambient => setOpt({ ...opt, ambient })} unit="%" /><Check label="Mostrar fachos" tip="Acende na tela os aparelhos sem valor, só para conferir a mira. Nada é enviado à mesa." on={opt.beams} set={beams => setOpt({ ...opt, beams })} /><Check label="Mostrar IDs" tip="Mostra o número de cada aparelho." on={opt.ids} set={ids => setOpt({ ...opt, ids })} /><Pick label="Encaixe da grade" tip="Passo usado ao mover, desenhar e puxar." value={String(opt.snap)} opts={[['0', 'Livre'], ['0.05', '5 cm'], ['0.1', '10 cm'], ['0.25', '25 cm'], ['0.5', '50 cm'], ['1', '1 m']]} set={s => setOpt({ ...opt, snap: +s })} /></Panel></div></div>;
}
declare global { interface Window { lpSpace?: SpaceView; lpTest?: boolean } }

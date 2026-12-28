import { useSyncExternalStore } from 'react';
import { LayerStack } from '../shared/layers.ts';
import { Sync } from '../shared/sync.ts';
import { clamp, type Effect, type Fixture, type Motion, type MotionPoint, type Target, type Values, type Vec3 } from '../shared/types.ts';
import { aim, mountDiff, mountOk } from '../shared/geometry.ts';
import { channelOf, capabilities, clampValues, colorValues, fromDmx } from '../shared/profiles.ts';
import { sampleFx } from '../shared/fx.ts';
import { duration, motionValues, sampleMotion, smoothPoints } from '../shared/motion.ts';
import { type DeskRow, type Match, matchDesk, readRows } from '../shared/deskmap.ts';
import type { DeskType } from '../shared/patch.ts';
import { dmxLine, dmxOff } from '../shared/learn.ts';
import { type DeskMount, parseMaster, parseMount, releaseLines, stompLines, valueLines } from '../shared/ma.ts';
import { api, byIds, confirm, get, profileOf, set, toast } from './store.ts';

/** Motor em tempo real. live = o que pode ir à mesa; preview = só na tela. */
export const live = new LayerStack();
let preview: Map<string, Values> | null = null, fx: { e: Effect; t0: number } | null = null;
let motion: { m: Motion; pts: MotionPoint[]; t0: number; at: number; paused: boolean } | null = null;
const tracks = new Map<string, { target: Target; cur: Vec3; hist: { t: number; p: Vec3 }[]; prev: Map<string, { pan: number; tilt: number }>; lost: Set<string> }>();
/** Atributos em que os efeitos da mesa já foram segurados, com a hora. */
const held = new Map<string, number>(), unhold = (id: string, attrs: string[]) => attrs.forEach(a => held.delete(`${id}|${a}`));
/** ID na mesa de cada aparelho já comandado. Vale mesmo depois de ele sair do projeto. */
const sentFid = new Map<string, number>();
const sent = new Map<string, Values>(); let ver = 0; const subs = new Set<() => void>();
const sync = new Sync(); let mineIds = new Set<string>();
/** Anota o que mudou aqui, para saber quem mexeu por último em cada atributo. */
function noteMine() { const ids = new Set(Object.keys(live.controlled())), t = performance.now(); for (const id of mineIds) if (!ids.has(id)) sync.local(id, {}, t); for (const id of ids) sync.local(id, live.resolve(id), t); mineIds = ids; }
export const bump = () => { if (get().desk) noteMine(); ver++; subs.forEach(f => f()); };
export const useEngine = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ver);
/** O que está saindo da mesa. Entre duas leituras, o movimento é suavizado; rodas de cor e gobo pulam direto. */
const SMOOTH = new Set(['PAN', 'TILT', 'DIM', 'ZOOM', 'IRIS', 'FOCUS', 'FROST', 'COLORRGB1', 'COLORRGB2', 'COLORRGB3']), dmx = new Map<number, number[]>();
let patch: Map<number, DeskRow> | null = null, seen = new WeakMap<Fixture, Match>(), was = new Map<string, Values>(), desk = new Map<string, Values>(), deskAt = 0, deskGap = 110, beat = 0, watched = '';
const deskOf = (id: string): Values | undefined => {
  const b = desk.get(id), a = was.get(id); if (!b || !a) return b; const k = Math.min(1, (performance.now() - deskAt) / deskGap); if (k >= 1) return b;
  const o: Values = {}; for (const q in b) o[q] = SMOOTH.has(q) && a[q] !== undefined ? a[q] + (b[q] - a[q]) * k : b[q]; return o;
};
const beats: number[] = [];
/** Leituras da mesa por segundo. */
export const deskRate = () => { const t = performance.now(); return beats.filter(b => t - b < 2000).length / 2; };
export const valuesOf = (id: string): Values => {
  // Sem envio, o movimento em reprodução aparece inteiro, mesmo com um efeito rodando na mesa.
  const own = live.resolve(id), mov = motion && !get().out ? live.layers.get('motion')?.values.get(id) : undefined, show = mov ? { ...Object.fromEntries(Object.keys(mov).map(a => [a, own[a]])), ...preview?.get(id) } : preview?.get(id); if (!get().desk) return { ...own, ...show }; const d = deskOf(id); if (!d) return { ...own, ...show };
  // Com a Saída ao vivo ligada, o dimmer da mesa já inclui o Grand Master dela.
  return { ...sync.pick(id, d, own, performance.now(), get().out), ...(get().out && d.DIM !== undefined ? { DIM: d.DIM } : {}), ...show };
};
/** O aparelho do projeto é o mesmo da mesa? Sem isso, um projeto novo copiaria os movimentos de outro aparelho com o mesmo ID. */
const matchOf = (f: Fixture): Match => { if (!patch) return 'same'; let m = seen.get(f); if (!m) seen.set(f, (m = matchDesk(f, profileOf(f), patch.get(f.fid)))); return m; };
const known = (f: Fixture) => matchOf(f) === 'same';
const addressOf = (f: Fixture) => { if (!patch) return (f.universe - 1) * 512 + f.address; const d = known(f) ? patch.get(f.fid) : undefined; return d && (d.universe - 1) * 512 + d.address; };
/** Aparelhos do projeto que a mesa não tem, ou que lá são outro aparelho. Eles só existem neste programa. */
export const outside = () => (get().link.state !== 'online' || get().link.mode === 'sim' ? [] : (get().project?.fixtures ?? []).filter(f => !known(f)).map(f => ({ fid: f.fid, other: matchOf(f) === 'other' })));
/** IDs que a mesa não tem. Lê o patch de novo antes, porque alguém pode ter acabado de criar o aparelho. */
export async function absent(): Promise<Set<number>> { const now = () => outside().filter(x => !x.other).map(x => x.fid); if (now().length) await loadPatch(); return new Set(now()); }
/** O que já está ocupado na mesa, para sugerir ID e endereço livres nos dois lados. */
export const deskRows = (): DeskRow[] => (get().link.state === 'online' ? [...(patch?.values() ?? [])] : []);
function watchList() { const s = new Set<number>(); for (const f of get().project?.fixtures ?? []) { const a = addressOf(f), p = profileOf(f); if (a && p) for (let b = (a - 1) >> 7; b <= (a + p.footprint - 2) >> 7; b++) s.add(b); } return [...s].sort((a, b) => a - b); }
/** Aparelhos em que a mesa está mexendo em Pan ou Tilt sem este programa pedir. */
const pushed = new Map<string, { pan: number; tilt: number; at: number[] }>();
function noteMove(id: string, v: Values, t: number) {
  if (v.PAN === undefined && v.TILT === undefined) return; const pan = v.PAN ?? 0, tilt = v.TILT ?? 0, o = pushed.get(id); if (!o) { pushed.set(id, { pan, tilt, at: [] }); return; }
  if (Math.abs(o.pan - pan) + Math.abs(o.tilt - tilt) < 0.4) return; o.pan = pan; o.tilt = tilt; o.at.push(t); if (o.at.length > 6) o.at.shift();
}
export const movedByDesk = () => { const t = performance.now(); return !get().desk ? [] : (get().project?.fixtures ?? []).filter(f => { const o = pushed.get(f.id), own = live.resolve(f.id); return known(f) && own.PAN === undefined && own.TILT === undefined && !!o && o.at.filter(x => t - x < 2500).length >= 4; }); };
export function onDmx(frame: [number, number[]][]) {
  if (!get().desk) return; beats.push(performance.now()); if (beats.length > 60) beats.splice(0, 30); for (const [b, v] of frame) dmx.set(b, v); const at = (n: number) => dmx.get((n - 1) >> 7)?.[(n - 1) & 127], next = new Map<string, Values>(), t = performance.now(), gap = t - beat; beat = t; let changed = false;
  for (const f of get().project?.fixtures ?? []) {
    const a = addressOf(f), p = profileOf(f); if (!a || !p) continue; const v: Values = {};
    // Sem o patch da mesa, canais todos em zero significam endereço sem aparelho, e não Pan e Tilt no limite.
    if (!patch && !Array.from({ length: p.footprint }, (_, i) => at(a + i)).some(Boolean)) continue;
    for (const c of p.channels) { const x = at(a + c.coarse - 1), y = c.fine ? at(a + c.fine - 1) : 0; if (x !== undefined && y !== undefined) v[c.attr] = fromDmx(c, x, y); }
    next.set(f.id, v); sync.remote(f.id, v, t); noteMove(f.id, v, t); const o = desk.get(f.id); if (!o || Object.keys(v).some(k => v[k] !== o[k])) changed = true;
  }
  if (changed || desk.size !== next.size) { was = new Map([...next.keys()].map(id => [id, deskOf(id) ?? next.get(id)!])); deskGap = Math.min(250, Math.max(50, gap)); desk = next; deskAt = t; bump(); }
  const l = watchList(); if (l.length && l.join() !== watched) { watched = l.join(); void api.mirror(l); }
}
/** Aparelhos que a mesa conhece. Um ID que não existe nela faz a mesa recusar o comando inteiro, então ele não é enviado. */
let types: DeskType[] = [];
async function loadPatch(): Promise<string | null> {
  const [r] = await api.send(['List Fixture']); if (r?.status !== 'ok') return r?.error || 'Passe para o modo Teste ou Real para ver a mesa.'; let rows = readRows(r.reply, types);
  if (rows?.some(d => d.foot === undefined)) { try { types = await api.deskTypes(); rows = readRows(r.reply, types); } catch { /* sem a lista de tipos, vale o endereço e o nome */ } }
  patch = rows && new Map(rows.map(d => [d.fid, d])); seen = new WeakMap(); return null;
}
/** Enquanto faltar algum aparelho na mesa, confere o patch de novo. Assim, quem é criado depois passa a responder sozinho. */
let lookAt = 0, looks = 0, lookKey = '', told = false;
async function watchPatch() {
  if ((window as { lpTest?: boolean }).lpTest) (window as { lpEngine?: unknown }).lpEngine ??= { valuesOf, outside, deskRows, movedByDesk };
  const { project, link, desk: on, out } = get(), t = performance.now(); if (link.state !== 'online') { patch = null; seen = new WeakMap(); types = []; lookKey = ''; told = false; return; } if (link.mode === 'sim' || hold) return;
  // Lê uma vez ao conectar, mesmo sem aparelhos no projeto, para sugerir ID e endereço livres na mesa.
  if (!told) { told = true; if (await loadPatch()) told = false; else lookAt = t + 3000; return; }
  if (!(on || out) || !project) return;
  const key = project.fixtures.map(f => `${f.fid}/${f.profileId}/${f.universe}.${f.address}`).join(); if (key !== lookKey) { lookKey = key; looks = 0; lookAt = Math.min(lookAt, t + 400); }
  const off = project.fixtures.filter(f => !known(f)); if (!off.length || t < lookAt) return; lookAt = t + (looks++ < 20 ? 3000 : 10000); await reloadPatch(off);
}
export async function reloadPatch(off = (get().project?.fixtures ?? []).filter(f => !known(f))) {
  if (await loadPatch()) return; const ids = new Set(get().project?.fixtures.map(f => f.id)), back = off.filter(f => ids.has(f.id) && known(f)); if (!back.length) return; tryAt = 0; looks = 0;
  for (const f of back) { unhold(f.id, Object.keys(sent.get(f.id) ?? {})); sent.delete(f.id); } bump(); toast(`${back.length} ${back.length === 1 ? 'aparelho passou' : 'aparelhos passaram'} a responder pela mesa: ${back.slice(0, 8).map(f => f.fid).join(', ')}${back.length > 8 ? '...' : ''}.`);
}
export interface MountRow { fid: number; m: DeskMount }
/** Montagem de cada aparelho no Stage da mesa, com a hora da leitura. */
const stage = new Map<number, { m: DeskMount | null; at: number }>();
export async function deskMounts(fids: number[]): Promise<MountRow[]> {
  if (!fids.length) return []; const r = await api.send(fids.map(n => `List Fixture ${n}.1`)), t = performance.now();
  return r.flatMap((x, i) => { const m = x.status === 'ok' ? parseMount(x.reply) : null; stage.set(fids[i], { m, at: t }); return m ? [{ fid: fids[i], m }] : []; });
}
/** Aparelhos apontados para um ponto do palco. Só neles a montagem importa: o ângulo é calculado a partir dela. */
const aimed = new Set<string>(); let mute = '';
export const noteAim = (ids: string[]) => ids.forEach(id => aimed.add(id));
function aiming(): Fixture[] {
  const pj = get().project; if (!pj) return []; const ids = new Set<string>(); for (const id of aimed) if (live.layers.get('prog')?.values.get(id)?.PAN !== undefined) ids.add(id); else aimed.delete(id);
  for (const k of tracks.values()) k.target.fixtureIds.forEach(id => ids.add(id)); if (motion?.m.space === 'stage') motion.m.fixtureIds.forEach(id => ids.add(id));
  // Com calibração, a mira segue as medidas do aparelho real, e não o Stage.
  return pj.fixtures.filter(f => ids.has(f.id) && !f.cal?.points.length && channelOf(profileOf(f), 'PAN') && known(f));
}
/** Aparelhos em uso na mira que estão em outro lugar ou virados no Stage da mesa. Lá, o facho cai em outro ponto. */
export const mountOff = (): number[] => { if (get().link.state !== 'online' || get().link.mode === 'sim') return []; const l = aiming().filter(f => { const s = stage.get(f.fid)?.m; return s && !mountOk(mountDiff(f, s)); }).map(f => f.fid); return l.length && l.join() === mute ? [] : l; };
export const muteMounts = () => { mute = mountOff().join(); bump(); };
let mounting = false;
async function watchMounts() {
  const { link } = get(); if (link.state !== 'online' || link.mode === 'sim') { stage.clear(); mute = ''; return; } if (mounting || hold || !patch) return;
  const t = performance.now(), need = aiming().filter(f => { const s = stage.get(f.fid); return !s || t - s.at > 60000; }).slice(0, 40); if (!need.length) return;
  mounting = true; try { await deskMounts(need.map(f => f.fid)); bump(); } catch { /* a conexão caiu: lê de novo quando voltar */ } finally { mounting = false; }
}
/** A leitura liga sozinha ao conectar e volta depois de uma queda. Desligar no botão vale até ligar de novo. */
let wantDesk = true, tryAt = 0;
async function autoDesk() {
  const { desk: on, link, project } = get(), t = performance.now(); if (on || !wantDesk || t < tryAt || link.state !== 'online' || link.mode === 'sim' || !project?.fixtures.length) return;
  tryAt = t + 4000; await setDesk(true, true); if (get().desk) tryAt = performance.now() + 2000;
}
export async function setDesk(on: boolean, auto = false) {
  const warn = (m: string) => { if (!auto) toast(m, 'bad'); }; if (!auto) wantDesk = on;
  if (!on) { set({ desk: false }); desk.clear(); was.clear(); dmx.clear(); watched = ''; bump(); await api.mirror(null); return; }
  const fs = get().project?.fixtures ?? []; if (!fs.length) return warn('Cadastre os aparelhos do projeto primeiro.');
  const no = await loadPatch(); if (no) return warn(no);
  const l = watchList(); if (!l.length) return warn('Nenhum aparelho do projeto está no patch da mesa. Confira os IDs.'); mineIds = new Set(Object.keys(live.controlled())); sync.reset([...mineIds].map(id => [id, live.resolve(id)])); const e = await api.mirror(l); if (e) return warn(e); watched = l.join(); set({ desk: true });
  const miss = fs.filter(f => !known(f)); toast(miss.length ? `Mostrando a saída da mesa. Só neste programa, porque não estão no patch dela ou lá são outro aparelho: ${miss.slice(0, 6).map(f => f.fid).join(', ')}${miss.length > 6 ? '...' : ''}.` : patch ? 'O palco e o 3D mostram o que sai da mesa.' : 'Mostrando a saída da mesa pelos endereços do projeto, porque ela não informou o patch.', miss.length ? 'bad' : 'ok');
}
export interface CheckRow { fid: number; name: string; ok: boolean; note: string }
const LABEL: Record<string, string> = { PAN: 'Pan', TILT: 'Tilt', DIM: 'Dimmer', COLORRGB1: 'Cor' };
/** Testa os dois lados: envia valores diferentes para cada aparelho, duas vezes, e confere o que sai da mesa. */
export async function checkLink(): Promise<{ rows: CheckRow[]; ms: number } | null> {
  if (!get().desk) await setDesk(true); if (!get().desk) return null; const was = get().out; if (!was) await setOut(true); if (!canSend()) { if (!was) await setOut(false); return null; }
  const [m] = await api.send(['List SpecialMaster 2.1']), gm = (m?.status === 'ok' ? parseMaster(m.reply) : null) ?? 100, fs = get().project!.fixtures, bad = new Map<string, Set<string>>(), own = 'check'; let ms = 0;
  const wantOf = (f: Fixture, i: number, step: number): Values => { const p = profileOf(f), k = fs.length > 1 ? i / (fs.length - 1) : 0.5, r = step ? 1 - k : k; return p ? clampValues(p, { PAN: -20 + 40 * r + step * 3, TILT: 12 + 18 * r + step * 3, DIM: step ? 70 : 40, COLORRGB1: step ? 80 : 20 }) : {}; };
  const wrong = (f: Fixture, w: Values) => { const v = desk.get(f.id), p = profileOf(f); return Object.keys(w).filter(a => { const c = p?.channels.find(q => q.attr === a), tol = Math.max(0.3, c ? (Math.abs(c.to - c.from) / (c.fine ? 65535 : 255)) * 2 : 1); return v?.[a] === undefined || Math.abs(v[a] - (a === 'DIM' ? (w[a] * gm) / 100 : w[a])) > tol; }); };
  try {
    for (const step of [0, 1]) {
      const want = fs.map((f, i) => wantOf(f, i, step)), t = performance.now(); fs.forEach((f, i) => live.set(own, 'Teste dos dois lados', 9, f.id, want[i])); bump();
      let left = fs.length; while (performance.now() - t < 3500 + fs.length * 40 && get().desk && get().out) { left = fs.filter((f, i) => addressOf(f) && wrong(f, want[i]).length).length; if (!left) break; await new Promise(r => setTimeout(r, 40)); }
      if (!left) ms = Math.max(ms, performance.now() - t); fs.forEach((f, i) => { const s = bad.get(f.id) ?? new Set(); wrong(f, want[i]).forEach(a => s.add(a)); bad.set(f.id, s); });
    }
  } finally { await release(own); if (!was) await setOut(false); }
  return { ms: Math.round(ms), rows: fs.map(f => { const w = [...bad.get(f.id)!], n = Object.keys(wantOf(f, 0, 0)).length; return { fid: f.fid, name: f.name, ok: !!addressOf(f) && n > 0 && !w.length, note: !addressOf(f) ? 'Fora do patch da mesa' : !n ? 'Perfil sem Pan, Tilt, dimmer ou cor' : !w.length ? 'Certo' : w.length === n ? 'Não respondeu: confira o ID, o perfil e quem controla o aparelho' : `Diferente: ${w.map(a => LABEL[a]).join(', ')}. Confira o perfil` }; }) };
}
/** Copia para o programador o que a mesa mostra agora. O Grand Master é descontado para o preset guardar o valor programado. */
export async function takeDesk(ids: string[]) {
  const [r] = await api.send(['List SpecialMaster 2.1']), gm = r?.status === 'ok' ? parseMaster(r.reply) : null;
  const n = setProg(ids, f => { const v = desk.get(f.id); return v && { ...v, ...(v.DIM !== undefined && gm ? { DIM: Math.min(100, Math.round((v.DIM / gm) * 1000) / 10) } : {}) }; });
  toast(n ? `Valores de ${n} ${n === 1 ? 'aparelho trazidos' : 'aparelhos trazidos'} da mesa.${gm === 0 ? ' O Grand Master está em zero: confira o dimmer.' : ''}` : 'A mesa não informou estes aparelhos.', n ? 'ok' : 'bad');
}
export const isTracking = (id: string) => tracks.has(id);
export const trackPos = (id: string) => tracks.get(id)?.cur;
export const lostOf = (id: string) => [...(tracks.get(id)?.lost ?? [])];
export const motionState = () => motion && { id: motion.m.id, at: motion.at, paused: motion.paused };
export const fxPreview = () => fx?.e.id;
const canSend = () => { const { link, out } = get(); return out && link.mode === 'real' && link.state === 'online'; };

function free(r: Record<string, string[]>) {
  const items = Object.keys(r).filter(id => sentFid.has(id)).map(id => ({ fid: sentFid.get(id)!, attrs: r[id].filter(a => sent.get(id)?.[a] !== undefined) })).filter(x => x.attrs.length);
  for (const id in r) { const v = sent.get(id); unhold(id, r[id]); if (v) { r[id].forEach(a => delete v[a]); if (!Object.keys(v).length) sent.delete(id); } }
  bump(); if (!items.length) return Promise.resolve();
  if (get().link.state !== 'online') { toast('Sem conexão: os últimos valores continuam no programmer da mesa. Use ClearAll nela.', 'bad'); return Promise.resolve(); }
  // Reenvia o que as outras camadas ainda controlam.
  for (const v of sent.values()) for (const a in v) v[a] = NaN;
  return api.release(releaseLines(items)).then(r => { if (r.some(x => x.status !== 'ok')) toast('A mesa não confirmou a liberação. Confira o programmer dela.', 'bad'); });
}
export const release = (owner: string, ids?: string[], attrs?: string[]) => free(live.release(owner, ids, attrs));
export function setProg(ids: string[], make: (f: Fixture, i: number, n: number) => Values | null | undefined) {
  const fs = byIds(ids), done: [string, string[]][] = []; let used = 0;
  fs.forEach((f, i) => { const p = profileOf(f), v = p && make(f, i, fs.length); if (!p || !v) return; const c = clampValues(p, v); if (Object.keys(c).length) { live.set('prog', 'Programador', 1, f.id, c); done.push([f.id, Object.keys(c)]); used++; } });
  bump(); if (get().desk) for (const [id, attrs] of done) { sync.touch(id, attrs, performance.now()); const s = sent.get(id); if (s) for (const a of attrs) if (a in s) s[a] = NaN; }
  return used;
}
/** Leva Pan e Tilt ao centro. Sem seleção, vale para todos que têm movimento. É o mesmo valor aqui e na mesa. */
export function zero(ids: string[]) {
  const n = setProg(ids.length ? ids : get().project?.fixtures.map(f => f.id) ?? [], f => { const p = profileOf(f); return channelOf(p, 'PAN') || channelOf(p, 'TILT') ? { PAN: 0, TILT: 0 } : null; });
  if (!n) toast('Nenhum aparelho com Pan e Tilt.', 'bad'); else toast(`${n} ${n === 1 ? 'aparelho' : 'aparelhos'} no ponto zero${canSend() ? ', aqui e na mesa' : '. Para mover também na mesa, ligue a Saída ao vivo'}.`, canSend() ? 'ok' : 'info');
}
/** Segura o que a mesa roda em Pan e Tilt e centraliza os aparelhos. Limpar devolve tudo à mesa. */
export async function takeOver(ids: string[] = []) {
  const { link, out } = get(); if (link.state !== 'online' || link.mode !== 'real') return toast('Conecte à mesa e passe para o modo Real para assumir o controle.', 'bad');
  if (!await confirm('Assumir o controle dos aparelhos?', `${ids.length ? 'Os aparelhos selecionados' : 'Todos os aparelhos com movimento'} vão ao centro de Pan e Tilt e passam a obedecer a este programa. Os efeitos e sequences da mesa ficam sem efeito na posição deles, mas não são desligados. ${out ? '' : 'A Saída ao vivo será ligada. '}Os aparelhos reais vão se mover. Para devolver à mesa, use Limpar na tela Controle.`, 'Assumir controle')) return;
  if (!get().out) await setOut(true); if (canSend()) zero(ids);
}
export const progValues = (id: string): Values => live.layers.get('prog')?.values.get(id) ?? {};
/** Intensidade total enquanto o botão estiver apertado. */
export function flash(ids: string[], on: boolean) { if (!on) { void release('flash', ids); return; } for (const f of byIds(ids)) { const p = profileOf(f), v = p && clampValues(p, { DIM: 100 }); if (v?.DIM !== undefined) live.set('flash', 'Flash', 8, f.id, v); } bump(); }
export const setPreviewFx = (e: Effect | null) => { fx = e && { e, t0: fx?.e.id === e.id ? fx.t0 : performance.now() }; preview = null; bump(); };
export function playMotion(m: Motion | null) { if (!m) { motion = null; void release('motion'); return; } if (motion && motion.m.id !== m.id) void release('motion'); motion = { m, pts: smoothPoints(m.points, m.smooth), t0: performance.now(), at: 0, paused: false }; bump(); }
/** Põe o movimento parado em um instante, para conferir ou cortar. */
export function seekMotion(m: Motion, at: number) { if (motion && motion.m.id !== m.id) void release('motion'); const pts = smoothPoints(m.points, m.smooth), r = sampleMotion({ ...m, loop: false }, at, pts); motion = { m, pts, t0: performance.now() - at, at, paused: true }; if (r) driveMotion(m, r.p); else bump(); }
/** Repete a visualização sem mudar o movimento nem o que vai para a mesa. */
let again = false;
export const motionLoops = () => again;
export function loopMotion(on: boolean) { again = on; if (motion && !on && !motion.m.loop) { const D = duration(motion.m) / motion.m.speed; if (D && motion.at > D) { motion.at %= D; motion.t0 = performance.now() - motion.at; } } bump(); }
export const pauseMotion = () => { if (!motion) return; motion.paused = !motion.paused; motion.t0 = performance.now() - motion.at; bump(); };
/** Durante a gravação, os aparelhos acompanham a mão do operador. */
export const driveMotion = (m: Motion, p: MotionPoint) => { for (const f of byIds(m.fixtureIds)) { const pr = profileOf(f); if (pr) live.set('motion', 'Gravador', 3, f.id, motionValues(m, p, f, pr, live.layers.get('motion')?.values.get(f.id))); } bump(); };
export function track(t: Target) {
  const o = tracks.get(t.id);
  if (o) { const gone = o.target.fixtureIds.filter(x => !t.fixtureIds.includes(x)); if (gone.length) { void release(`trk:${t.id}`, gone); void release(`ovr:${t.id}`, gone); } o.target = t; applyOverrides(t); return; }
  tracks.set(t.id, { target: t, cur: { ...t.pos }, hist: [], prev: new Map(), lost: new Set() }); applyOverrides(t); bump();
}
function applyOverrides(t: Target) {
  const own = `ovr:${t.id}`, drop: string[] = [];
  if (t.dimmer === undefined) drop.push('DIM'); if (t.zoom === undefined) drop.push('ZOOM'); if (!t.colorHex) drop.push('COLORRGB1', 'COLORRGB2', 'COLORRGB3', 'COLOR1');
  if (drop.length) void release(own, undefined, drop);
  for (const f of byIds(t.fixtureIds)) { const p = profileOf(f); if (!p) continue; const v = clampValues(p, { ...(t.dimmer !== undefined && { DIM: t.dimmer }), ...(t.zoom !== undefined && { ZOOM: t.zoom }), ...(t.colorHex && colorValues(p, t.colorHex)?.values) }); if (Object.keys(v).length) live.set(own, `Ajuste: ${t.name}`, 6, f.id, v); }
}
export async function untrack(id: string) { tracks.delete(id); await release(`trk:${id}`); await release(`ovr:${id}`); }
/** Teste de canais DMX, da tela Aprender aparelho. Os valores ficam aqui; só vão à mesa com o envio ligado. */
const probe = new Map<string, number>(), probed = new Set<string>(); let probing = false;
export const probeOn = () => probing;
export const probeValue = (u: number, c: number) => probe.get(`${u}.${c}`) ?? 0;
export function probeSet(u: number, c: number, v: number) { const k = `${u}.${c}`; if (c < 1 || c > 512) return; probe.set(k, clamp(Math.round(v), 0, 255)); if (probing) { probed.add(k); api.stream([dmxLine(u, c, v)]); } bump(); }
export function probeStart() { const { link } = get(); if (link.state !== 'online' || link.mode !== 'real') return toast('Conecte à mesa e entre no modo Real.', 'bad'); probing = true; for (const [k, v] of probe) if (v) { const [u, c] = k.split('.').map(Number); probeSet(u, c, v); } bump(); }
/** Devolve os canais à mesa. Com clear, os faders também voltam a zero. */
export async function probeStop(clear = false, keep = false) {
  const l = dmxOff([...probed]); probed.clear(); if (!keep) probing = false; if (clear) probe.clear(); bump(); if (!l.length) return;
  if (get().link.state !== 'online') { toast('Sem conexão: os canais testados continuam presos na mesa. Digite nela: Off Dmx Thru', 'bad'); return; }
  for (const v of sent.values()) for (const a in v) v[a] = NaN; const r = await api.release(l); if (r.some(x => x.status !== 'ok')) toast('A mesa não confirmou a liberação dos canais. Digite nela: Off Dmx Thru', 'bad');
}
export async function releaseAll() { await probeStop(); fx = null; preview = null; motion = null; tracks.clear(); const r: Record<string, string[]> = live.controlled(); live.layers.clear(); await free(r); }
export async function panic() {
  const items = [...sent.keys()].filter(id => sentFid.has(id)).map(id => ({ fid: sentFid.get(id)!, attrs: Object.keys(sent.get(id)!) })).filter(x => x.attrs.length);
  set({ out: false }); fx = null; preview = null; motion = null; tracks.clear(); live.layers.clear(); sent.clear(); held.clear(); bump();
  const tested = dmxOff([...probed]); probed.clear(); probing = false; const r = await api.panic([...releaseLines(items), ...tested]);
  if (!items.length && !tested.length) toast('Controle externo parado. Nada havia sido enviado por este programa.', 'info');
  else if (r.every(x => x.status === 'ok')) toast('Controle externo parado e aparelhos liberados na mesa.');
  else toast('Controle externo parado, mas a mesa não confirmou a liberação. Use ClearAll na mesa.', 'bad');
}
let hold = 0;
/** Grava objetos na mesa sem a saída ao vivo no meio. Depois reenvia o que ela controlava, porque a gravação limpa o programmer. */
export async function quiet<T>(f: () => Promise<T>): Promise<T> { hold++; try { return await f(); } finally { hold--; held.clear(); for (const v of sent.values()) for (const a in v) v[a] = NaN; } }
/** Trocar de projeto, apagar um aparelho ou mudar o ID dele solta na mesa o que estava preso. Antes, os valores ficavam lá sem dono. */
let sweptId: string | undefined;
function sweep() {
  const pj = get().project; if (!pj || hold) return; if (sweptId !== pj.id) { const had = sweptId !== undefined; sweptId = pj.id; pushed.clear(); if (had && (sent.size || live.layers.size)) return void releaseAll(); }
  const fid = new Map(pj.fixtures.map(f => [f.id, f.fid])), gone = [...new Set([...Object.keys(live.controlled()), ...sent.keys()])].filter(id => !fid.has(id)), moved = [...sent.keys()].filter(id => fid.has(id) && sentFid.get(id) !== fid.get(id)); if (!gone.length && !moved.length) return;
  if (gone.length) for (const o of [...live.layers.keys()]) live.release(o, gone);
  void free(Object.fromEntries([...gone, ...moved].map(id => [id, Object.keys(sent.get(id) ?? {})])));
}
let last = performance.now(), lastSend = 0;
function tick() {
  const t = performance.now(), dt = Math.min(0.1, (t - last) / 1000); if (t - last < 15) return; last = t; let moved = false;
  if (fx) { const f = byIds(get().project?.groups.find(g => g.id === fx!.e.groupId)?.fixtureIds ?? []); preview = new Map(f.flatMap((x, i) => { const p = profileOf(x); return p ? [[x.id, { ...(live.resolve(x.id).DIM === undefined && fx!.e.kind !== 'dimchase' ? { DIM: 100 } : {}), ...(live.resolve(x.id).PAN === undefined && capabilities(p).has('position') ? { PAN: fx!.e.centerPan, TILT: fx!.e.centerTilt } : {}), ...sampleFx(fx!.e, p, i, f.length, t - fx!.t0) }] as [string, Values]] : []; })); moved = true; }
  if (motion && !motion.paused) { motion.at = t - motion.t0; const r = sampleMotion(again ? { ...motion.m, loop: true } : motion.m, motion.at, motion.pts); if (r) { driveMotion(motion.m, r.p); if (r.done) motion.paused = true; } moved = true; }
  for (const k of tracks.values()) {
    const g = k.target, goal = { x: g.pos.x + g.offset.x, y: g.pos.y + g.offset.y, z: g.pos.z + g.offset.z }; k.hist.push({ t, p: goal });
    while (k.hist.length > 1 && k.hist[1].t <= t - g.delay * 1000) k.hist.shift();
    const to = k.hist[0].p, a = g.smooth > 0 ? 1 - Math.exp(-dt / (g.smooth * 0.6)) : 1; for (const c of ['x', 'y', 'z'] as const) k.cur[c] += (to[c] - k.cur[c]) * a;
    const f = byIds(g.fixtureIds).filter(x => capabilities(profileOf(x) ?? { channels: [] } as never).has('position'));
    f.forEach((x, i) => {
      const p = profileOf(x)!, o = f.length > 1 ? ((i / (f.length - 1)) * 2 - 1) * g.spread : 0, prev = k.prev.get(x.id), r = aim(x, p, { ...k.cur, x: k.cur.x + o }, prev);
      if (!r) { k.lost.add(x.id); return; } k.lost.delete(x.id);
      const m = g.maxSpeed * dt, q = prev ? { pan: prev.pan + clamp(r.pan - prev.pan, -m, m), tilt: prev.tilt + clamp(r.tilt - prev.tilt, -m, m) } : r; k.prev.set(x.id, q); live.set(`trk:${g.id}`, `Tracking: ${g.name}`, 5, x.id, { PAN: +q.pan.toFixed(2), TILT: +q.tilt.toFixed(2) });
    }); moved = true;
  }
  if (get().desk && t - deskAt < deskGap + 40) moved = true;
  if (moved) bump();
  if (t - lastSend >= 45 && !hold && canSend()) {
    lastSend = t; const out: { fid: number; values: Values }[] = [], grip: number[] = [];
    for (const id of Object.keys(live.controlled())) { const f = byIds([id])[0]; if (!f || !known(f)) continue; const v = live.resolve(id), o = sent.get(id) ?? {}, d: Values = {}; let g = false;
      // Pedido novo do operador segura de novo, porque alguém pode ter dado ClearAll na mesa.
      for (const a in v) if (!(Math.abs(v[a] - o[a]) < 0.05)) { const k = `${id}|${a}`, h = held.get(k); if (h === undefined || (Number.isNaN(o[a]) && t - h > 2000)) { held.set(k, t); g = true; } d[a] = o[a] = v[a]; }
      if (g) grip.push(f.fid); sent.set(id, o); sentFid.set(id, f.fid); if (Object.keys(d).length) out.push({ fid: f.fid, values: d }); }
    if (out.length) api.stream([...valueLines(out), ...stompLines(grip)]);
  }
}
export const startEngine = () => { setInterval(tick, 20); setInterval(sweep, 200); setInterval(() => void autoDesk(), 700); setInterval(() => void watchPatch(), 500); setInterval(() => void watchMounts(), 700); };
export async function setOut(on: boolean) { if (on) { sent.clear(); held.clear(); const no = await loadPatch(); if (no) return toast(no, 'bad'); const miss = (get().project?.fixtures ?? []).filter(f => !known(f)); if (miss.length) toast(`Sem envio, porque não estão no patch da mesa ou lá são outro aparelho: ${miss.slice(0, 6).map(f => f.fid).join(', ')}${miss.length > 6 ? '...' : ''}.`, 'info'); set({ out: true }); } else { set({ out: false }); const r = Object.fromEntries([...sent].map(([id, v]) => [id, Object.keys(v)])); await free(r); } }

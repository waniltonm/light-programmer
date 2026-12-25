import { useSyncExternalStore } from 'react';
import { LayerStack } from '../shared/layers.ts';
import { clamp, type Effect, type Fixture, type Motion, type MotionPoint, type Target, type Values, type Vec3 } from '../shared/types.ts';
import { aim } from '../shared/geometry.ts';
import { capabilities, clampValues, colorValues } from '../shared/profiles.ts';
import { sampleFx } from '../shared/fx.ts';
import { motionValues, sampleMotion, smoothPoints } from '../shared/motion.ts';
import { releaseLines, valueLines } from '../shared/ma.ts';
import { api, byIds, get, profileOf, set, toast } from './store.ts';

/** Motor em tempo real. live = o que pode ir à mesa; preview = só na tela. */
export const live = new LayerStack();
let preview: Map<string, Values> | null = null, fx: { e: Effect; t0: number } | null = null;
let motion: { m: Motion; pts: MotionPoint[]; t0: number; at: number; paused: boolean } | null = null;
const tracks = new Map<string, { target: Target; cur: Vec3; hist: { t: number; p: Vec3 }[]; prev: Map<string, { pan: number; tilt: number }>; lost: Set<string> }>();
const sent = new Map<string, Values>(); let ver = 0; const subs = new Set<() => void>();
export const bump = () => { ver++; subs.forEach(f => f()); };
export const useEngine = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ver);
export const valuesOf = (id: string): Values => ({ ...live.resolve(id), ...preview?.get(id) });
export const isTracking = (id: string) => tracks.has(id);
export const trackPos = (id: string) => tracks.get(id)?.cur;
export const lostOf = (id: string) => [...(tracks.get(id)?.lost ?? [])];
export const motionState = () => motion && { id: motion.m.id, at: motion.at, paused: motion.paused };
export const fxPreview = () => fx?.e.id;
const canSend = () => { const { link, out } = get(); return out && link.mode === 'real' && link.state === 'online'; };

function free(r: Record<string, string[]>) {
  const items = byIds(Object.keys(r)).map(f => ({ fid: f.fid, attrs: r[f.id].filter(a => sent.get(f.id)?.[a] !== undefined) })).filter(x => x.attrs.length);
  for (const id in r) { const v = sent.get(id); if (v) { r[id].forEach(a => delete v[a]); if (!Object.keys(v).length) sent.delete(id); } }
  bump(); if (!items.length) return Promise.resolve();
  if (get().link.state !== 'online') { toast('Sem conexão: os últimos valores continuam no programmer da mesa. Use ClearAll nela.', 'bad'); return Promise.resolve(); }
  // Reenvia o que as outras camadas ainda controlam.
  for (const v of sent.values()) for (const a in v) v[a] = NaN;
  return api.release(releaseLines(items)).then(r => { if (r.some(x => x.status !== 'ok')) toast('A mesa não confirmou a liberação. Confira o programmer dela.', 'bad'); });
}
export const release = (owner: string, ids?: string[], attrs?: string[]) => free(live.release(owner, ids, attrs));
export function setProg(ids: string[], make: (f: Fixture, i: number, n: number) => Values | null | undefined) {
  const fs = byIds(ids); let used = 0;
  fs.forEach((f, i) => { const p = profileOf(f), v = p && make(f, i, fs.length); if (!p || !v) return; const c = clampValues(p, v); if (Object.keys(c).length) { live.set('prog', 'Programador', 1, f.id, c); used++; } });
  bump(); return used;
}
export const progValues = (id: string): Values => live.layers.get('prog')?.values.get(id) ?? {};
export const setPreviewFx = (e: Effect | null) => { fx = e && { e, t0: fx?.e.id === e.id ? fx.t0 : performance.now() }; preview = null; bump(); };
export function playMotion(m: Motion | null) { if (!m) { motion = null; void release('motion'); return; } if (motion && motion.m.id !== m.id) void release('motion'); motion = { m, pts: smoothPoints(m.points, m.smooth), t0: performance.now(), at: 0, paused: false }; bump(); }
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
export async function releaseAll() { fx = null; preview = null; motion = null; tracks.clear(); const r: Record<string, string[]> = live.controlled(); live.layers.clear(); await free(r); }
export async function panic() {
  const items = byIds([...sent.keys()]).map(f => ({ fid: f.fid, attrs: Object.keys(sent.get(f.id)!) }));
  set({ out: false }); fx = null; preview = null; motion = null; tracks.clear(); live.layers.clear(); sent.clear(); bump();
  const r = await api.panic(releaseLines(items));
  if (!items.length) toast('Controle externo parado. Nada havia sido enviado por este programa.', 'info');
  else if (r.every(x => x.status === 'ok')) toast('Controle externo parado e aparelhos liberados na mesa.');
  else toast('Controle externo parado, mas a mesa não confirmou a liberação. Use ClearAll na mesa.', 'bad');
}
let last = performance.now(), lastSend = 0;
function tick() {
  const t = performance.now(), dt = Math.min(0.1, (t - last) / 1000); if (t - last < 15) return; last = t; let moved = false;
  if (fx) { const f = byIds(get().project?.groups.find(g => g.id === fx!.e.groupId)?.fixtureIds ?? []); preview = new Map(f.flatMap((x, i) => { const p = profileOf(x); return p ? [[x.id, { ...(live.resolve(x.id).DIM === undefined && fx!.e.kind !== 'dimchase' ? { DIM: 100 } : {}), ...(live.resolve(x.id).PAN === undefined && capabilities(p).has('position') ? { PAN: fx!.e.centerPan, TILT: fx!.e.centerTilt } : {}), ...sampleFx(fx!.e, p, i, f.length, t - fx!.t0) }] as [string, Values]] : []; })); moved = true; }
  if (motion && !motion.paused) { motion.at = t - motion.t0; const r = sampleMotion(motion.m, motion.at, motion.pts); if (r) { driveMotion(motion.m, r.p); if (r.done) motion.paused = true; } moved = true; }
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
  if (moved) bump();
  if (t - lastSend >= 45 && canSend()) {
    lastSend = t; const out: { fid: number; values: Values }[] = [];
    for (const id of Object.keys(live.controlled())) { const v = live.resolve(id), o = sent.get(id) ?? {}, d: Values = {}; for (const a in v) if (!(Math.abs(v[a] - o[a]) < 0.05)) d[a] = o[a] = v[a]; sent.set(id, o); const f = byIds([id])[0]; if (f && Object.keys(d).length) out.push({ fid: f.fid, values: d }); }
    if (out.length) api.stream(valueLines(out));
  }
}
export const startEngine = () => { setInterval(tick, 20); };
export async function setOut(on: boolean) { if (on) { sent.clear(); set({ out: true }); } else { set({ out: false }); const r = Object.fromEntries([...sent].map(([id, v]) => [id, Object.keys(v)])); await free(r); } }

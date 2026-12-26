import { useEffect, useRef } from 'react';
import type { Fixture, MotionPoint, Profile, Values, Vec3 } from '../shared/types.ts';
import { beamEnd, restTilt } from '../shared/geometry.ts';
import { channelOf, shapeOf } from '../shared/profiles.ts';
import { Actors, follow, ITEMS } from './space/view.ts';
import { valuesOf } from './engine.ts';
import { get, profileOf, useP, useS } from './store.ts';
const hex2 = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 2.55).toString(16).padStart(2, '0');
export function lightColor(p: Profile | undefined, v: Values): string {
  const list = v.COLOR1 === undefined ? undefined : channelOf(p, 'COLOR1')?.slots, wheel = (list?.length ? list.reduce((a, b) => (Math.abs(b.value - v.COLOR1) < Math.abs(a.value - v.COLOR1) ? b : a)).color : undefined) ?? '#ffffff';
  // A luz passa pela roda e pela mistura: uma cor filtra a outra.
  return `#${['COLORRGB1', 'COLORRGB2', 'COLORRGB3'].map((a, i) => hex2(((v[a] ?? 100) * parseInt(wheel.slice(1 + i * 2, 3 + i * 2), 16)) / 255)).join('')}`;
}
/** Modelos em 3D dos aparelhos. Sem placa de vídeo, o palco volta a marcar cada um com um círculo. */
let actors: Actors | null | undefined;
const cast = () => { if (actors === undefined) try { actors = new Actors(); } catch { actors = null; } return actors; };
/** Raio do desenho em pixels: cresce com o palco e encolhe quando a maioria dos aparelhos está junta. */
const gaps = new WeakMap<Fixture[], number>();
function radius(fs: Fixture[], s: number): number {
  let m = gaps.get(fs); if (m === undefined) { const near = fs.map((f, i) => fs.reduce((q, o, j) => { const d = Math.hypot(f.pos.x - o.pos.x, f.pos.y - o.pos.y); return j !== i && d > 0.05 && d < q ? d : q; }, Infinity)).sort((x, y) => x - y); m = near[near.length >> 1] ?? Infinity; gaps.set(fs, m); }
  return Math.max(s < 25 ? 9 : 16, Math.min(38, s * 0.72, m * s * 0.52));
}
interface P { onAim?: (p: { x: number; y: number }, phase: 'down' | 'move' | 'up') => void; onMove?: (f: Fixture, x: number, y: number) => void; onPick?: (id: string, add: boolean) => void; path?: { points: MotionPoint[]; sel?: number; onPoint?: (i: number, x: number, y: number) => void }; targets?: { pos: Vec3; color: string; name: string; on: boolean; ghost?: Vec3 }[]; tip: string; className?: string }
const AUD = 4;
/** Palco visto de cima, em metros. A plateia fica embaixo. */
export function Stage(props: P) {
  const ref = useRef<HTMLCanvasElement>(null), pr = useRef(props); pr.current = props; const project = useP(), sel = useS(s => s.sel), drag = useRef<{ k: 'fix' | 'pt' | 'aim'; id?: string; i?: number } | null>(null), hover = useRef<string | null>(null);
  const geo = (c: HTMLCanvasElement) => { const st = get().project!.stage, w = c.clientWidth, h = c.clientHeight, s = Math.min(w / (st.width + 3), h / (st.depth + AUD + 2)), ox = w / 2, oy = (h + (st.depth + AUD) * s) / 2 - AUD * s; return { s, to: (x: number, y: number) => [ox + x * s, oy - y * s] as const, from: (px: number, py: number) => ({ x: +((px - ox) / s).toFixed(2), y: +((oy - py) / s).toFixed(2) }) }; };
  useEffect(() => {
    let raf = 0; const c = ref.current!, g = c.getContext('2d')!;
    const draw = () => {
      raf = requestAnimationFrame(draw); const p = get().project; if (!p) return; const d = devicePixelRatio, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
      const now = new Map(p.fixtures.map(f => { const v = valuesOf(f.id), q = follow(f.id, v); return [f.id, { v, pan: q.pan, tilt: q.tilt }]; }));
      const { s, to } = geo(c), S = new Set(get().sel), { targets, path } = pr.current; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      const [x0, y0] = to(-p.stage.width / 2, p.stage.depth); g.fillStyle = '#1b1e20'; g.fillRect(x0, y0, p.stage.width * s, p.stage.depth * s); g.lineWidth = 1; g.strokeStyle = '#262a2d'; g.beginPath();
      for (let x = Math.ceil(-p.stage.width / 2); x <= p.stage.width / 2; x++) { const [a, b] = to(x, 0); g.moveTo(a, b); g.lineTo(a, y0); } for (let y = 0; y <= p.stage.depth; y++) { const [a, b] = to(-p.stage.width / 2, y); g.moveTo(a, b); g.lineTo(a + p.stage.width * s, b); } g.stroke();
      const [, front] = to(0, 0); g.fillStyle = '#5c656b'; g.fillRect(x0, front - 1, p.stage.width * s, 2); g.font = '12px "Segoe UI"'; g.textAlign = 'center'; g.fillStyle = '#8b959b'; g.fillText('Plateia', w / 2, to(0, -AUD + 0.4)[1]); g.fillText('Fundo do palco', w / 2, y0 - 8);
      const R = radius(p.fixtures, s), order = [...p.fixtures.filter(x => !S.has(x.id)), ...p.fixtures.filter(x => S.has(x.id))], show = cast()?.draw(p.fixtures.map(f => { const o = now.get(f.id)!, prf = profileOf(f), type = shapeOf(prf); return { f, type: ITEMS[type]?.light ? type : 'par', moving: !!channelOf(prf, 'PAN'), pan: o.pan, tilt: o.tilt, color: (o.v.DIM ?? 0) > 0.5 ? lightColor(prf, o.v) : null }; }), Math.ceil(R * 2.5 * d)), index = new Map(p.fixtures.map((f, i) => [f.id, i]));
      for (const f of order) {
        const [a, b] = to(f.pos.x, f.pos.y), on = S.has(f.id);
        const sh = g.createRadialGradient(a, b, R * 0.2, a, b, R * 1.15); sh.addColorStop(0, on ? '#ffb02055' : '#8fa3ae3d'); sh.addColorStop(1, on ? '#ffb02000' : '#8fa3ae00'); g.fillStyle = sh; g.beginPath(); g.arc(a, b, R * 1.15, 0, 7); g.fill();
        if (show) { const [u, t] = show.at(index.get(f.id)!), k = R * 1.25; g.imageSmoothingQuality = 'high'; g.drawImage(show.image, u, t, show.cell, show.cell, a - k, b - k, k * 2, k * 2); }
      }
      // A luz vem depois dos aparelhos, para nenhum desenho tapar o facho.
      g.globalCompositeOperation = 'lighter';
      for (const f of p.fixtures) {
        const { v, pan, tilt } = now.get(f.id)!, prf = profileOf(f), fixed = !channelOf(prf, 'PAN'); if (fixed) { if (v.DIM) { const [a, b] = to(f.pos.x, f.pos.y), gr = g.createRadialGradient(a, b, 0, a, b, s * 1.4), col = lightColor(prf, v); gr.addColorStop(0, col + hex2(v.DIM * 0.7)); gr.addColorStop(1, col + '00'); g.fillStyle = gr; g.beginPath(); g.arc(a, b, s * 1.4, 0, 7); g.fill(); } if (!v.DIM) continue; }
        if (v.PAN === undefined && v.DIM === undefined) continue; const e = fixed ? beamEnd({ ...f, cal: undefined }, 0, restTilt(f), 0, p.stage.height) : beamEnd(f, pan, tilt, 0, p.stage.height), [a, b] = to(f.pos.x, f.pos.y), [q, r] = to(e.x, e.y), col = lightColor(prf, v), dim = v.DIM ?? 35; if (dim <= 0) continue;
        const L = Math.hypot(e.x - f.pos.x, e.y - f.pos.y, e.z - f.pos.z), rad = Math.max(5, Math.tan((((v.ZOOM ?? (fixed ? 60 : 15)) * 0.2 + 3) * Math.PI) / 360) * L * s), an = Math.atan2(r - b, q - a), gr = g.createLinearGradient(a, b, q, r); gr.addColorStop(0, col + hex2(dim * 0.75)); gr.addColorStop(1, col + hex2(dim * 0.14)); g.fillStyle = gr; g.beginPath(); g.moveTo(a, b); g.lineTo(q - Math.sin(an) * rad, r + Math.cos(an) * rad); g.lineTo(q + Math.sin(an) * rad, r - Math.cos(an) * rad); g.fill();
        // No piso, a luz forma uma mancha. No teto, um anel. Fora do alcance, nada.
        if (e.z > 0.05) { if (Math.abs(e.z - p.stage.height) < 0.05) { g.strokeStyle = col + hex2(dim * 0.9); g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.arc(q, r, Math.max(8, rad), 0, 7); g.stroke(); g.setLineDash([]); } continue; }
        const sp = g.createRadialGradient(q, r, 0, q, r, rad * 1.3); sp.addColorStop(0, col + hex2(dim * 0.8)); sp.addColorStop(1, col + '00'); g.fillStyle = sp; g.beginPath(); g.arc(q, r, rad * 1.3, 0, 7); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
      if (path && path.points.length) { g.strokeStyle = '#ffb020'; g.lineWidth = 2; g.beginPath(); path.points.forEach((q, i) => { const [a, b] = to(q.x, q.y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); if (path.onPoint) path.points.forEach((q, i) => { const [a, b] = to(q.x, q.y); g.fillStyle = i === path.sel ? '#fff' : i === 0 ? '#3ecf7a' : i === path.points.length - 1 ? '#f0524f' : '#ffb020'; g.beginPath(); g.arc(a, b, i === path.sel ? 7 : 4.5, 0, 7); g.fill(); }); }
      for (const f of order) {
        const [a, b] = to(f.pos.x, f.pos.y), on = S.has(f.id), lit = on || hover.current === f.id;
        if (lit || !show) { g.beginPath(); g.arc(a, b, R, 0, 7); g.lineWidth = on ? 2.5 : 1.5; g.strokeStyle = on ? '#ffb020' : lit ? '#e8ecee' : '#5c656b'; g.stroke(); }
        // O número continua à vista: é ele que liga o desenho ao patch da mesa.
        g.font = '600 11px Bahnschrift,"Segoe UI"'; const t = String(f.fid), w2 = g.measureText(t).width + 9, y = b + R + 9; g.fillStyle = on ? '#ffb020' : '#14171a'; g.strokeStyle = on ? '#ffb020' : '#5c656b'; g.lineWidth = 1; g.beginPath(); g.roundRect(a - w2 / 2, y - 7, w2, 14, 7); g.fill(); g.stroke(); g.fillStyle = on ? '#1a1200' : '#e8ecee'; g.textBaseline = 'middle'; g.fillText(t, a, y + 0.5); g.textBaseline = 'alphabetic';
      }
      for (const t of targets ?? []) { const [a, b] = to(t.pos.x, t.pos.y); if (t.ghost) { const [m, n] = to(t.ghost.x, t.ghost.y); g.strokeStyle = t.color; g.globalAlpha = 0.5; g.beginPath(); g.arc(m, n, 9, 0, 7); g.stroke(); g.globalAlpha = 1; } g.strokeStyle = t.color; g.lineWidth = 2.5; g.beginPath(); g.arc(a, b, 15, 0, 7); g.moveTo(a - 22, b); g.lineTo(a - 9, b); g.moveTo(a + 9, b); g.lineTo(a + 22, b); g.moveTo(a, b - 22); g.lineTo(a, b - 9); g.moveTo(a, b + 9); g.lineTo(a, b + 22); g.stroke(); if (t.on) { g.fillStyle = t.color; g.beginPath(); g.arc(a, b, 4, 0, 7); g.fill(); } g.fillStyle = '#e8ecee'; g.font = '600 12px "Segoe UI"'; g.fillText(t.name, a, b + 38); }
    }; draw(); return () => cancelAnimationFrame(raf);
  }, []);
  const at = (e: React.PointerEvent) => { const c = ref.current!, b = c.getBoundingClientRect(); return { px: e.clientX - b.left, py: e.clientY - b.top, g: geo(c) }; };
  const hitFix = (px: number, py: number, g: ReturnType<typeof geo>) => project.fixtures.map(f => { const [a, b] = g.to(f.pos.x, f.pos.y); return { f, d: Math.hypot(a - px, b - py) }; }).filter(x => x.d < Math.max(15, radius(project.fixtures, g.s))).sort((x, y) => x.d - y.d)[0]?.f;
  return <canvas ref={ref} className={`stage ${props.className ?? ''}`} data-tip={props.tip} aria-label={`Palco visto de cima. ${props.tip}`} data-n={sel.length}
    onPointerDown={e => { const { px, py, g } = at(e), q = g.from(px, py), o = pr.current; e.currentTarget.setPointerCapture(e.pointerId);
      if (o.path?.onPoint) { let i = -1, best = 12; o.path.points.forEach((k, n) => { const [a, b] = g.to(k.x, k.y), d = Math.hypot(a - px, b - py) - (n === o.path!.sel ? 4 : 0); if (d < best) { best = d; i = n; } }); if (i >= 0) { drag.current = { k: 'pt', i }; o.path.onPoint(i, o.path.points[i].x, o.path.points[i].y); return; } }
      const f = (o.onPick || o.onMove) && hitFix(px, py, g); if (f) { o.onPick?.(f.id, e.ctrlKey || e.shiftKey); if (o.onMove) drag.current = { k: 'fix', id: f.id }; return; } if (o.onAim) { drag.current = { k: 'aim' }; o.onAim(q, 'down'); } }}
    onPointerMove={e => { const { px, py, g } = at(e), q = g.from(px, py), d = drag.current, o = pr.current; if (!d) { const f = hitFix(px, py, g); hover.current = f?.id ?? null; return; } if (d.k === 'aim') o.onAim?.(q, 'move'); else if (d.k === 'pt') o.path?.onPoint?.(d.i!, q.x, q.y); else { const f = get().project!.fixtures.find(x => x.id === d.id); if (f && Math.hypot(f.pos.x - q.x, f.pos.y - q.y) > 0.12) o.onMove?.(f, Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10); } }}
    onPointerUp={e => { if (drag.current?.k === 'aim') { const { px, py, g } = at(e); pr.current.onAim?.(g.from(px, py), 'up'); } drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />;
}
/** Painel XY: Pan na horizontal, Tilt na vertical. */
export function XY({ pan, tilt, set, tip, path }: { pan?: number; tilt?: number; set: (p: number, t: number, phase: 'down' | 'move' | 'up') => void; tip: string; path?: P['path'] }) {
  const held = useRef<number | null>(null), left = (v: number) => ((v / 180 + 1) / 2) * 100, top = (v: number) => ((1 - v / 120) / 2) * 100;
  const R = { p: 180, t: 120 }, down = useRef(false);
  const go = (e: React.PointerEvent<HTMLDivElement>, ph: 'down' | 'move' | 'up') => { const b = e.currentTarget.getBoundingClientRect(), c = (v: number) => Math.min(1, Math.max(0, v)); const X = +((c((e.clientX - b.left) / b.width) * 2 - 1) * R.p).toFixed(1), Y = +((1 - c((e.clientY - b.top) / b.height) * 2) * R.t).toFixed(1);
    if (path?.onPoint) { if (ph === 'down') { let best = 12; held.current = null; path.points.forEach((q, n) => { const d = Math.hypot((left(q.x) / 100) * b.width - (e.clientX - b.left), (top(q.y) / 100) * b.height - (e.clientY - b.top)); if (d < best) { best = d; held.current = n; } }); if (held.current !== null) path.onPoint(held.current, path.points[held.current].x, path.points[held.current].y); } else if (held.current !== null) path.onPoint(held.current, X, Y); if (ph === 'up') held.current = null; return; }
    set(X, Y, ph); };
  return <div className="xy" tabIndex={0} role="application" aria-label="Controle XY de Pan e Tilt. Use as setas." data-tip={tip} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); down.current = true; go(e, 'down'); }} onPointerMove={e => { if (down.current) go(e, 'move'); }} onPointerUp={e => { if (down.current) go(e, 'up'); down.current = false; }} onPointerCancel={() => { down.current = false; }}
    onKeyDown={e => { const k = e.shiftKey ? 10 : 1, m = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[e.key]; if (m) { e.preventDefault(); set((pan ?? 0) + m[0], (tilt ?? 0) + m[1], 'move'); } }}><i className="ax" /><i className="ay" />{path && <><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={path.points.map(q => `${left(q.x)},${top(q.y)}`).join(' ')} /></svg>{path.onPoint && path.points.map((q, i) => <em key={i} className={i === path.sel ? 'on' : i === 0 ? 'a' : i === path.points.length - 1 ? 'z' : ''} style={{ left: `${left(q.x)}%`, top: `${top(q.y)}%` }} />)}</>}{pan !== undefined && <b style={{ left: `${((pan / R.p + 1) / 2) * 100}%`, top: `${((1 - (tilt ?? 0) / R.t) / 2) * 100}%` }} />}<span>Pan {pan === undefined ? 'livre' : `${pan.toFixed(1)}°`}</span><span>Tilt {tilt === undefined ? 'livre' : `${tilt.toFixed(1)}°`}</span></div>;
}

import type { Fixture, Motion, MotionPoint, Profile, Values } from './types.ts';
import { aim } from './geometry.ts';
import { clampValues, colorValues } from './profiles.ts';

export const duration = (m: Motion) => (m.points.length ? m.points[m.points.length - 1].t - m.points[0].t : 0);
/** Suaviza tremor da mão com média ponderada; preserva início, fim e tempos. */
export function smoothPoints(pts: MotionPoint[], amount: number): MotionPoint[] {
  const w = Math.round(amount * 8);
  if (!w || pts.length < 3) return pts;
  return pts.map((p, i) => {
    const r = Math.min(w, i, pts.length - 1 - i); if (!r) return p;
    let x = 0, y = 0, s = 0;
    for (let k = -r; k <= r; k++) { const g = Math.exp(-(k * k) / (2 * (r / 2 + 0.5) ** 2)); x += pts[i + k].x * g; y += pts[i + k].y * g; s += g; }
    return { ...p, x: x / s, y: y / s };
  });
}
/** Remove pontos redundantes considerando posição, tempo e atributos. */
export function simplify(pts: MotionPoint[], eps: number): MotionPoint[] {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1]; let idx = 0, max = eps;
  for (let i = 1; i < pts.length - 1; i++) {
    const f = (pts[i].t - a.t) / (b.t - a.t || 1);
    let d = Math.hypot(pts[i].x - (a.x + (b.x - a.x) * f), pts[i].y - (a.y + (b.y - a.y) * f));
    for (const k in pts[i].v) d = Math.max(d, (Math.abs(pts[i].v[k] - ((a.v[k] ?? 0) + ((b.v[k] ?? 0) - (a.v[k] ?? 0)) * f)) / 100) * eps * 40);
    if (pts[i].color !== a.color && pts[i].color !== pts[i - 1].color) d = Infinity;
    if (d > max) { max = d; idx = i; }
  }
  return idx ? [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)] : [a, b];
}
export function sampleMotion(m: Motion, elapsed: number, pts = m.points): { p: MotionPoint; done: boolean } | null {
  if (!pts.length) return null;
  const t0 = pts[0].t, D = pts[pts.length - 1].t - t0;
  let t = elapsed * m.speed; const done = !m.loop && t >= D;
  t = D ? (m.loop ? t % D : Math.min(t, D)) : 0; if (m.reverse) t = D - t; t += t0;
  let i = 0, hi = pts.length - 1; while (i < hi - 1) { const mid = (i + hi) >> 1; if (pts[mid].t <= t) i = mid; else hi = mid; }
  const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)], f = b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 0;
  if (m.interp === 'hold') return { p: f >= 1 ? b : a, done };
  const mix = (k: 'x' | 'y') => {
    if (m.interp === 'linear') return a[k] + (b[k] - a[k]) * f;
    const p0 = pts[Math.max(0, i - 1)][k], p3 = pts[Math.min(pts.length - 1, i + 2)][k], p1 = a[k], p2 = b[k];
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3);
  };
  const v: Values = {}; for (const k of new Set([...Object.keys(a.v), ...Object.keys(b.v)])) v[k] = (a.v[k] ?? b.v[k]) + ((b.v[k] ?? a.v[k]) - (a.v[k] ?? b.v[k])) * f;
  return { p: { t, x: mix('x'), y: mix('y'), v, color: f >= 1 ? b.color : a.color }, done };
}
/** Converte um ponto da trajetória em valores do aparelho, só nos atributos liberados na gravação. */
export function motionValues(m: Motion, pt: MotionPoint, f: Fixture, p: Profile, prev?: Values): Values {
  let v: Values = { ...pt.v };
  if (m.space === 'pantilt') { v.PAN = pt.x; v.TILT = pt.y; }
  else { const a = aim(f, p, { x: pt.x, y: pt.y, z: m.targetHeight }, prev?.PAN !== undefined ? { pan: prev.PAN, tilt: prev.TILT } : undefined); if (a) { v.PAN = a.pan; v.TILT = a.tilt; } }
  if (pt.color && m.attrs.includes('COLOR')) v = { ...v, ...colorValues(p, pt.color)?.values };
  return clampValues(p, Object.fromEntries(Object.entries(v).filter(([k]) => m.attrs.includes(k) || (k.startsWith('COLOR') && m.attrs.includes('COLOR')))));
}

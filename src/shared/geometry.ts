import type { CalPoint, Calibration, Fixture, Profile, Vec3 } from './types.ts';
import { channelOf } from './profiles.ts';
/** Palco em metros: x = direita da plateia, y = fundo do palco, z = altura. Pan 0 aponta para a plateia (−y). */
const D = 180 / Math.PI;
export const NO_CAL: Calibration = { panOffset: 0, tiltOffset: 0, panInvert: false, tiltInvert: false, points: [] };
export const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

function ideal(f: Fixture, t: Vec3) {
  const dx = t.x - f.pos.x, dy = t.y - f.pos.y, dz = t.z - f.pos.z, h = Math.hypot(dx, dy);
  return { pan: h < 1e-6 ? 0 : wrap(Math.atan2(dx, -dy) * D - f.yaw), tilt: Math.atan2(h, f.mount === 'hang' ? -dz : dz) * D };
}
const apply = (c: Calibration, pan: number, tilt: number) => ({ pan: (c.panInvert ? -pan : pan) + c.panOffset, tilt: (c.tiltInvert ? -tilt : tilt) + c.tiltOffset });
const undo = (c: Calibration, pan: number, tilt: number) => ({ pan: (pan - c.panOffset) * (c.panInvert ? -1 : 1), tilt: (tilt - c.tiltOffset) * (c.tiltInvert ? -1 : 1) });

/** Todas as soluções mecânicas (giro direto e "flip"), dentro dos limites; escolhe a mais próxima da posição atual. */
export function aim(f: Fixture, p: Profile, t: Vec3, prev?: { pan: number; tilt: number }): { pan: number; tilt: number } | null {
  const pc = channelOf(p, 'PAN'), tc = channelOf(p, 'TILT');
  if (!pc || !tc) return null;
  const i = ideal(f, t), c = f.cal ?? NO_CAL, inR = (v: number, a: number, b: number) => v >= Math.min(a, b) - 1e-6 && v <= Math.max(a, b) + 1e-6;
  let best: { pan: number; tilt: number } | null = null, cost = Infinity;
  for (const s of [{ pan: i.pan, tilt: i.tilt }, { pan: i.pan + 180, tilt: -i.tilt }]) {
    const a = apply(c, s.pan, s.tilt);
    if (!inR(a.tilt, tc.from, tc.to)) continue;
    for (let k = -2; k <= 2; k++) {
      const pan = a.pan + k * 360;
      if (!inR(pan, pc.from, pc.to)) continue;
      const w = prev ? Math.abs(pan - prev.pan) + Math.abs(a.tilt - prev.tilt) : Math.abs(pan) + (s.tilt < 0 ? 0.5 : 0);
      if (w < cost) { cost = w; best = { pan, tilt: a.tilt }; }
    }
  }
  return best;
}
/** Direção mecânica em radianos: p gira em torno da vertical, t afasta da vertical. */
export function beamAngles(f: Fixture, pan: number, tilt: number) { const u = undo(f.cal ?? NO_CAL, pan, tilt); return { p: (u.pan + f.yaw) / D, t: u.tilt / D }; }
/** Ponto onde o facho toca o piso (ou o fim de um facho de 12 m). */
export function beamEnd(f: Fixture, pan: number, tilt: number, floor = 0): Vec3 {
  const { p: P, t: T } = beamAngles(f, pan, tilt);
  const d = { x: Math.sin(T) * Math.sin(P), y: -Math.sin(T) * Math.cos(P), z: f.mount === 'hang' ? -Math.cos(T) : Math.cos(T) };
  const L = d.z < -1e-3 ? Math.min(12, (floor - f.pos.z) / d.z) : 12;
  return { x: f.pos.x + d.x * L, y: f.pos.y + d.y * L, z: f.pos.z + d.z * L };
}
/** Ajusta inversões e deslocamentos a partir de leituras reais de Pan/Tilt; error = maior desvio restante em graus. */
export function calibrate(f: Fixture, points: CalPoint[]): Calibration {
  if (!points.length) return { ...NO_CAL, points: [] };
  let best: Calibration | null = null;
  for (const flip of [false, true]) for (const panInvert of [false, true]) for (const tiltInvert of [false, true]) {
    // Um ponto só não distingue inversões: mantém a montagem padrão.
    if (points.length === 1 && (flip || panInvert || tiltInvert)) continue;
    const raw = points.map(q => { const i = ideal(f, q), s = flip ? { pan: i.pan + 180, tilt: -i.tilt } : i; return { p: q.pan - (panInvert ? -s.pan : s.pan), t: q.tilt - (tiltInvert ? -s.tilt : s.tilt) }; });
    const panOffset = Math.atan2(raw.reduce((a, r) => a + Math.sin(r.p / D), 0), raw.reduce((a, r) => a + Math.cos(r.p / D), 0)) * D;
    const tiltOffset = raw.reduce((a, r) => a + r.t, 0) / raw.length;
    const error = Math.max(...raw.map(r => Math.max(Math.abs(wrap(r.p - panOffset)), Math.abs(r.t - tiltOffset))));
    if (!best || error < best.error! - 1e-4) best = { panOffset: +panOffset.toFixed(3), tiltOffset: +tiltOffset.toFixed(3), panInvert, tiltInvert, points, error: +error.toFixed(3) };
  }
  return best!;
}

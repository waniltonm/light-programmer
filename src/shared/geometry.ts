import type { CalPoint, Calibration, Fixture, Mount, Profile, Vec3 } from './types.ts';
import { channelOf } from './profiles.ts';
/** Palco em metros: x = direita da plateia, y = fundo do palco, z = altura. Pan 0 aponta para a plateia (−y). */
const D = 180 / Math.PI;
export const NO_CAL: Calibration = { panOffset: 0, tiltOffset: 0, panInvert: false, tiltInvert: false, points: [] };
export const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** Como a base está presa, em radianos: giro em torno da vertical e inclinação. Na parede, a base fica de pé. */
export const baseOf = (f: Fixture) => ({ yaw: f.yaw / D, lean: (((f.mount === 'wall' ? 90 : 0) + (f.lean ?? 0)) / D) * (f.mount === 'hang' ? -1 : 1) });
/** Inclinação de repouso de um refletor sem Pan e Tilt. */
export const restTilt = (f: Fixture) => f.tilt ?? (f.mount === 'wall' ? 0 : 30);
/** Direção no palco a partir de Pan e Tilt mecânicos, e o caminho inverso. */
function toStage(f: Fixture, pan: number, tilt: number): Vec3 {
  const { yaw, lean } = baseOf(f), x = Math.sin(tilt) * Math.sin(pan), a = -Math.sin(tilt) * Math.cos(pan), b = (f.mount === 'hang' ? -1 : 1) * Math.cos(tilt), y = a * Math.cos(lean) - b * Math.sin(lean), z = a * Math.sin(lean) + b * Math.cos(lean);
  return { x: x * Math.cos(yaw) - y * Math.sin(yaw), y: x * Math.sin(yaw) + y * Math.cos(yaw), z };
}
function ideal(f: Fixture, t: Vec3) {
  const { yaw, lean } = baseOf(f), dx = t.x - f.pos.x, dy = t.y - f.pos.y, dz = t.z - f.pos.z, x = dx * Math.cos(yaw) + dy * Math.sin(yaw), q = dy * Math.cos(yaw) - dx * Math.sin(yaw), y = q * Math.cos(lean) + dz * Math.sin(lean), z = dz * Math.cos(lean) - q * Math.sin(lean), h = Math.hypot(x, y);
  return { pan: h < 1e-6 ? 0 : wrap(Math.atan2(x, -y) * D), tilt: Math.atan2(h, f.mount === 'hang' ? -z : z) * D };
}
/** Para onde o aparelho aponta em repouso, em palavras. */
export function facing(f: Fixture, moving: boolean): string {
  const d = toStage(f, 0, moving ? 0 : restTilt(f) / D); if (Math.abs(d.z) > 0.75) return d.z > 0 ? 'o teto' : 'o chão';
  return Math.abs(d.x) > Math.abs(d.y) ? (d.x > 0 ? 'o lado direito' : 'o lado esquerdo') : d.y < 0 ? 'a plateia' : 'o fundo do palco';
}
/** Troca a montagem e põe o aparelho em uma altura que faz sentido para ela. Na parede, ele olha para dentro do palco. */
export function remount(f: Fixture, mount: Mount, stage: { width: number; depth: number; height: number }, base = 0.45): Fixture {
  if (f.mount === mount) return f; const z = f.pos.z, side = stage.width / 2 - Math.abs(f.pos.x) < stage.depth - f.pos.y;
  return { ...f, mount, lean: undefined, tilt: undefined, yaw: mount === 'wall' ? (side ? (f.pos.x < 0 ? 90 : -90) : 0) : f.mount === 'wall' ? 0 : f.yaw, pos: { ...f.pos, z: mount === 'floor' ? (z > 1.5 ? base : z) : mount === 'hang' ? (z < 1.5 ? stage.height : z) : z < 1 ? 2 : Math.min(z, 3) } };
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
/** Pan e Tilt mecânicos em radianos, já sem a calibração. */
export function beamAngles(f: Fixture, pan: number, tilt: number) { const u = undo(f.cal ?? NO_CAL, pan, tilt); return { p: u.pan / D, t: u.tilt / D }; }
/** Ponto onde o facho toca o piso ou o teto (ou o fim de um facho de 12 m). */
export function beamEnd(f: Fixture, pan: number, tilt: number, floor = 0, ceil = Infinity): Vec3 {
  const { p: P, t: T } = beamAngles(f, pan, tilt);
  const d = toStage(f, P, T);
  const L = d.z < -1e-3 ? Math.min(12, (floor - f.pos.z) / d.z) : d.z > 1e-3 && ceil > f.pos.z + 0.01 ? Math.min(12, (ceil - f.pos.z) / d.z) : 12;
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

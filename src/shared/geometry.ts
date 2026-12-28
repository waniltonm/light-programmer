import type { CalPoint, Calibration, Fixture, Mount, Profile, Vec3 } from './types.ts';
import { channelOf } from './profiles.ts';
/** Palco em metros: x = direita da plateia, y = fundo do palco, z = altura. Pan 0 aponta para a plateia (−y). Virar o aparelho para cima inverte o lado do Pan, como no Stage da mesa. */
const D = 180 / Math.PI;
export const NO_CAL: Calibration = { panOffset: 0, tiltOffset: 0, panInvert: false, tiltInvert: false, points: [] };
export const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** Como a base está presa, em radianos: giro em torno da vertical e inclinação. Na parede, a base fica de pé. */
export const baseOf = (f: Fixture) => ({ yaw: f.yaw / D, lean: (((f.mount === 'wall' ? 90 : 0) + (f.lean ?? 0)) / D) * (f.mount === 'hang' ? -1 : 1) });
/** Inclinação de repouso de um refletor sem Pan e Tilt. */
export const restTilt = (f: Fixture) => f.tilt ?? (f.mount === 'wall' ? 0 : 30);
/** Lado do Pan positivo visto da plateia: pendurado vai para a direita; no piso e na parede, para a esquerda. */
export const side = (f: Fixture) => (f.mount === 'hang' ? 1 : -1);
/** Direção no palco a partir de Pan e Tilt mecânicos, e o caminho inverso. */
function toStage(f: Fixture, pan: number, tilt: number): Vec3 {
  const { yaw, lean } = baseOf(f), x = side(f) * Math.sin(tilt) * Math.sin(pan), a = -Math.sin(tilt) * Math.cos(pan), b = (f.mount === 'hang' ? -1 : 1) * Math.cos(tilt), y = a * Math.cos(lean) - b * Math.sin(lean), z = a * Math.sin(lean) + b * Math.cos(lean);
  return { x: x * Math.cos(yaw) - y * Math.sin(yaw), y: x * Math.sin(yaw) + y * Math.cos(yaw), z };
}
function ideal(f: Fixture, t: Vec3) {
  const { yaw, lean } = baseOf(f), dx = t.x - f.pos.x, dy = t.y - f.pos.y, dz = t.z - f.pos.z, x = dx * Math.cos(yaw) + dy * Math.sin(yaw), q = dy * Math.cos(yaw) - dx * Math.sin(yaw), y = q * Math.cos(lean) + dz * Math.sin(lean), z = dz * Math.cos(lean) - q * Math.sin(lean), h = Math.hypot(x, y);
  return { pan: h < 1e-6 ? 0 : wrap(Math.atan2(side(f) * x, -y) * D), tilt: Math.atan2(h, f.mount === 'hang' ? -z : z) * D };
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

/** Calibrações do piso e da parede feitas antes da 1.9.3 usavam o Pan espelhado. Os pontos medidos valem, então a conta é refeita. */
const redone = new WeakMap<Calibration, Calibration>();
function calOf(f: Fixture): Calibration {
  const c = f.cal; if (!c) return NO_CAL; if (c.v || f.mount === 'hang' || !c.points.length) return c; let r = redone.get(c); if (!r) redone.set(c, (r = calibrate(f, c.points))); return r;
}

/** Rotação X, Y e Z no Stage da mesa que põe o aparelho na montagem do projeto. Medido no MA 3D 3.9.63: com rotação zero ele fica pendurado e Pan 0 aponta para o fundo; Z gira depois de X. */
const turn = (a: number) => { const w = +wrap(a).toFixed(3); return w === -180 ? 180 : w || 0; };
export type Hold = Pick<Fixture, 'mount' | 'yaw' | 'lean'>;
export function deskRot({ mount, yaw, lean = 0 }: Hold): Vec3 { return { x: turn(lean + (mount === 'hang' ? 0 : mount === 'floor' ? 180 : -90)), y: 0, z: turn(yaw + (mount === 'hang' ? 180 : 0)) }; }
/** Caminho inverso. Com rotação em Y não há montagem equivalente aqui. */
export function fromDeskRot(r: Vec3): Hold | null {
  if (Math.abs(wrap(r.y)) > 0.05) return null; const x = turn(r.x), mount: Mount = x > -45 && x < 135 ? 'hang' : x <= -45 && x > -135 ? 'wall' : 'floor', lean = turn(x - (mount === 'hang' ? 0 : mount === 'floor' ? 180 : -90));
  return { mount, yaw: turn(r.z - (mount === 'hang' ? 180 : 0)), lean: lean || undefined };
}
/** Ângulo entre duas rotações do Stage, em graus. Compara a posição final, e não os números: 180 e −180 são iguais. */
export function rotDiff(a: Vec3, b: Vec3): number {
  const m = ({ x, y, z }: Vec3) => { const [p, q, r] = [x / D, y / D, z / D], [a1, b1, a2, b2, a3, b3] = [Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q), Math.cos(r), Math.sin(r)]; return [a3 * a2, a3 * b2 * b1 - b3 * a1, a3 * b2 * a1 + b3 * b1, b3 * a2, b3 * b2 * b1 + a3 * a1, b3 * b2 * a1 - a3 * b1, -b2, a2 * b1, a2 * a1]; };
  const p = m(a), q = m(b), tr = p.reduce((s, v, i) => s + v * q[i], 0); return Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * D;
}
/** Quanto o aparelho do projeto difere do Stage: distância em metros e ângulo em graus. */
export const mountDiff = (f: Fixture, m: { pos: Vec3; rot: Vec3 }) => ({ far: Math.hypot(f.pos.x - m.pos.x, f.pos.y - m.pos.y, f.pos.z - m.pos.z), ang: rotDiff(deskRot(f), m.rot) });
export const mountOk = (d: { far: number; ang: number }) => d.far <= 0.05 && d.ang <= 1;

/** Todas as soluções mecânicas (giro direto e "flip"), dentro dos limites; escolhe a mais próxima da posição atual. */
export function aim(f: Fixture, p: Profile, t: Vec3, prev?: { pan: number; tilt: number }): { pan: number; tilt: number } | null {
  const pc = channelOf(p, 'PAN'), tc = channelOf(p, 'TILT');
  if (!pc || !tc) return null;
  const i = ideal(f, t), c = calOf(f), inR = (v: number, a: number, b: number) => v >= Math.min(a, b) - 1e-6 && v <= Math.max(a, b) + 1e-6;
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
export function beamAngles(f: Fixture, pan: number, tilt: number) { const u = undo(calOf(f), pan, tilt); return { p: u.pan / D, t: u.tilt / D }; }
/** Ponto onde o facho toca o piso ou o teto (ou o fim de um facho de 12 m). */
export function beamEnd(f: Fixture, pan: number, tilt: number, floor = 0, ceil = Infinity): Vec3 {
  const { p: P, t: T } = beamAngles(f, pan, tilt);
  const d = toStage(f, P, T);
  const L = d.z < -1e-3 ? Math.min(12, (floor - f.pos.z) / d.z) : d.z > 1e-3 && ceil > f.pos.z + 0.01 ? Math.min(12, (ceil - f.pos.z) / d.z) : 12;
  return { x: f.pos.x + d.x * L, y: f.pos.y + d.y * L, z: f.pos.z + d.z * L };
}
/** Ajusta inversões e deslocamentos a partir de leituras reais de Pan/Tilt; error = maior desvio restante em graus. */
export function calibrate(f: Fixture, points: CalPoint[]): Calibration {
  if (!points.length) return { ...NO_CAL, points: [], v: 2 };
  let best: Calibration | null = null;
  for (const flip of [false, true]) for (const panInvert of [false, true]) for (const tiltInvert of [false, true]) {
    // Um ponto só não distingue inversões: mantém a montagem padrão.
    if (points.length === 1 && (flip || panInvert || tiltInvert)) continue;
    const raw = points.map(q => { const i = ideal(f, q), s = flip ? { pan: i.pan + 180, tilt: -i.tilt } : i; return { p: q.pan - (panInvert ? -s.pan : s.pan), t: q.tilt - (tiltInvert ? -s.tilt : s.tilt) }; });
    const panOffset = Math.atan2(raw.reduce((a, r) => a + Math.sin(r.p / D), 0), raw.reduce((a, r) => a + Math.cos(r.p / D), 0)) * D;
    const tiltOffset = raw.reduce((a, r) => a + r.t, 0) / raw.length;
    const error = Math.max(...raw.map(r => Math.max(Math.abs(wrap(r.p - panOffset)), Math.abs(r.t - tiltOffset))));
    if (!best || error < best.error! - 1e-4) best = { panOffset: +panOffset.toFixed(3), tiltOffset: +tiltOffset.toFixed(3), panInvert, tiltInvert, points, error: +error.toFixed(3), v: 2 };
  }
  return best!;
}

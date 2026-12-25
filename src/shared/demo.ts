import type { Fixture, Project, Prop } from './types.ts';
import { now, uid } from './types.ts';
import { BUILTIN_PROFILES, colorValues } from './profiles.ts';
import { aim } from './geometry.ts';
const prop = (type: string, name: string, x: number, y: number, params: Record<string, number>, yaw = 0): Prop => ({ id: uid('prop'), name, type, pos: { x, y, z: 0 }, yaw, params });
/** Projeto de exemplo para explorar o programa sem cadastrar nada. */
export function demoProject(p: Project): Project {
  const mk = (n: number, pid: string, fid: number, name: string, uni: number, foot: number, y: number, z: number, span: number): Fixture[] => Array.from({ length: n }, (_, i) => ({ id: uid('fx'), fid: fid + i, name: `${name} ${i + 1}`, profileId: pid, universe: uni, address: 1 + i * foot, pos: { x: +(-span / 2 + (span * i) / (n - 1)).toFixed(2), y, z }, yaw: 0, mount: 'hang' as const }));
  const beams = mk(6, 'gen-beam', 1, 'Beam', 1, 16, 6, 5.5, 9), wash = mk(4, 'gen-wash', 11, 'Wash', 2, 14, 2, 5.5, 8), par = mk(4, 'gen-par', 21, 'PAR', 3, 8, 7.5, 3, 10);
  const G = (maId: number, name: string, color: string, f: Fixture[]) => ({ id: uid('grp'), maId, name, color, fixtureIds: f.map(x => x.id) });
  const g1 = G(101, 'Beams', '#ffb020', beams), g2 = G(102, 'Wash', '#38c6d9', wash), g3 = G(103, 'PAR fundo', '#e8618c', par), at = now();
  const prof = (f: Fixture) => BUILTIN_PROFILES.find(x => x.id === f.profileId)!;
  const pos = (maId: number, name: string, f: Fixture[], x: number, y: number, z: number, g: string) => ({ id: uid('pre'), maId, name, category: 'position' as const, groupId: g, createdAt: at, updatedAt: at, perFixture: Object.fromEntries(f.map(q => { const a = aim(q, prof(q), { x, y, z })!; return [q.id, { PAN: +a.pan.toFixed(2), TILT: +a.tilt.toFixed(2) }]; })) });
  const col = (maId: number, name: string, hex: string, f: Fixture[], g: string) => ({ id: uid('pre'), maId, name, category: 'color' as const, color: hex, groupId: g, createdAt: at, updatedAt: at, perFixture: Object.fromEntries(f.map(q => [q.id, colorValues(prof(q), hex)!.values])) });
  const full = { id: uid('pre'), maId: 101, name: 'Dimmer 100', category: 'dimmer' as const, groupId: g1.id, createdAt: at, updatedAt: at, perFixture: Object.fromEntries([...beams, ...wash, ...par].map(q => [q.id, { DIM: 100 }])) };
  const presets = [full, pos(101, 'Centro do palco', [...beams, ...wash], 0, 2.5, 1.6, g1.id), pos(102, 'Plateia', beams, 0, -6, 2, g1.id), col(101, 'Azul', '#1546ff', [...beams, ...wash, ...par], g1.id), col(102, 'Vermelho', '#ff1a1a', [...beams, ...wash, ...par], g2.id)];
  const fx = { groupId: g1.id, bpm: 20, sizePan: 25, sizeTilt: 18, centerPan: 0, centerTilt: 25, phase: 180, distribution: 'offset' as const, reverse: false, cycles: 1, low: 0, high: 100, colors: ['#1546ff', '#ff1a1a', '#ffffff'], gobos: [0, 1, 2] };
  const circle = { ...fx, id: uid('efx'), maId: 101, name: 'Círculo lento', kind: 'circle' as const }, chase = { ...fx, id: uid('efx'), maId: 120, name: 'Chase de dimmer', kind: 'dimchase' as const, distribution: 'offset' as const, bpm: 40 };
  return {
    ...p, fixtures: [...beams, ...wash, ...par], groups: [g1, g2, g3], presets, effects: [circle, chase],
    targets: [{ id: uid('tgt'), name: 'Personagem', color: '#ffb020', pos: { x: 0, y: 3, z: 1.6 }, fixtureIds: beams.map(f => f.id), smooth: 0.4, delay: 0, maxSpeed: 180, spread: 0, offset: { x: 0, y: 0, z: 0 } }],
    macros: [{ id: uid('mac'), maId: 101, name: 'Abertura rápida', steps: [{ id: uid('st'), kind: 'group', ref: g1.id }, { id: uid('st'), kind: 'preset', ref: presets[1].id }, { id: uid('st'), kind: 'preset', ref: presets[3].id }, { id: uid('st'), kind: 'wait', seconds: 2 }, { id: uid('st'), kind: 'effect', ref: circle.id }] }],
    scenes: [{ id: uid('scn'), maId: 101, name: 'Abertura', category: 'Abertura', executor: '', cues: [
      { id: uid('cue'), name: 'Palco azul', fade: 3, delay: 0, trig: 'go', trigTime: 0, items: [{ id: uid('it'), groupId: g1.id, kind: 'preset', refId: full.id }, { id: uid('it'), groupId: g1.id, kind: 'preset', refId: presets[1].id }, { id: uid('it'), groupId: g2.id, kind: 'preset', refId: presets[3].id }] },
      { id: uid('cue'), name: 'Movimento', fade: 1, delay: 0, trig: 'go', trigTime: 0, items: [{ id: uid('it'), groupId: g1.id, kind: 'effect', refId: circle.id }] }] }],
    props: [
      prop('trave', 'Trave da frente', 0, 2, { sec: 0.3, w: 11, h: 6.22 }), prop('trave', 'Trave do meio', 0, 6, { sec: 0.3, w: 11, h: 6.25 }), prop('trave', 'Trave do fundo', 0, 7.5, { sec: 0.3, w: 11.8, h: 3.54 }),
      prop('led', 'Painel de LED', 0, 7.9, { w: 5, h: 2.5, y: 0.5 }), prop('bateria', 'Bateria', 0, 5.6, {}), prop('cantor', 'Cantor', 0, 2.6, {}), prop('teclado', 'Teclado', -3, 4.6, {}), prop('monitor', 'Monitor', 0, 1.2, {}, 180),
      prop('pastack', 'PA esquerdo', -7, 0.4, {}), prop('pastack', 'PA direito', 7, 0.4, {}), prop('grade', 'Grade', 0, -1.2, {}),
    ],
  };
}

import { test } from 'node:test'; import assert from 'node:assert/strict';
import { demo } from './demo.ts';
import { BUILTIN_PROFILES as P, capabilities, colorValues, nextPatch, shapeOf, toDmx, validatePatch, validateProfile } from '../src/shared/profiles.ts';
import { aim, beamEnd, calibrate, facing, NO_CAL, remount } from '../src/shared/geometry.ts';
import { FX, loopMs, sampleFx, isNative } from '../src/shared/fx.ts';
import { duration, sampleMotion, simplify, smoothPoints } from '../src/shared/motion.ts';
import { LayerStack } from '../src/shared/layers.ts';
import { effectBlock, macroLines, motionBlock, objectExists, parseError, parseList, PROMPT, releaseLines, validateCommand, valueLines } from '../src/shared/ma.ts';
import { buildPackage, EVERYTHING } from '../src/shared/exporter.ts';
import type { Fixture, FxKind, Motion } from '../src/shared/types.ts';
const beam = P[0], ctx = () => ({ project: demo(), profiles: P });
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('perfis embutidos são válidos e respeitam recursos reais', () => {
  for (const p of P) assert.deepEqual(validateProfile(p), [], p.model);
  assert.ok(capabilities(beam).has('colorwheel')); assert.ok(!capabilities(beam).has('cmy'));
  assert.deepEqual(Object.keys(colorValues(beam, '#ff1a1a')!.values), ['COLOR1']); assert.equal(colorValues(P[4], '#ff0000'), null);
  assert.deepEqual(toDmx(beam.channels.find(c => c.attr === 'PAN')!, 270), { coarse: 255, fine: 255 });
});
test('patch detecta IDs e endereços repetidos', () => {
  const f = demo().fixtures; assert.deepEqual(validatePatch(f, P), []);
  assert.equal(validatePatch([f[0], { ...f[1], fid: f[0].fid, address: 5 }], P).length, 2);
});
test('mira: o facho calculado chega ao alvo em qualquer montagem', () => {
  for (const mount of ['hang', 'floor'] as const) for (const yaw of [0, 45, -120, 180]) for (const [x, y, z] of [[0, 0, 0], [3, 7, 0], [-4, 2, 0], [1, 5.9, 0]]) {
    const f: Fixture = { id: 'a', fid: 1, name: 'a', profileId: beam.id, universe: 1, address: 1, pos: { x: 1, y: 6, z: mount === 'hang' ? 6 : 0.3 }, yaw, mount };
    const t = mount === 'hang' ? { x, y, z } : { x, y, z: 4 }, a = aim(f, beam, t)!; assert.ok(a);
    const e = beamEnd(f, a.pan, a.tilt), L = Math.hypot(e.x - f.pos.x, e.y - f.pos.y, e.z - f.pos.z), d = Math.hypot(t.x - f.pos.x, t.y - f.pos.y, t.z - f.pos.z);
    for (const k of ['x', 'y', 'z'] as const) near(f.pos[k] + ((e[k] - f.pos[k]) * d) / L, t[k], 1e-6);
  }
});
test('mira: base na parede ou inclinada, inclusive com calibração, volta ao mesmo ponto', () => {
  const cal = { ...NO_CAL, panOffset: 7, tiltOffset: -4 };
  for (const mount of ['hang', 'floor', 'wall'] as const) for (const lean of [0, 30, 90, -75, 180]) for (const yaw of [0, 90, -135]) for (const [pan, tilt] of [[20, 40], [-100, 80], [170, 15]]) for (const c of [undefined, cal]) {
    const f: Fixture = { id: 'a', fid: 1, name: 'a', profileId: beam.id, universe: 1, address: 1, pos: { x: 1, y: 4, z: 50 }, yaw, mount, lean, cal: c }, t = beamEnd(f, pan, tilt), a = aim(f, beam, t)!; assert.ok(a);
    const e = beamEnd(f, a.pan, a.tilt); for (const k of ['x', 'y', 'z'] as const) near(e[k], t[k], 1e-6);
  }
});
test('montagem: cada posição aponta para o lado esperado', () => {
  const f: Fixture = { id: 'a', fid: 1, name: 'a', profileId: beam.id, universe: 1, address: 1, pos: { x: 0, y: 7.5, z: 6 }, yaw: 0, mount: 'hang' }, stage = { width: 12, depth: 8, height: 6 };
  assert.equal(facing(f, true), 'o chão'); const floor = remount(f, 'floor', stage), wall = remount(f, 'wall', stage), left = remount({ ...f, pos: { x: -6, y: 4, z: 6 } }, 'wall', stage);
  assert.equal(facing(floor, true), 'o teto'); assert.equal(facing(floor, false), 'o teto'); assert.ok(floor.pos.z < 1); assert.equal(facing(wall, true), 'a plateia'); assert.equal(facing(left, true), 'o lado direito');
  for (const m of ['hang', 'floor'] as const) { const g = { ...f, mount: m, lean: 90 }; assert.equal(facing(g, true), 'a plateia'); assert.equal(facing({ ...g, lean: -90 }, true), 'o fundo do palco'); assert.equal(facing({ ...g, yaw: 180 }, true), 'o fundo do palco'); }
  near(beamEnd({ ...floor, pos: { x: 0, y: 4, z: 0.4 } }, 0, 0, 0, 6).z, 6, 1e-9);
});
test('mira contínua não dá salto de 360° ao cruzar atrás do aparelho', () => {
  const f: Fixture = { id: 'a', fid: 1, name: 'a', profileId: beam.id, universe: 1, address: 1, pos: { x: 0, y: 4, z: 6 }, yaw: 0, mount: 'hang' }; let prev = aim(f, beam, { x: 2, y: 7, z: 0 })!;
  for (let x = 2; x >= -2; x -= 0.1) { const a = aim(f, beam, { x, y: 7, z: 0 }, prev)!; assert.ok(Math.abs(a.pan - prev.pan) < 10); prev = a; }
});
test('calibração recupera inversão e deslocamento', () => {
  const cal = { ...NO_CAL, panOffset: 12, tiltOffset: -3, panInvert: true }, f: Fixture = { id: 'a', fid: 1, name: 'a', profileId: beam.id, universe: 1, address: 1, pos: { x: 1, y: 5, z: 6 }, yaw: 0, mount: 'hang' };
  const pts = [{ x: 0, y: 0, z: 0 }, { x: 4, y: 2, z: 0 }, { x: -4, y: 3, z: 0 }].map(t => ({ ...t, ...aim({ ...f, cal }, beam, t)! })), r = calibrate(f, pts);
  assert.ok(r.error! < 0.01, String(r.error)); const t = { x: 2, y: 1, z: 0 }, a = aim({ ...f, cal: r }, beam, t)!, e = beamEnd({ ...f, cal }, a.pan, a.tilt); near(e.x, 2, 0.02); near(e.y, 1, 0.02);
});
test('efeitos: 35 tipos, dentro dos limites, contínuos e sem salto na repetição', () => {
  assert.equal(Object.keys(FX).length, 35);
  for (const kind of Object.keys(FX) as FxKind[]) for (const distribution of ['sync', 'offset', 'sequence', 'symmetric', 'inverted'] as const) {
    const e = { ...demo().effects[0], kind, distribution }, L = loopMs(e);
    for (let i = 0; i < 6; i++) {
      for (let t = 0; t < L; t += L / 97) { const v = sampleFx(e, beam, i, 6, t); if (v.PAN !== undefined) assert.ok(Math.abs(v.PAN) <= 270 && Math.abs(v.TILT) <= 135); }
      const a = sampleFx(e, beam, i, 6, 1), b = sampleFx(e, beam, i, 6, L + 1); for (const k in a) near(a[k], b[k], 0.01);
      if (FX[kind].group === 'Movimento') for (let t = 0; t < L; t += 5) { const u = sampleFx(e, beam, i, 6, t), w = sampleFx(e, beam, i, 6, t + 5); assert.ok(Math.abs(u.PAN - w.PAN) + Math.abs(u.TILT - w.TILT) < 4, `${kind}/${distribution} saltou`); }
    }
  }
});
test('trajetória: suavização, simplificação e reprodução', () => {
  const points = Array.from({ length: 101 }, (_, i) => ({ t: 500 + i * 20, x: i / 10, y: 0, v: { DIM: i } })), s = simplify(points, 0.01); assert.equal(s.length, 2);
  assert.deepEqual(smoothPoints(points, 1)[0], points[0]);
  const m: Motion = { id: 'm', maId: 5, name: 'x', space: 'pantilt', fixtureIds: [], points: s, speed: 2, smooth: 0, interp: 'linear', loop: false, reverse: false, attrs: ['PAN', 'TILT', 'DIM'], targetHeight: 1.6, stepMs: 100 };
  assert.equal(duration(m), 2000); near(sampleMotion(m, 500)!.p.x, 5); near(sampleMotion(m, 500)!.p.v.DIM, 50); near(sampleMotion({ ...m, reverse: true }, 0)!.p.x, 10);
  assert.ok(sampleMotion(m, 1000)!.done); assert.ok(!sampleMotion({ ...m, loop: true }, 5000)!.done);
  const p = demo(), b = motionBlock({ project: p, profiles: P }, { ...m, fixtureIds: [p.fixtures[0].id], attrs: ['PAN', 'TILT'] }); assert.ok(b.lines.length); assert.ok(!b.lines.some(l => l.includes('"DIM"')));
});
test('camadas: tracking só controla Pan/Tilt e a liberação volta à base', () => {
  const s = new LayerStack(); s.set('prog', 'Programador', 1, 'a', { PAN: 1, DIM: 50 }); s.set('trk', 'Tracking', 5, 'a', { PAN: 9, TILT: 9 });
  assert.deepEqual(s.resolve('a'), { PAN: 9, DIM: 50, TILT: 9 }); assert.deepEqual(s.conflicts(), [{ fixtureId: 'a', attr: 'PAN', winner: 'Tracking', loser: 'Programador' }]);
  assert.deepEqual(s.release('trk'), { a: ['TILT'] }); assert.deepEqual(s.resolve('a'), { PAN: 1, DIM: 50 });
});
test('comandos: agrupamento, liberação e validação', () => {
  assert.deepEqual(valueLines([{ fid: 2, values: { DIM: 50 } }, { fid: 1, values: { DIM: 50 } }]), ['Fixture 1 + 2; Attribute "DIM" At 50']);
  assert.deepEqual(releaseLines([{ fid: 1, attrs: ['PAN', 'TILT'] }]), ['ClearSelection', 'SelFix Fixture 1', 'Off Attribute "PAN"', 'Off Attribute "TILT"', 'ClearSelection']);
  assert.ok(validateCommand('Delete Group 1').critical); assert.ok(validateCommand('Go Executor 1; Delete Cue 1').critical); assert.ok(validateCommand('Xyz 1').error); assert.ok(validateCommand('Label Group 1 "x').error); assert.equal(validateCommand('Label Group 1 "a;b"').error, undefined);
  assert.equal(parseError('\x1b[31mError #14: OBJECT DOES NOT EXIST\x1b[0m\r\n[Channel]>'), '#14: OBJECT DOES NOT EXIST'); assert.ok(PROMPT.test('Executing : x\n[Channel]>')); assert.ok(PROMPT.test('ok\nMacros/Global 1>'));
});
test('efeito nativo usa linhas por atributo; os demais viram cues', () => {
  const c = ctx(), b = effectBlock(c, c.project.effects[0]); assert.ok(isNative(c.project.effects[0])); assert.equal(b.ref, 'Effect 1.101'); assert.ok(b.lines.indexOf('Store Effect 1.101 /nc') === 1, 'o efeito existe antes da primeira linha');
  assert.ok(b.lines.includes('Assign Form 8 Effect 1.101.1') && b.lines.includes('Assign Form 9 Effect 1.101.2'));
  const d = effectBlock(c, c.project.effects[1]); assert.equal(d.ref, 'Sequence 120'); assert.equal(d.lines.filter(l => /^Store Cue/.test(l)).length, 6); assert.ok(d.lines.some(l => /^Assign Cue 1 Sequence 120 \/trig="time"/.test(l)) && !d.lines.some(l => l.includes('Goto')), 'repete por tempo: Goto pula o último passo e pode religar depois do Off');
});
test('pacote do projeto de exemplo é íntegro', () => {
  const k = buildPackage(ctx(), EVERYTHING, '2026-01-01T00:00:00.000Z', '1.0.0'); assert.deepEqual(k.issues, []); assert.ok(k.ok);
  for (const b of k.blocks) for (const l of b.lines) assert.equal(validateCommand(l).error, undefined, l);
  const m = JSON.parse(k.files['Manifest.json']); assert.equal(m.validatedOnConsole, false); assert.equal(m.files.length, Object.keys(k.files).length);
});
test('pacote acusa número repetido, dependência ausente e nomes perigosos', () => {
  const c = ctx(); c.project.scenes[0].maId = 120; c.project.groups[0].name = 'A "x"; Delete Group 1 <&>'; const k = buildPackage(c, EVERYTHING, '2026-01-01T00:00:00Z', '1'); assert.ok(!k.ok); assert.ok(k.issues.some(i => /Sequence 120 também/.test(i.text)));
  const lua = Object.entries(k.files).find(([f]) => f.endsWith('.lua'))![1]; assert.ok(!lua.includes('"; Delete'));
  assert.ok(buildPackage(ctx(), { ...EVERYTHING, groups: false }, '2026-01-01T00:00:00Z', '1').issues.some(i => /Depende de Group 101/.test(i.text)));
  const mm = macroLines(ctx(), { id: 'x', maId: 1, name: 'x', steps: [{ id: '1', kind: 'if', text: '$a==1' }] }); assert.equal(mm.errors.length, 1);
});
test('biblioteca do 3D: patch sugerido não repete IDs nem endereços', () => {
  const p = demo(), spot = P.find(x => x.id === 'gen-spot')!, n = nextPatch(p.fixtures, P, spot, 60), all = [...p.fixtures, ...n.map((a, i) => ({ ...p.fixtures[0], id: `n${i}`, name: `n${i}`, profileId: spot.id, ...a }))];
  assert.deepEqual(validatePatch(all, P), []); assert.ok(new Set(n.map(a => a.universe)).size > 1);
  assert.equal(shapeOf(spot), 'movspot'); assert.equal(shapeOf({ ...spot, shape: undefined, category: 'Wash' }), 'movwash'); assert.equal(shapeOf(undefined), 'par');
});
test('respostas reais do onPC 3.9.63.11 são entendidas', () => {
  assert.equal(parseError('Executing : \x1b[32mLogin\x1b[37m "x" ""\n\r\x1b[31mError : Login "x" ""\x1b[37m\n\rError #72: COMMAND NOT EXECUTED\n\r\r [Channel]>\x1b[K'), '#72: COMMAND NOT EXECUTED');
  assert.equal(objectExists('Executing : List Group 9001\n\rWARNING, NO OBJECTS FOUND FOR LIST\n\r\r [Channel]>'), false); assert.equal(parseError("Logged in as User 'x'\n\r\r [Channel]>"), null);
  assert.deepEqual(parseList('Executing : List Effect\n          No.  Name                Info  \nEffect  1 1    BMP Rainbow Hue            (1)\nEffect 24 24   P/T Circle                 (2)\n [Channel]>').map(x => [x.no, x.name]), [['1', 'BMP Rainbow Hue'], ['24', 'P/T Circle']]);
  assert.deepEqual(parseList('Fixture  1 GS15LRV6 1   1      -      3 Giotto Spot 1500 LRV 16 bit   1.001  No').map(x => [x.no, x.name]), [['1', 'GS15LRV6 1']]);
});
test('patch, Grand Master e DMX lidos da mesa', async () => {
  const { parsePatch, parseMaster } = await import('../src/shared/ma.ts'), { fromDmx, toDmx } = await import('../src/shared/profiles.ts');
  { const { parseMount } = await import('../src/shared/ma.ts'); assert.deepEqual(parseMount('  FixId  ChaId\nSubFixture 8 8  -  GS15LRV6 8  3 Giotto Spot 1500 LRV 16 bit  1.225  On  Off  On  Off  Off  0.00  5.50  Off  No  255 255 255  0.30  -3.46  0.96  180.00  0.00  -90.00  No  (30)'), { pos: { x: 0.3, y: -3.46, z: 0.96 }, rot: { x: 180, y: 0, z: -90 }, panInvert: false, tiltInvert: true, panOffset: 0, tiltOffset: 5.5 }); assert.equal(parseMount('Error #14'), null); }
  const p = parsePatch('  Name  FixId  ChaId  FixtureType  Patch\nFixture  1 GS15LRV6 1  1  -  3 Giotto Spot 1500 LRV 16 bit  1.001  No  0.00  0.00  (1)\nFixture 10 X  10  -  3 Giotto  2.289  No  0.00\nFixture 11 Y  11  -  3 Giotto  -  No  0.00');
  assert.deepEqual(p, [{ fid: 1, name: 'GS15LRV6', type: 'Giotto Spot 1500 LRV 16 bit', universe: 1, address: 1 }, { fid: 10, name: 'X', type: 'Giotto', universe: 2, address: 289 }]); assert.equal(parseMaster('SpecialMaster 2.1 Grand  77.65%\nSpecialMaster 2.2 Program Time  0.00%'), 77.65); assert.equal(parseMaster('nada'), null); assert.deepEqual(parsePatch('WARNING, NO OBJECTS FOUND FOR LIST'), []);
  const pan = { attr: 'PAN', name: 'Pan', coarse: 1, fine: 2, from: -265, to: 265, def: 0 }, cy = { attr: 'COLORRGB1', name: 'C', coarse: 3, from: 100, to: 0, def: 100 };
  const d = toDmx(pan, 53.4); assert.ok(Math.abs(fromDmx(pan, d.coarse, d.fine) - 53.4) < 0.01); assert.equal(fromDmx(cy, 0), 100); assert.equal(fromDmx(cy, 255), 0);
});
test('aparece quem mexeu por último em cada atributo', async () => {
  const { Sync, HOLD } = await import('../src/shared/sync.ts'), s = new Sync(), mine = { PAN: 10, DIM: 50 }; s.reset([['a', mine]]); s.remote('a', { PAN: 1, TILT: 2, DIM: 3 }, 1000);
  assert.deepEqual(s.pick('a', { PAN: 1, TILT: 2, DIM: 3 }, mine, 1001, false), { PAN: 1, TILT: 2, DIM: 3 }); // valor antigo daqui não cobre a mesa
  s.local('a', { PAN: 20, DIM: 50 }, 2000); assert.equal(s.pick('a', { PAN: 1 }, { PAN: 20, DIM: 50 }, 9000, false).PAN, 20); // mexi aqui
  s.remote('a', { PAN: 5, TILT: 2, DIM: 3 }, 3000); assert.equal(s.pick('a', { PAN: 5 }, { PAN: 20 }, 9000, false).PAN, 5); // mexeram lá
  s.touch('a', ['PAN'], 4000); assert.equal(s.pick('a', { PAN: 5 }, { PAN: 20 }, 4000 + HOLD - 1, true).PAN, 20); assert.equal(s.pick('a', { PAN: 5 }, { PAN: 20 }, 4000 + HOLD, true).PAN, 5); // enviando, vale a saída da mesa
  assert.equal(s.pick('a', {}, { ZOOM: 9 }, 99999, true).ZOOM, 9);
});
test('todos os efeitos viram passos na mesa', () => {
  const c = ctx(), base = c.project.effects[0];
  for (const kind of Object.keys(FX) as FxKind[]) for (const distribution of ['sync', 'symmetric', 'inverted'] as const) {
    const b = effectBlock(c, { ...base, kind, distribution, low: 0, high: 100, colors: ['#ff0000', '#0000ff'], gobos: [0, 1] }), cues = b.lines.filter(l => /^Store Cue/.test(l)).length; if (b.ref.startsWith('Effect')) continue; if (kind === 'zoompulse' && !b.lines.length) { assert.match(b.warnings.join(), /Nenhum aparelho/); continue; }
    assert.ok(cues >= 1 && cues <= 64, `${kind}/${distribution}: ${cues} cues`); assert.ok(b.lines.some(l => /Attribute "/.test(l)), kind); assert.ok(!b.lines.join().includes('NaN'), kind);
  }
  const dim = (kind: FxKind, n: number, c: number) => Array.from({ length: n }, (_, i) => Math.round(sampleFx({ ...base, kind, distribution: 'offset', low: 0, high: 100, bpm: 60, reverse: false }, beam, i, n, c * 1000 + 1).DIM));
  assert.deepEqual(dim('altern', 4, 0), [100, 0, 100, 0]); assert.deepEqual(dim('altern', 4, 0.5), [0, 100, 0, 100]); assert.deepEqual(dim('fill', 4, 0.25), [100, 100, 100, 0]); assert.deepEqual(dim('fill', 4, 0.5), [0, 100, 100, 100]); assert.deepEqual(dim('centerout', 4, 0), [0, 100, 100, 0]); assert.deepEqual(dim('centerout', 4, 0.5), [100, 0, 0, 100]);
  const k = dim('comet', 6, 0.5); assert.ok(k[3] > k[2] && k[2] > k[1] && k[4] === 0, String(k));
});
test('nome do objeto na lista da mesa', async () => {
  const { nameIn } = await import('../src/shared/ma.ts');
  assert.equal(nameIn('Executing : List Effect 1.9001\n        No.  Name  Info\nEffect 9001 9001  LPT circle  (2)\n [Channel]>', 'Effect 1.9001'), 'LPT circle');
  assert.equal(nameIn('Sequ 9002 9002  LPT star  On  On  Off', 'Sequence 9002'), 'LPT star'); assert.equal(nameIn('Group 9001 9001  LPT Todos', 'Group 9001'), 'LPT Todos'); assert.equal(nameIn('Position 2.9301 2.9301  LPV Cruzado no centro  Normal', 'Preset 2.9301'), 'LPV Cruzado no centro');
  assert.equal(nameIn('Sequ 19002 19002  Outro  On', 'Sequence 9002'), ''); assert.equal(nameIn('WARNING, NO OBJECTS FOUND FOR LIST', 'Sequence 9002'), '');
});
test('trajetória: edição', async () => {
  const { closePath, cut, insertPoint, nudge, reshape, trimIdle } = await import('../src/shared/motion.ts');
  const m: Motion = { id: 'm', maId: 5, name: 'x', space: 'stage', fixtureIds: [], points: [0, 1, 2, 3, 4].map(i => ({ t: 100 + i * 1000, x: i, y: 0, v: {} })), speed: 2, smooth: 0, interp: 'linear', loop: true, reverse: false, attrs: ['PAN', 'TILT'], targetHeight: 1.6, stepMs: 100 }, ord = (q: { t: number }[]) => q.every((x, i) => !i || x.t > q[i - 1].t);
  const a = cut(m, 1500, 'before'), b = cut(m, 1500, 'after'); near(a[0].x, 1.5); near(b.at(-1)!.x, 1.5); assert.equal(a.length, 4); assert.equal(b.length, 3); assert.ok(ord(a) && ord(b)); assert.equal(cut(m, 0, 'after'), m.points); assert.equal(cut(m, 4000, 'before'), m.points);
  const idle = [{ t: 0, x: 0, y: 0, v: {} }, { t: 900, x: 0, y: 0, v: {} }, { t: 1000, x: 2, y: 0, v: {} }, { t: 1100, x: 3, y: 0, v: {} }, { t: 5000, x: 3, y: 0, v: {} }], tr = trimIdle(idle, 0.1); assert.deepEqual(tr.map(q => q.t), [900, 1000, 1100]);
  const n = nudge(m.points, 2, 2, 1, 1); near(n[2].y, 1); near(n[1].y, 0.5); near(n[3].y, 0.5); assert.equal(n[0], m.points[0]); assert.equal(nudge(m.points, 2, 2, 1)[1], m.points[1]);
  assert.deepEqual(reshape(m.points, -1, 1).map(q => q.x), [4, 3, 2, 1, 0]); near(reshape(m.points, 0.5)[0].x, 1);
  const i = insertPoint(m, 1); assert.equal(i.length, 6); near(i[2].x, 1.5); assert.ok(ord(i)); assert.equal(insertPoint(m, 4).length, 6);
  const c = closePath(m.points); assert.equal(c.length, 6); near(c.at(-1)!.x, 0); assert.ok(ord(c)); assert.equal(closePath(c), c); const j = nudge(c, 0, 1, 1); near(j[0].x, 1); near(j.at(-1)!.x, 1); near(j[1].x, 1); assert.ok(near(j[2].x, 2) === undefined);
});
test('movimento sem aparelhos explica o motivo', () => {
  const m: Motion = { id: 'm', maId: 5, name: 'x', space: 'stage', fixtureIds: ['excluido'], points: [{ t: 0, x: 0, y: 0, v: {} }, { t: 1000, x: 1, y: 1, v: {} }], speed: 1, smooth: 0, interp: 'linear', loop: false, reverse: false, attrs: ['PAN', 'TILT'], targetHeight: 1.6, stepMs: 200 }, p = demo();
  const b = motionBlock({ project: p, profiles: P }, m); assert.equal(b.lines.length, 0); assert.match(b.warnings[0], /foram excluídos/);
});
test('o facho segue o desenho na altura escolhida', async () => {
  const { motionValues } = await import('../src/shared/motion.ts'), { beamEnd } = await import('../src/shared/geometry.ts');
  const p = demo(), f = p.fixtures[0], pr = P.find(x => x.id === f.profileId)!, m: Motion = { id: 'm', maId: 5, name: 'x', space: 'stage', fixtureIds: [f.id], points: [], speed: 1, smooth: 0, interp: 'linear', loop: false, reverse: false, attrs: ['PAN', 'TILT'], targetHeight: 0, stepMs: 200 };
  for (const targetHeight of [0, 1.6]) for (const [x, y] of [[-3, 1], [0, 3], [4, 2], [5, 7]]) { const v = motionValues({ ...m, targetHeight }, { t: 0, x, y, v: {} }, f, pr), e = beamEnd(f, v.PAN, v.TILT, targetHeight); near(e.x, x, 0.05); near(e.y, y, 0.05); }
});
test('movimento segura efeitos da mesa e repete sem pausa', () => {
  const p = demo(), points = Array.from({ length: 21 }, (_, i) => ({ t: i * 200, x: Math.sin((i / 20) * 2 * Math.PI), y: 3 + Math.cos((i / 20) * 2 * Math.PI), v: {} })), m: Motion = { id: 'm', maId: 5, name: 'x', space: 'stage', fixtureIds: p.fixtures.slice(0, 3).map(f => f.id), points, speed: 1, smooth: 0, interp: 'linear', loop: true, reverse: false, attrs: ['PAN', 'TILT'], targetHeight: 0, stepMs: 200 }, cues = (x: Motion) => motionBlock({ project: p, profiles: P }, x).lines;
  const a = cues(m), k = a.findIndex(l => /; Stomp$/.test(l)); assert.equal(a.filter(l => /Stomp/.test(l)).length, 1); assert.match(a[k + 1], /^Store Cue 1 /);
  assert.equal(a.filter(l => /^Store Cue/.test(l)).length, 20); assert.equal(cues({ ...m, loop: false }).filter(l => /^Store Cue/.test(l)).length, 21);
});
test('aparelho novo não é confundido com outro da mesa', async () => {
  const { matchDesk, readRows } = await import('../src/shared/deskmap.ts'), pr = P.find(x => x.id === 'gen-spot')!, f = { ...demo().fixtures[0], fid: 1, profileId: pr.id, universe: 1, address: 1 }, d = { fid: 1, universe: 1, address: 1, type: '3 Outro Modelo 30ch', foot: pr.footprint + 9 };
  assert.deepEqual(readRows('Executing : List Fixture\nWARNING, NO OBJECTS FOUND FOR LIST'), []); assert.equal(readRows('Fixture  1  '), null);
  assert.equal(matchDesk(f, pr, undefined), 'absent'); assert.equal(matchDesk(f, pr, d), 'other'); assert.equal(matchDesk(f, pr, { ...d, foot: pr.footprint }), 'same'); assert.equal(matchDesk(f, pr, { ...d, foot: pr.footprint, address: 200 }), 'other');
  assert.equal(matchDesk(f, pr, { ...d, foot: pr.footprint, address: 200, type: `${pr.model} modo x` }), 'same'); assert.equal(matchDesk(f, pr, { ...d, foot: undefined }), 'same');
  const n = nextPatch([], P, pr, 2, [{ fid: 14, universe: 1, address: 317, foot: 32 }]); assert.deepEqual(n.map(x => [x.fid, x.address]), [[15, 349], [16, 349 + pr.footprint]]);
});

import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { MaLink, packValues } from '../src/main/telnet.ts'; import { readCommand, runs } from '../src/main/mirror.ts'; import { startTrainer } from '../src/main/trainer.ts'; import { Store } from '../src/main/db.ts';
import { collect, EVERYTHING } from '../src/shared/exporter.ts'; import { BUILTIN_PROFILES } from '../src/shared/profiles.ts'; import { demo } from './demo.ts';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const up = async (mode: 'sim' | 'test' | 'real', o = {}) => { const t = await startTrainer(0, { password: 'ok' }), l = new MaLink({ timeout: 700, retryBase: 60, ...o }); await l.connect('127.0.0.1', t.port, 'u', 'ok'); l.setMode(mode); return { t, l, end: () => { l.disconnect(); t.close(); } }; };

test('login conferido, senha errada recusada, senha fora do registro', async () => {
  const { t, l, end } = await up('real'); assert.equal(l.info.state, 'online'); assert.ok(l.info.loginVerified);
  const logs: string[] = []; l.on('log', r => logs.push(JSON.stringify(r))); const i = await l.connect('127.0.0.1', t.port, 'u', 'segredo'); assert.equal(i.state, 'offline'); assert.match(i.message!, /recusou o login/); assert.ok(!logs.join().includes('segredo')); end();
});
test('porta fechada gera orientação', async () => { const i = await new MaLink().connect('127.0.0.1', 1, 'u', ''); assert.equal(i.state, 'offline'); assert.match(i.message!, /Telnet/); });
test('modos: simulação não envia, teste só consulta, real pede confirmação crítica', async () => {
  const { t, l, end } = await up('sim'); const n = t.log.length; assert.equal((await l.send(['Go Executor 1']))[0].status, 'simulated'); assert.equal(t.log.length, n);
  l.setMode('test'); assert.equal((await l.send(['Go Executor 1']))[0].status, 'blocked'); assert.equal((await l.send(['List Group']))[0].status, 'ok');
  l.setMode('real'); assert.equal((await l.send(['Delete Group 1']))[0].status, 'blocked'); assert.equal((await l.send(['Go Executor 1']))[0].status, 'ok'); end();
});
test('erro da mesa interrompe a sequência', async () => { const { l, end } = await up('real'); const r = await l.send(['Label Group 999 "x"', 'Go Executor 1']); assert.equal(r.length, 1); assert.equal(r[0].status, 'error'); assert.match(r[0].error!, /#14/); end(); });
test('todos os objetos do exemplo são criados e conferidos; repetir não sobrescreve', async () => {
  const { t, l, end } = await up('real'); const bs = collect({ project: demo(), profiles: BUILTIN_PROFILES }, EVERYTHING);
  for (const b of bs.filter(b => b.type !== 'Efeito em cues')) { const r = await l.create(b); assert.equal(r.status, 'created', `${b.ref}: ${r.detail}`); }
  assert.equal(t.objects.get('Group 101'), 'Beams'); assert.equal((await l.create(bs[0])).status, 'exists'); assert.equal((await l.create(bs[0], true)).status, 'created'); assert.equal((await l.create(bs.at(-1)!, true)).status, 'failed'); end();
});
test('sem resposta não vira sucesso', async () => { const { t, l, end } = await up('real', { timeout: 150 }); t.mute = true; assert.equal((await l.send(['Go Executor 1']))[0].status, 'unverified'); end(); });
test('queda: reconecta e não reenvia o comando em andamento', async () => {
  const { t, l, end } = await up('real'); t.mute = true; const p = l.send(['Go Executor 7']); await wait(20); t.dropAll(); t.mute = false; assert.equal((await p)[0].status, 'unverified');
  for (let i = 0; i < 40 && (l.info.state as string) !== 'online'; i++) await wait(50); assert.equal(l.info.state, 'online'); assert.equal(t.log.filter(x => x === 'Go Executor 7').length, 0); assert.equal((await l.send(['List Group']))[0].status, 'ok'); end();
});
test('fluxo contínuo junta valores e a parada descarta o resto', async () => {
  const { t, l, end } = await up('real'); for (let i = 0; i < 200; i++) { l.stream([`Fixture 1; Attribute "PAN" At ${i}`]); await wait(1); } await wait(120);
  const s = t.log.filter(x => /At \d+$/.test(x)); assert.ok(s.length < 60, String(s.length)); assert.match(s.at(-1)!, /At 199$/);
  l.stream(['Fixture 1; Attribute "PAN" At 5', 'Fixture 2; Attribute "PAN" At 5']); const r = await l.panic(['ClearSelection', 'SelFix Fixture 1', 'Off Attribute "PAN"']); assert.ok(r.every(x => x.status === 'ok')); assert.equal(t.log.at(-1), 'Off Attribute "PAN"'); end();
});
test('banco: salva, histórico, restaura, backup e importação', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-')), s = new Store(path.join(dir, 'a.db')), p = demo(); s.save(p); assert.deepEqual(s.load(p.id)!.scenes, p.scenes); const n = s.history(p.id).length; s.save(p); assert.equal(s.history(p.id).length, n);
  const g = p.groups[0]; p.groups[0] = { ...g, name: 'Novo' }; s.save(p); p.groups.shift(); s.save(p); const h = s.history(p.id); assert.equal(h[0].action, 'excluiu'); assert.equal((s.historyData(h[0].id)!.object as typeof g).name, 'Novo'); assert.equal((s.historyData(h[1].id)!.object as typeof g).name, 'Beams');
  const id = s.importProject(s.exportProject(p.id)); assert.notEqual(id, p.id); assert.equal(s.load(id)!.fixtures.length, 14); assert.throws(() => s.importProject('{}'));
  // Arquivo da versão 1.1, sem as peças do ambiente 3D.
  const old = JSON.parse(s.exportProject(p.id)); delete old.project.props; const o = s.load(s.importProject(JSON.stringify(old)))!; assert.deepEqual(o.props, []); assert.equal(o.fixtures.length, 14); assert.equal(s.load(id)!.props.length, p.props.length);
  const b = s.backup(path.join(dir, 'b')), r = new Store(b); assert.equal(r.projects().length, 3); r.close(); s.close(); fs.rmSync(dir, { recursive: true });
});

test('valores seguidos viajam juntos, na mesma ordem', () => {
  const v = (i: number) => `Fixture ${i}; Attribute "PAN" At ${i}`, o = packValues(['ClearAll', ...Array.from({ length: 12 }, (_, i) => v(i + 1)), 'Store Cue 1 Sequence 5 /nc', v(1)]);
  assert.deepEqual(o.map(l => l.split('; Fixture').length), [1, 10, 2, 1, 1]); assert.ok(o[1].startsWith(v(1)) && o[1].endsWith(v(10)));
});

test('ver a mesa: lê o DMX, acompanha mudanças, respeita o modo e avisa quando cai', async () => {
  const { t, l, end } = await up('real'); const got = new Map<number, number[]>(), ends: string[] = []; let n = 0; l.on('dmx', f => { n++; for (const [b, v] of f) got.set(b, v); }); l.on('mirrorend', w => ends.push(w));
  t.dmx[0] = 128; t.dmx[640] = 7; assert.equal(l.mirror([0, 1, 5]), null); await wait(500); assert.ok(n >= 2, String(n)); assert.equal(got.get(0)![0], 128); assert.equal(got.get(5)![0], 7); assert.equal(got.get(1)!.length, 128);
  t.dmx[0] = 200; await wait(300); assert.equal(got.get(0)![0], 200); assert.equal((await l.send(['List Group']))[0].status, 'ok');
  l.setMode('sim'); assert.deepEqual(ends, ['']); assert.match(l.mirror([0])!, /modo Teste/); const k = n; await wait(300); assert.equal(n, k); l.setMode('test'); assert.equal(l.mirror([0]), null); await wait(300); assert.ok(n > k);
  assert.match(l.mirror([-1])!, /inválidos/); l.mirror(null); await wait(50); const z = n; await wait(250); assert.equal(n, z); assert.equal(l.mirror([0]), null); await wait(200); t.dropAll(); await wait(200); assert.equal(ends.length, 2); end();
});
test('leitura agrupa blocos vizinhos e não aceita texto no comando', () => { assert.deepEqual(runs([5, 0, 1, 1, 2]), [[0, 2], [5, 5]]); assert.deepEqual(runs(Array.from({ length: 10 }, (_, i) => i)), [[0, 7], [8, 9]]); assert.equal((readCommand('A', 0, 2).match(/"/g) ?? []).length, 2); });
test('duas conexões lendo a mesma mesa não se atrapalham', async () => {
  const t = await startTrainer(), mk = async () => { const l = new MaLink(); await l.connect('127.0.0.1', t.port, 'a', ''); l.setMode('real'); return l; }, a = await mk(), b = await mk(); let na = 0, nb = 0; const ends: string[] = [];
  a.on('dmx', () => na++); b.on('dmx', () => nb++); for (const l of [a, b]) l.on('mirrorend', w => ends.push(w)); a.mirror([0, 1, 2]); b.mirror([0, 1, 2]); const at = Date.now(); let bad = 0; for (let i = 0; i < 12; i++) for (const l of [a, b]) { const [r] = await l.send([l === a ? 'List Group' : 'List Preset']); if (r.status !== 'ok' || !r.reply.includes(l === a ? 'Beams' : 'Azul') || r.reply.includes(l === a ? 'Azul' : 'Beams')) bad++; }
  const ms = (Date.now() - at) / 24; await wait(400); assert.equal(bad, 0); assert.ok(ms < 200, `${ms} ms por comando`); assert.ok(na > 3 && nb > 3, `${na} ${nb}`); assert.deepEqual(ends, []); a.disconnect(); b.disconnect(); t.close();
});

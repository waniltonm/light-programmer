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
test('patch vai e volta entre o programa e a mesa', async () => {
  const P = await import('../src/shared/patch.ts'), { validateProfile, BUILTIN_PROFILES } = await import('../src/shared/profiles.ts'), { parsePatch } = await import('../src/shared/ma.ts'); const { t, l, end } = await up('test', { timeout: 2000 });
  const types = await l.deskTypes(), spot = types.find(x => x.no === 3)!; assert.deepEqual([spot.name, spot.mode, spot.footprint], ['Spot de treino', '8 canais', 8]);
  const read = async (no: number) => { const d = await l.deskType(no); return P.profileFromDesk((await l.deskTypes()).find(x => x.no === no)!, P.typeTree(d.text, d.tag)!).profile; }, p = await read(3); // o modo Teste basta para ler
  assert.deepEqual(validateProfile(p), []); assert.equal(p.mix, 'cmy'); assert.equal(p.category, 'Beam'); const c = p.channels.find(x => x.attr === 'COLOR1')!; assert.deepEqual([c.from, c.to, c.slots!.length, c.slots![1].color, c.slots![1].dmxFrom], [0, 100, 2, '#b22126', 64]); assert.deepEqual(p.channels.slice(0, 2).map(x => [x.coarse, x.fine, x.from, x.to]), [[1, 2, -270, 270], [3, undefined, -135, 135]]);
  const beam = BUILTIN_PROFILES[0], ps = [p, beam], fx = [p, p, beam].map((q, i) => ({ id: `f${i}`, fid: 10 + i, name: `Luz ${i} & "x"`, profileId: q.id, universe: 2, address: 1 + i * 8, pos: { x: i, y: 1, z: 5 }, yaw: 0, mount: 'hang' as const })), plan = P.planPatch(fx, ps, [], await l.deskTypes());
  assert.deepEqual(plan.types.map(x => [x.no, x.isNew]), [[3, false], [4, true]]); await assert.rejects(l.deskPatch(plan.types, plan.add), /modo Real/); assert.equal(t.patch.length, 0);
  l.setMode('real'); t.inSetup = true; await assert.rejects(l.deskPatch(plan.types, plan.add), /Setup da mesa está em uso/); assert.equal(t.patch.length, 0); t.inSetup = false;
  const job = l.deskPatch(plan.types, plan.add); assert.equal((await l.send(['ClearAll']))[0].status, 'blocked'); assert.deepEqual(await job, { made: [10, 11, 12], missing: [] }); assert.equal((await l.send(['List Group']))[0].status, 'ok');
  assert.deepEqual(t.patch.map(x => [x.fid, x.no, x.dmx]), [[10, 3, 513], [11, 3, 521], [12, 4, 529]]); assert.equal(t.types.length, 4); assert.ok(t.log.some(x => /os\.remove/.test(x)));
  const desk = parsePatch((await l.send(['List Fixture']))[0].reply), again = P.planPatch(fx, ps, desk, await l.deskTypes()); assert.deepEqual([again.add.length, again.same.length], [0, 3]);
  const bad = P.planPatch([{ ...fx[0], address: 3 }, { ...fx[0], id: 'z', fid: 50, address: 5 }], ps, desk, await l.deskTypes()); assert.match(bad.blocked[0].why, /já existe na mesa em 2\.1/); assert.match(bad.blocked[1].why, /aparelho 10 da mesa/); await assert.rejects(l.deskPatch(plan.types, plan.add), /mudou desde/); end();
});
test('busca reconhece só a grandMA2 na rede', async () => {
  const { findDesks, isDesk, neighbors } = await import('../src/main/discover.ts'), net = await import('node:net'); const sent: string[] = [], serve = (hello: string, host: string, port = 0) => new Promise<import('node:net').Server>(ok => { const s = net.createServer(c => { c.on('data', d => sent.push(String(d))); c.on('error', () => {}); c.write(hello.slice(0, 20)); setTimeout(() => c.write(hello.slice(20)), 30); }); s.listen(port, host, () => ok(s)); });
  const art = '\x1b[34mMMMMMMMM               MMMMMMMM               AAA\r\n\x1b[37m [Attribute]>Please login !\r\n'; assert.ok(isDesk(art)); assert.ok(!isDesk('Ubuntu Please login !'));
  const a = await serve(art, '127.0.0.1'), port = (a.address() as import('node:net').AddressInfo).port, b = await serve('SSH-2.0 qualquer servidor aqui', '127.0.0.2', port);
  assert.deepEqual((await findDesks(port, ['127.0.0.2', '127.0.0.3', '127.0.0.1'], 400)).map(x => x.host), ['127.0.0.1']); assert.deepEqual(sent, []); a.close(); b.close();
  const nic = (address: string, netmask: string, internal = false) => [{ address, netmask, family: 'IPv4', internal }], n = (x: object) => neighbors(x as never).map(h => h.host);
  const l = n({ eth: nic('192.168.1.20', '255.255.255.0') }); assert.equal(l.length, 253); assert.ok(!l.includes('192.168.1.20') && l[0] === '192.168.1.1' && l.at(-1) === '192.168.1.254');
  const big = n({ eth: nic('10.3.7.9', '255.0.0.0') }); assert.equal(big.length, 253); assert.equal(big[0], '10.3.7.1'); assert.deepEqual(n({ web: nic('8.8.4.4', '255.255.255.0'), lo: nic('127.0.0.1', '255.0.0.0', true) }), []); await assert.rejects(findDesks(0), /Porta/);
});
test('posição do projeto vai para aparelhos que já estão na mesa', async () => {
  const { placeLines, parseMount } = await import('../src/shared/ma.ts'), { t, l, end } = await up('test'); t.patch.push({ fid: 1, name: 'A 1', no: 3, dmx: 1 }, { fid: 2, name: 'A 2', no: 3, dmx: 9 }); const pos = { x: -4.8, y: 5.6, z: -0.001 }, at = async (n: number) => parseMount((await l.send([`List Fixture ${n}.1`]))[0].reply)!;
  const cmds = placeLines({ fid: 2, pos, mount: 'floor', yaw: 0 }, true); assert.deepEqual(cmds, ['Move3D Fixture 2 At -4.8 5.6 0', 'Rotate3D Fixture 2 At 180 0 0']); assert.equal(placeLines({ fid: 2, pos, mount: 'floor', yaw: 0 }, false).length, 1); assert.equal(placeLines({ fid: 2, pos, mount: 'wall', yaw: 90 }, true)[1], 'Rotate3D Fixture 2 At -90 0 90'); assert.equal(placeLines({ fid: 2, pos, mount: 'hang', yaw: 0 }, true)[1], 'Rotate3D Fixture 2 At 0 0 180'); assert.equal(placeLines({ fid: 2, pos, mount: 'hang', yaw: 180 }, true)[1], 'Rotate3D Fixture 2 At 0 0 0');
  assert.equal((await l.send(cmds))[0].status, 'blocked'); assert.equal((await at(2)).pos.x, 0); l.setMode('real'); assert.ok((await l.send(cmds)).every(r => r.status === 'ok'));
  assert.deepEqual([(await at(2)).pos, (await at(2)).rot, (await at(1)).pos], [{ x: -4.8, y: 5.6, z: 0 }, { x: 180, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]); end();
});
test('soltar aparelhos continua quando não há nada selecionado', async () => {
  const { releaseLines } = await import('../src/shared/ma.ts'), { t, l, end } = await up('real'); t.log.length = 0;
  const r = await l.release(releaseLines([{ fid: 1, attrs: ['PAN', 'TILT'] }])); assert.ok(r.every(x => x.status === 'ok'), JSON.stringify(r)); assert.equal(r.length, 5); await end();
});
test('segurar o efeito vai sempre depois dos valores', async () => {
  const { stompLines } = await import('../src/shared/ma.ts'), { t, l, end } = await up('real'); t.log.length = 0; const s = stompLines([1, 2]); assert.deepEqual(s, ['Fixture 1 + 2; Stomp']);
  l.stream(['Fixture 1; Attribute "DIM" At 1']); l.stream(['Fixture 1; Attribute "PAN" At 5', ...s]); l.stream(['Fixture 2; Attribute "TILT" At 5', ...s]); await wait(300);
  const all = t.log.join('; '); assert.equal(all.split('Stomp').length - 1, 1, all); assert.ok(all.indexOf('Stomp') > all.indexOf('"TILT"') && all.indexOf('Stomp') > all.indexOf('"PAN"'), all); await end();
});
test('teste de canais DMX: envia o valor exato, junta e solta', async () => {
  const { dmxLine, dmxOff } = await import('../src/shared/learn.ts'), { t, l, end } = await up('real'); for (let v = 0; v <= 200; v++) l.stream([dmxLine(2, 10, v), dmxLine(2, 11, 255 - v)]); await wait(250); assert.equal(t.dmx[521], 200); assert.equal(t.dmx[522], 55);
  assert.equal((await l.release(dmxOff(['2.10', '2.11'])))[0].status, 'ok'); assert.equal(t.dmx[521] + t.dmx[522], 0); end();
});

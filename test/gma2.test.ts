import { test } from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { analyzeXml, resolveDeps } from '../src/shared/gma2/analyze.ts';
import { judge, RULES } from '../src/shared/gma2/compat.ts';
import { type Loaded, options, run, reportHtml } from '../src/shared/gma2/convert.ts';
import { readShow, showVersion } from '../src/shared/gma2/show.ts';
import { fmt, parseVer } from '../src/shared/gma2/versions.ts';
import { BadFile, decodeUtf8, parseXml } from '../src/shared/gma2/xml.ts';
import { readZip, ShowLab, zipShow } from '../src/main/shows.ts';
import { fakeShow } from './showfile.ts';
const V = (s: string) => parseVer(s)!, S = (n: string) => new Uint8Array(fs.readFileSync(`test/shows/${n}`)), AT = '2026-12-25T10:00:00.000Z';
const load = (...n: string[]): Loaded[] => { const l = n.map((f, i) => { const x = analyzeXml(`f${i}`, f, S(f), 'x'); return { info: x.info, root: x.root, text: x.text }; }); resolveDeps(l.map(x => x.info)); return l; };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lp-')), lab = (d: string, p: string[] = []) => new ShowLab(d, { app: 'teste', maRoot: path.join(d, 'ma'), programs: p });

test('XML perigoso ou malformado é recusado', () => {
  for (const x of ['<!DOCTYPE MA [<!ENTITY a "b">]><MA/>', '<MA><a></MA>', '<MA>', '<MA/><MA/>', '<MA a="1" a="2"/>', '<MA>&x;</MA>', '<MA>a & b</MA>', 'oi', '', '<MA a=1/>', '<MA>&#0;</MA>']) assert.throws(() => parseXml(x), BadFile, x);
  assert.throws(() => decodeUtf8(Buffer.from('\ufeff<MA/>', 'utf16le')), /UTF-16/); assert.throws(() => decodeUtf8(Uint8Array.of(0x3c, 0xff)), /UTF-8/); assert.throws(() => parseXml('<a>'.repeat(100)), /profundo/);
  assert.equal(parseXml('<MA b="&lt;&#x41;"><![CDATA[<x>]]></MA>').text, '<x>');
});
test('análise de XML: versão, objetos, dependências e avisos', () => {
  const [g, s, m, t, p] = load('grupos.xml', 'sequence.xml', 'macros.xml', 'timecode.xml', 'patch.xml').map(l => l.info);
  assert.equal(fmt(g.declared), '3.9.60'); assert.equal(g.certainty, 'declarada'); assert.deepEqual(g.items.map(i => [i.number, i.name]), [['1', 'Beams'], ['5', 'Pixels & "LED"']]);
  assert.equal(s.counts.Cues.n, 2); assert.equal(s.showName, 'Show de Teste'); assert.equal(m.risky.length, 1); assert.match(m.risky[0], /Delete/);
  assert.deepEqual(t.deps.map(d => [d.to, d.found]), [['Sequence 1', true], ['Sequence 7', false]]); assert.deepEqual(p.patch.map(f => [f.fid, f.universe, f.address, f.pos!.x]), [[1, 1, 1, -2], [2, 2, 1, 2]]);
  const e = load('editado.xml')[0].info; assert.equal(e.certainty, 'duvidosa'); assert.equal(fmt(e.declared), '3.3.4');
  assert.ok(judge(e, V('3.3.4')).every(v => v.status !== 'compatível'), 'um arquivo com a versão trocada à mão não vira compatível');
});
test('show binário: versão, histórico, objetos e arquivos danificados', () => {
  const s = readShow(new Uint8Array(fakeShow())); assert.ok(s.exact); assert.equal(fmt(s.version), '3.9.60.50'); assert.deepEqual(s.history.map(h => [fmt(h.version), h.name, h.date]), [['3.9.60.18', 'novo', '2019-04-14 01:00:00'], ['3.9.60.50', 'turnê', '2022-01-08 01:00:00']]);
  assert.deepEqual(s.counts.Grupos.items.map(i => [i.number, i.name]), [[1, 'Beams'], [3, 'Wash']]); assert.deepEqual(s.counts.Sequences.items, [{ number: 1, name: 'Abertura', cues: 2 }]); assert.equal(s.counts.Macros.items[0].number, 2); assert.equal(s.counts.Presets.n, null, 'seção ausente não vira zero');
  const cut = readShow(new Uint8Array(fakeShow().subarray(0, 700))); assert.equal(cut.exact, false); assert.ok(cut.notes.length); assert.throws(() => readShow(new Uint8Array(50)), BadFile);
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647); for (let i = 0; i < 400; i++) { const b = fakeShow(); for (let k = 0; k < 6; k++) b[12 + (rnd() % (b.length - 12))] = rnd() & 255; readShow(new Uint8Array(b)); }
});
test('matriz: sem prova é desconhecida e toda regra tem fonte', () => {
  const st = (f: string, t: string) => judge(load(f)[0].info, V(t)).map(v => v.status);
  assert.deepEqual(st('sequence.xml', '3.3.4'), ['necessita conversão']); assert.deepEqual(st('sequence.xml', '3.5.0'), ['desconhecida']); assert.deepEqual(st('macros.xml', '3.7.0'), ['com ressalvas', 'com ressalvas']); assert.deepEqual(st('macros.xml', '3.9.63'), ['compatível', 'compatível']); assert.deepEqual(st('tipo_e_perfil.xml', '3.3.4'), ['necessita conversão', 'necessita reconstrução']);
  const doc = fs.readFileSync('docs/SHOWFILES.md', 'utf8'); for (const r of RULES) assert.ok(doc.includes(r.when) && doc.includes(r.result), `documentação sem a regra ${r.id}`);
  for (const r of RULES) if (r.id !== 'resto') assert.match(r.source, /^https:/, r.id);
});
test('trocar a versão muda só o cabeçalho', () => {
  const l = load('macros.xml'), o = run(l, V('3.7.0'), 'marcador', AT), t = Object.entries(o.files).find(([k]) => k.includes('macros_LP_3_7_0'))![1] as string;
  assert.equal(t.replace('xml/3.7.0/', 'xml/3.9.60/').replace('minor_vers="7" stream_vers="0"', 'minor_vers="9" stream_vers="60"'), l[0].text); assert.ok(t.startsWith('\ufeff')); assert.throws(() => run(load('sequence.xml'), V('3.3.4'), 'marcador', AT), /número/);
});
test('converter objetos retira só o que a versão não conhece e conta as perdas', () => {
  const o = run(load('sequence.xml', 'tipo_e_perfil.xml', 'grupos.xml'), V('3.3.4'), 'objetos', AT), q = o.files['importexport/sequence_LP_3_3_4.xml'] as string, f = o.files['library/tipo_e_perfil_LP_3_3_4.xml'] as string;
  assert.ok(!q.includes('CuePartPresetTiming') && q.includes('Refrão') && (q.match(/<CueData /g) ?? []).length === 4); assert.ok(!/EncryptedInfo_|media=|UserProfile/.test(f) && f.includes('name="Aberto"')); parseXml(q); parseXml(f);
  assert.equal(o.losses.length, 4); assert.equal(o.changes.find(c => c.object.startsWith('Perfil'))!.action, 'removido'); const m = o.files['macros/LP_Importar_show.xml'] as string; assert.ok(m.indexOf('grupos_LP') < m.indexOf('sequence_LP')); assert.match(m, /At Root 25/);
});
test('reconstruir cria comandos, lista as perdas e não promete o resto', () => {
  const o = run(load('grupos.xml', 'sequence.xml', 'macros.xml', 'timecode.xml', 'patch.xml'), V('3.3.4'), 'reconstrucao', AT), lua = o.files['plugins/LP_Reconstruir.lua'] as string;
  for (const c of ['SelFix Fixture 1', 'SelFix Fixture 11.1', 'Fixture 1 + 2; Attribute', 'At -30.5', 'Store Sequence 1 Cue 2.5 /nc', 'Assign Fade 0.5 Sequence 1 Cue 2.5']) assert.ok(lua.includes(c), c);
  assert.ok(lua.indexOf('Store Group 1') < lua.indexOf('Store Sequence 1')); assert.match(o.files['macros/LP_Macros.xml'] as string, /início &lt;teste&gt;/); assert.equal(o.confidence, 'baixa'); assert.ok(o.losses.some(x => x.includes('CuePartPresetTiming'))); assert.equal(o.changes.find(c => c.object.startsWith('Timecode'))!.action, 'manual'); assert.ok(o.warnings.some(x => x.includes('Sequence 7'))); assert.ok(o.files['Patch.csv']);
});
test('show completo: troca só quatro bytes, e versões antigas são bloqueadas', () => {
  const d = tmp(), src = path.join(d, 'turnê.show.gz'), raw = fakeShow([11, 63, 9, 3]); fs.writeFileSync(src, zipShow(raw)); const before = fs.readFileSync(src), L = lab(d), a = L.open([src]), id = a.files.map(f => f.id); assert.equal(a.files[0].certainty, 'histórico');
  assert.deepEqual(L.plan(a.session, id, '3.7.0', null).options.map(o => [o.strategy, o.ok]), [['marcador', false], ['objetos', false], ['reconstrucao', true]]); assert.throws(() => L.convert(a.session, id, '3.9.60', 'marcador', null), /quatro/);
  const c = L.convert(a.session, id, '3.9.60.45', 'marcador', null), z = fs.readFileSync(path.join(c.dir, c.files.find(f => f.endsWith('.show.gz'))!)), n = zlib.gunzipSync(z); assert.equal(z.subarray(0, 10).toString('hex'), '1f8b080000000000000b'); assert.equal(fmt(showVersion(n)), '3.9.60.45'); assert.deepEqual([...n.keys()].filter(i => n[i] !== raw[i]), [8, 9]); assert.equal(n.length, raw.length);
  assert.ok(before.equals(fs.readFileSync(src)), 'original intacto'); assert.match(fs.readFileSync(path.join(c.dir, 'registro.txt'), 'utf8'), /sem alteração/); assert.match(fs.readFileSync(path.join(c.dir, 'Relatorio.html'), 'utf8'), /não foi testada em um onPC/);
  assert.notEqual(L.convert(a.session, id, '3.9.60.45', 'marcador', null).dir, c.dir); assert.equal(L.list().length, 2); fs.appendFileSync(src, 'x'); assert.throws(() => L.convert(a.session, id, '3.9.60.45', 'marcador', null), /mudou/); assert.throws(() => L.owned(d), /não foi encontrada/);
  fs.writeFileSync(src, before); const b = L.open([src]), r = L.convert(b.session, b.files.map(f => f.id), '3.3.4', 'reconstrucao', null); assert.ok(r.files.includes('na_versao_original/macros/LP_Exportar_show.xml'));
});
test('pacote ZIP, pasta e arquivos ruins', () => {
  const d = tmp(), body = Buffer.from(S('grupos.xml')), z = zlib.deflateRawSync(body), name = Buffer.from('../../fora/grupos.xml'), lh = Buffer.alloc(30), ch = Buffer.alloc(46), e = Buffer.alloc(22);
  lh.writeUInt32LE(0x04034b50); lh.writeUInt16LE(name.length, 26); ch.writeUInt32LE(0x02014b50); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(z.length, 20); ch.writeUInt32LE(body.length, 24); ch.writeUInt16LE(name.length, 28); const cd = 30 + name.length + z.length; e.writeUInt32LE(0x06054b50); e.writeUInt16LE(1, 10); e.writeUInt32LE(cd, 16);
  const zip = Buffer.concat([lh, name, z, ch, name, e]); assert.equal(readZip(zip)[0].name, 'grupos.xml'); fs.writeFileSync(path.join(d, 'p.zip'), zip); fs.writeFileSync(path.join(d, 'ruim.show.gz'), 'nada'); fs.writeFileSync(path.join(d, 'cortado.gz'), zipShow(fakeShow()).subarray(0, 100));
  const o = lab(d).open([d]); assert.deepEqual(o.files.map(f => f.name), ['grupos.xml']); assert.equal(o.rejected.length, 2); assert.equal(lab(d).open([path.join(d, 'x.xmlp')]).rejected.length, 1); assert.equal(fs.existsSync(path.join(d, '..', 'fora')), false);
});
test('teste no onPC: copia sem sobrescrever, usa -s e percebe quando fecha', async () => {
  const d = tmp(), bin = path.join(d, 'prog', 'MA Lighting Technologies', 'grandma', 'gma2_V_3.9.60'), data = path.join(d, 'ma', 'gma2_V_3.9.60'); fs.mkdirSync(bin, { recursive: true }); fs.mkdirSync(path.join(data, 'shows'), { recursive: true }); fs.copyFileSync(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'whoami.exe'), path.join(bin, 'gma2onpc.exe')); // falso onPC: fecha com erro diante do -s
  const src = path.join(d, 'a.show.gz'); fs.writeFileSync(src, zipShow(fakeShow([11, 63, 9, 3]))); const L = lab(d, [path.join(d, 'prog')]), a = L.open([src]), c = L.convert(a.session, a.files.map(f => f.id), '3.9.60.45', 'marcador', null), pc = L.onpc(); assert.deepEqual(pc.map(p => [p.version, p.data]), [['3.9.60', data]]);
  const r = await L.launch(c.dir, pc[0]); assert.ok(fs.existsSync(path.join(data, 'shows', `${r.show}.show.gz`))); for (let i = 0; i < 50 && L.state().state === 'rodando'; i++) await new Promise(k => setTimeout(k, 100)); assert.equal(L.state().state, 'fechou'); assert.notEqual(L.state().code, 0);
  const x = L.open([path.resolve('test/shows/grupos.xml')]), k = L.convert(x.session, x.files.map(f => f.id), '3.9.0', 'marcador', null); await assert.rejects(L.launch(k.dir, pc[0]), /mesma versão/); await assert.rejects(L.launch(c.dir, { ...pc[0], exe: 'C:/Windows/notepad.exe' }), /não foi encontrado/);
  const all = Object.fromEntries(['O show ou os objetos abriram sem mensagem de erro', 'A quantidade de objetos confere', 'O patch está correto', 'Grupos e presets funcionam', 'As cues principais tocam certo', 'Efeitos e timecodes rodam certo'].map(q => [q, true]));
  assert.equal(L.validate(c.dir, { at: AT, onpc: 'x', loaded: 'abriu', detail: '', checks: {} }).report.confidence, 'média'); assert.equal(L.validate(c.dir, { at: AT, onpc: 'x', loaded: 'abriu', detail: '', checks: all }).report.confidence, 'alta'); const f = L.validate(c.dir, { at: AT, onpc: 'x', loaded: 'fechou com erro', detail: '<b>', checks: {} }); assert.equal(f.report.confidence, 'reprovada'); assert.ok(reportHtml(f.report).includes('&lt;b&gt;'));
});

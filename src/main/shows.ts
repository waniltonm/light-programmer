import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { analyzeShow, analyzeXml, resolveDeps, type FileInfo } from '../shared/gma2/analyze.ts';
import { buildReport, type Loaded, options, reportHtml, type Report, run, type Strategy, type Validation, confidence } from '../shared/gma2/convert.ts';
import { readShow, showVersion } from '../shared/gma2/show.ts';
import { cmp, fmt, parseVer, type Ver } from '../shared/gma2/versions.ts';
import { BadFile } from '../shared/gma2/xml.ts';

const LIM = { file: 300e6, open: 600e6, files: 500 }, sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
export interface Opened { session: string; files: FileInfo[]; rejected: { name: string; why: string }[] }
export interface Conversion { dir: string; report: Report; hasShow: boolean; files: string[] }
export interface OnPc { version: string; exe: string; data: string | null }
export interface OnPcRun { state: 'rodando' | 'fechou' | 'nenhum'; code: number | null; seconds: number }
interface Src { path: string; sha: string; load: Loaded }

/** Leitor de ZIP só para memória: nada é extraído para o disco e os caminhos internos são ignorados. */
export function readZip(b: Buffer): { name: string; data: Buffer }[] {
  let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; } if (e < 0) throw new BadFile('O pacote ZIP está corrompido.');
  const n = b.readUInt16LE(e + 10); let o = b.readUInt32LE(e + 16), total = 0; if (n > 2000) throw new BadFile('O pacote tem arquivos demais.'); const out: { name: string; data: Buffer }[] = [];
  for (let i = 0; i < n; i++) {
    if (o + 46 > b.length || b.readUInt32LE(o) !== 0x02014b50) throw new BadFile('O pacote ZIP está corrompido.'); const flags = b.readUInt16LE(o + 8), method = b.readUInt16LE(o + 10), size = b.readUInt32LE(o + 20), full = b.readUInt32LE(o + 24), nl = b.readUInt16LE(o + 28), at = b.readUInt32LE(o + 42), name = b.toString('utf8', o + 46, o + 46 + nl); o += 46 + nl + b.readUInt16LE(o + 30) + b.readUInt16LE(o + 32);
    if (!/\.(xml|gz|show)$/i.test(name)) continue; if (flags & 1) throw new BadFile('O pacote ZIP tem senha.'); total += full; if (total > LIM.open) throw new BadFile('O pacote é grande demais depois de aberto.');
    if (at + 30 > b.length) throw new BadFile('O pacote ZIP está corrompido.'); const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(s, s + size); if (method !== 0 && method !== 8) throw new BadFile('O pacote usa uma compactação não aceita.');
    let data: Buffer; try { data = method ? zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, full) }) : raw; } catch { throw new BadFile('O pacote ZIP está corrompido.'); } if (data.length !== full) throw new BadFile('O pacote ZIP está corrompido.'); out.push({ name: path.basename(name.replace(/\\/g, '/')), data });
  }
  return out;
}
const unzipShow = (b: Buffer): Buffer => { if (b[0] !== 0x1f || b[1] !== 0x8b) return b; try { return zlib.gunzipSync(b, { maxOutputLength: LIM.open }); } catch (e) { throw new BadFile((e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE' ? 'O arquivo é grande demais depois de aberto.' : 'O arquivo compactado está corrompido ou incompleto.'); } };
/** Compacta como a mesa: cabeçalho gzip de 10 bytes, sem nome e com o sistema 0x0B. */
export const zipShow = (d: Uint8Array) => { const z = zlib.gzipSync(d, { level: 6 }); z.fill(0, 4, 9); z[9] = 0x0b; return z; };

export class ShowLab {
  private sessions = new Map<string, Src[]>(); private seq = 0; private run_: { dir: string; at: number; end: number; state: OnPcRun['state']; code: number | null } | null = null;
  readonly root: string; private o: { app: string; maRoot: string; programs: string[] };
  constructor(data: string, o: { app: string; maRoot: string; programs: string[] }) { this.root = path.join(data, 'conversoes'); this.o = o; }

  open(paths: string[]): Opened {
    const found: string[] = [], rejected: Opened['rejected'] = [], src: Src[] = [];
    const visit = (p: string, depth: number, picked: boolean) => { let s: fs.Stats; try { s = fs.statSync(p); } catch { rejected.push({ name: path.basename(p), why: 'O arquivo não foi encontrado.' }); return; } if (s.isDirectory()) { if (depth < 3) for (const f of fs.readdirSync(p, { withFileTypes: true })) if (f.isFile() || f.isDirectory()) visit(path.join(p, f.name), depth + 1, false); } else if (/\.(xml|gz|show|zip)$/i.test(p)) { if (found.length < LIM.files) found.push(p); } else if (picked) rejected.push({ name: path.basename(p), why: /\.xmlp$/i.test(p) ? 'Arquivos .xmlp são protegidos pela MA e não podem ser lidos.' : 'Este tipo de arquivo não é aceito. Use .show.gz, .xml ou .zip.' }); };
    for (const p of paths.slice(0, 200)) visit(p, 0, true); let total = 0;
    for (const p of found) try {
      const size = fs.statSync(p).size; total += size; if (size > LIM.file || total > LIM.open) throw new BadFile('O arquivo é grande demais.'); const b = fs.readFileSync(p), h = sha(b), name = path.basename(p);
      const inner = b.length > 3 && b.readUInt32LE(0) === 0x04034b50 ? readZip(b) : [{ name, data: b }]; if (!inner.length) throw new BadFile('O pacote não tem .show.gz nem .xml.');
      for (const f of inner) try {
        const id = `f${++this.seq}`, d = unzipShow(f.data), isShow = d.subarray(0, 7).toString('latin1') === 'MA DATA', u = new Uint8Array(d.buffer, d.byteOffset, d.byteLength), h2 = f.data === b ? h : sha(f.data);
        if (isShow) src.push({ path: p, sha: h, load: { info: analyzeShow(id, f.name, f.data.length, h2, readShow(u)), data: u } }); else if (/\.show(\.gz)?$/i.test(f.name)) throw new BadFile('O conteúdo não é um show da grandMA2.'); else { const x = analyzeXml(id, f.name, u, h2); src.push({ path: p, sha: h, load: { info: x.info, root: x.root, text: x.text } }); }
      } catch (e) { if (!(e instanceof BadFile)) console.error(e); rejected.push({ name: f.name, why: e instanceof BadFile ? e.message : 'O arquivo não pôde ser lido.' }); }
    } catch (e) { rejected.push({ name: path.basename(p), why: e instanceof BadFile ? e.message : 'O arquivo não pôde ser lido.' }); }
    if (!paths.length || (!src.length && !rejected.length)) rejected.push({ name: path.basename(paths[0] ?? ''), why: 'Nenhum .show.gz ou .xml foi encontrado.' });
    resolveDeps(src.map(s => s.load.info)); const session = `s${++this.seq}`; this.sessions.clear(); this.sessions.set(session, src); return { session, files: src.map(s => ({ ...s.load.info, features: [] })), rejected };
  }
  private get(session: string, ids: string[]) { const s = this.sessions.get(session)?.filter(x => ids.includes(x.load.info.id)); if (!s?.length) throw new Error('Abra o arquivo de novo.'); return s; }
  plan(session: string, ids: string[], target: string, confirmed: string | null) { const t = parseVer(target); if (!t) throw new Error('Escreva a versão no formato 3.9.60.'); return options(this.get(session, ids).map(s => s.load), t, confirmed ? parseVer(confirmed) : null); }

  convert(session: string, ids: string[], target: string, strategy: Strategy, confirmed: string | null, at = new Date().toISOString()): Conversion {
    const s = this.get(session, ids), t = parseVer(target); if (!t) throw new Error('Versão inválida.'); if (s.some(x => x.load.data) && strategy === 'marcador' && t.build === undefined) throw new Error('Para um show completo, escreva os quatro números da versão, como 3.9.60.45.');
    const same = () => { for (const x of s) { let h = ''; try { h = sha(fs.readFileSync(x.path)); } catch { throw new Error(`O original ${path.basename(x.path)} não está mais no lugar. Abra-o de novo.`); } if (h !== x.sha) throw new Error(`O original ${path.basename(x.path)} mudou desde que foi aberto. Abra-o de novo.`); } }; same();
    const conf = confirmed ? parseVer(confirmed) : null, o = run(s.map(x => x.load), t, strategy, at, conf), clean = s[0].load.info.name.replace(/(\.show)?\.(gz|xml|show)$/i, '').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'show', log: string[] = [];
    fs.mkdirSync(this.root, { recursive: true }); let dir = ''; for (let i = 1; !dir; i++) { const d = path.join(this.root, `${clean}_para_${fmt(t)}${i > 1 ? `_${i}` : ''}`); try { fs.mkdirSync(d); dir = d; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; } }
    const say = (x: string) => log.push(`${new Date().toISOString()} ${x}`); say(`Light Programmer ${this.o.app}. Destino ${fmt(t)}. Estratégia ${strategy}.`); for (const x of s) say(`Original ${x.load.info.name} SHA-256 ${x.load.info.sha256}`);
    try {
      const sums = Object.entries(o.files).map(([name, c]) => {
        const p = this.inside(dir, name), b = typeof c === 'string' ? Buffer.from(c, 'utf8') : zipShow(c); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b, { flag: 'wx' });
        const back = fs.readFileSync(p); if (sha(back) !== sha(b)) throw new Error(`A gravação de ${name} falhou.`);
        // Relê o show gravado: versão nova e todo o resto igual ao original.
        if (typeof c !== 'string') { const d = zlib.gunzipSync(back); if (!d.equals(c) || cmp(showVersion(d), t)) throw new Error(`A conferência de ${name} falhou.`); }
        say(`Gravado e conferido ${name} (${b.length} bytes)`); return { name, sha256: sha(b), bytes: b.length };
      });
      for (const c of o.changes) say(`${c.action}: ${c.object} (${c.file}). ${c.detail}`); for (const w of o.warnings) say(`Aviso: ${w}`); same(); say('Originais conferidos: sem alteração.');
      const report = buildReport(this.o.app, at, s.map(x => x.load), t, strategy, o, sums, conf, null); this.write(dir, report); fs.writeFileSync(path.join(dir, 'registro.txt'), '\ufeff' + log.join('\r\n')); return this.conversion(dir, report);
    } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; } // só a pasta criada acima
  }
  private inside(base: string, rel: string) { const f = path.resolve(base, rel); if (!f.startsWith(path.resolve(base) + path.sep)) throw new Error('Caminho inválido.'); return f; }
  private write(dir: string, r: Report) { fs.writeFileSync(path.join(dir, 'relatorio.json'), JSON.stringify(r, null, 2)); fs.writeFileSync(path.join(dir, 'Relatorio.html'), reportHtml(r)); }
  private conversion(dir: string, report: Report): Conversion { return { dir, report, hasShow: report.output.files.some(f => /\.show\.gz$/i.test(f.name)), files: report.output.files.map(f => f.name) }; }
  /** Aceita só pastas criadas por uma conversão. */
  owned(dir: string) { const d = path.resolve(dir); if (path.dirname(d) !== path.resolve(this.root) || !fs.existsSync(path.join(d, 'relatorio.json'))) throw new Error('A conversão não foi encontrada.'); return d; }
  list(): Conversion[] { try { return fs.readdirSync(this.root).flatMap(n => { try { const d = this.owned(path.join(this.root, n)); return [this.conversion(d, JSON.parse(fs.readFileSync(path.join(d, 'relatorio.json'), 'utf8')))]; } catch { return []; } }).sort((a, b) => b.report.at.localeCompare(a.report.at)); } catch { return []; } }
  copyTo(dir: string, dest: string) { const d = this.owned(dir); let o = path.join(dest, path.basename(d)); for (let i = 2; fs.existsSync(o); i++) o = path.join(dest, `${path.basename(d)}_${i}`); fs.cpSync(d, o, { recursive: true, errorOnExist: true, force: false }); return o; }
  validate(dir: string, v: Validation): Conversion { const d = this.owned(dir), r = JSON.parse(fs.readFileSync(path.join(d, 'relatorio.json'), 'utf8')) as Report; r.validation = v; r.confidence = confidence(r.output, v); this.write(d, r); fs.appendFileSync(path.join(d, 'registro.txt'), `\r\n${v.at} Validação em ${v.onpc}: ${v.loaded}. ${v.detail}`); return this.conversion(d, r); }

  /** Procura o onPC nas pastas de programas e liga cada um à sua pasta de dados. */
  onpc(extra: string[] = []): OnPc[] {
    const exes = new Set(extra.filter(e => fs.existsSync(e))), look = (d: string, n: number) => { let l: fs.Dirent[]; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const f of l) { const p = path.join(d, f.name); if (f.isFile() && /^gma2onpc\.exe$/i.test(f.name)) exes.add(p); else if (f.isDirectory() && n) look(p, n - 1); } };
    for (const p of this.o.programs) look(path.join(p, 'MA Lighting Technologies'), 4); let folders: string[] = []; try { folders = fs.readdirSync(this.o.maRoot).filter(d => /^gma2_V_/i.test(d)); } catch { /* sem onPC */ }
    return [...exes].map(exe => { const m = /gma2_V_(\d+(?:\.\d+){1,3})/i.exec(exe) ?? (folders.length === 1 ? /gma2_V_(\d+(?:\.\d+){1,3})/i.exec(folders[0]) : null), v = m?.[1] ?? '', f = folders.find(d => d.slice(7) === v) ?? folders.find(d => v && v.startsWith(`${d.slice(7)}.`)); return { version: v || 'não identificada', exe, data: f ? path.join(this.o.maRoot, f) : null }; });
  }
  /** Copia o teste para a pasta da versão, sem sobrescrever, e abre o onPC com o parâmetro oficial -s. */
  async launch(dir: string, pc: OnPc): Promise<{ copied: string[]; show: string | null }> {
    const d = this.owned(dir); if (!/^gma2onpc\.exe$/i.test(path.basename(pc.exe)) || !fs.existsSync(pc.exe)) throw new Error('O onPC não foi encontrado.'); if (!pc.data) throw new Error('A pasta de dados deste onPC não foi encontrada. Abra o onPC uma vez e tente de novo.');
    const r = this.conversion(d, JSON.parse(fs.readFileSync(path.join(d, 'relatorio.json'), 'utf8'))), t = parseVer(r.report.target) as Ver, v = parseVer(pc.version.split('.').length === 2 ? `${pc.version}.0` : pc.version); if (v && cmp(v, t)) throw new Error(`Este onPC é ${pc.version}, mas a conversão é para ${r.report.target}. Escolha a mesma versão.`);
    if (this.run_?.state === 'rodando') throw new Error('O onPC aberto pelo teste ainda está rodando. Feche-o primeiro.');
    const jobs: [string, string][] = []; let show: string | null = null;
    for (const f of r.files) { if (/\.show\.gz$/i.test(f)) { if (show) continue; show = `LP_teste_${Date.now().toString(36)}`; jobs.push([f, `shows/${show}.show.gz`]); } else if (/^(plugins|macros|importexport|library|fixture_layers)\//.test(f)) jobs.push([f, f]); }
    if (!jobs.length) throw new Error('Esta conversão não tem arquivos para testar no onPC.');
    const pend = jobs.flatMap(([a, b]) => { const s = this.inside(d, a), o = this.inside(pc.data!, b); if (!fs.existsSync(o)) return [[s, o]]; if (sha(fs.readFileSync(o)) !== sha(fs.readFileSync(s))) throw new Error(`Já existe outro arquivo ${b} na pasta do onPC. Nada foi copiado.`); return []; });
    for (const [s, o] of pend) { fs.mkdirSync(path.dirname(o), { recursive: true }); fs.copyFileSync(s, o, fs.constants.COPYFILE_EXCL); }
    const st = (this.run_ = { dir: d, at: Date.now(), end: 0, state: 'rodando' as OnPcRun['state'], code: null as number | null });
    await new Promise<void>((ok, bad) => { let c; try { c = spawn(pc.exe, show ? [`-s:${show}`] : [], { cwd: path.dirname(pc.exe), detached: true, stdio: 'ignore' }); } catch (e) { return bad(e); } c.once('spawn', () => { c.unref(); ok(); }); c.once('error', bad); c.once('exit', code => { st.state = 'fechou'; st.code = code; st.end = Date.now(); }); }).catch(() => { this.run_ = null; throw new Error('O Windows não deixou abrir o onPC por aqui. Abra-o você mesmo e carregue o arquivo de teste copiado.'); });
    return { copied: jobs.map(j => j[1]), show };
  }
  state(): OnPcRun { const r = this.run_; return r ? { state: r.state, code: r.code, seconds: Math.round(((r.end || Date.now()) - r.at) / 1000) } : { state: 'nenhum', code: null, seconds: 0 }; }
}

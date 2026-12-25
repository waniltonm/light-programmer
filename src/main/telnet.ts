import net from 'node:net';
import { EventEmitter } from 'node:events';
import type { CmdResult, CmdStatus, LinkInfo, LinkMode } from '../shared/types.ts';
import { type DmxFrame, parseFrame, readCommand, runs } from './mirror.ts';
import { clean, isQuery, objectExists, parseError, PROMPT, validateCommand, type Block } from '../shared/ma.ts';

interface Job { text: string; shown: string; quiet: number; timeout: number; stream: boolean; /** Leitura da saída: termina quando o texto esperado chega inteiro. */ full?: (t: string) => boolean; done: (r: CmdResult) => void }
export interface LinkOptions { timeout?: number; retryBase?: number; maxRetries?: number; keepAlive?: number }
const res = (command: string, status: CmdStatus, reply = '', error?: string): CmdResult => ({ command, status, reply, error, at: new Date().toISOString() });

// A mesa repete para todas as conexões os comandos e as respostas de cada uma. Só quem pediu recebe o prompt no fim.
const C = '(?:\\x1b\\[[0-9;]*m)*', NOISE = new RegExp(`${C}LP\\w+:\\d+:[0-9a-f]{256}#${C}[\\r\\n]*|Executing : ${C}LUA${C} "local g,f=gma\\.show\\.getdmx[^"]*"[\\r\\n]*`, 'g'), DONE = />\x1b\[K/g;
/** Parte da resposta que é deste comando: do eco dele até o último prompt. */
export function ownReply(raw: string, text: string): string {
  const at = [...raw.matchAll(DONE)].at(-1), all = clean(at ? raw.slice(0, at.index! + 1) : raw), i = all.indexOf(`Executing : ${text.split(' ')[0]}`); return i > 0 ? all.slice(i) : all;
}
/** Junta valores seguidos em uma linha só, para o envio de sequences longas não levar minutos. */
export const packValues = (lines: string[], max = 10): string[] => {
  const out: string[] = []; let n = 0;
  for (const l of lines) { if (/^Fixture [^;]+; Attribute /.test(l) && n && n < max) { out[out.length - 1] += `; ${l}`; n++; } else { out.push(l); n = /^Fixture [^;]+; Attribute /.test(l) ? 1 : 0; } }
  return out;
};
/** Única porta de saída para a mesa. Uma fila, uma resposta por comando, nada é reenviado sozinho. */
export class MaLink extends EventEmitter {
  info: LinkInfo = { state: 'offline', host: '127.0.0.1', port: 30000, user: 'administrator', loginVerified: false, mode: 'sim', streamErrors: 0 };
  private sock?: net.Socket; private buf = ''; private queue: Job[] = []; private cur?: Job; private password = '';
  private quietT?: NodeJS.Timeout; private limitT?: NodeJS.Timeout; private retryT?: NodeJS.Timeout; private keepT?: NodeJS.Timeout;
  private wanted = false; private tries = 0; private misses = 0; private frame = new Map<string, string>(); private frameBusy = false; private epoch = 0;
  private o: Required<LinkOptions>;
  constructor(o: LinkOptions = {}) { super(); this.o = { timeout: 3000, retryBase: 1000, maxRetries: 6, keepAlive: 10000, ...o }; }

  private set(p: Partial<LinkInfo>) { this.info = { ...this.info, ...p }; this.emit('state', this.info); }
  private log(r: CmdResult) { this.emit('log', r); return r; }
  private eye: { blocks: number[] } | null = null;
  /** Liga, ajusta ou desliga a leitura do que sai da mesa. Só lê: não muda nada no show. */
  mirror(blocks: number[] | null): string | null {
    if (!blocks) { this.eye = null; return null; }
    if (!Array.isArray(blocks) || blocks.length > 512 || blocks.some(b => !Number.isInteger(b) || b < 0 || b > 1023)) return 'Endereços inválidos.';
    if (this.info.mode === 'sim') return 'Passe para o modo Teste ou Real para ver a mesa.'; if (this.info.state !== 'online') return 'Sem conexão com a mesa.';
    if (this.eye) this.eye.blocks = blocks; else { this.eye = { blocks }; void this.watch(this.eye); } return null;
  }
  /** Divide a conexão com os comandos, um de cada vez. Com duas conexões ao mesmo tempo, a mesa deixa comandos sem resposta. */
  private async watch(eye: { blocks: number[] }) {
    // A mesa repete as respostas para todas as conexões do usuário: o código precisa ser só desta.
    const me = `LP${Math.random().toString(36).slice(2, 6)}z`; let n = 0, misses = 0;
    while (this.eye === eye) {
      const t = Date.now(), frame: DmxFrame = []; let whole = true;
      for (const [a, b] of runs(eye.blocks)) {
        const tag = `${me}${(n++).toString(36)}`, size = b - a + 1; const r = await this.push(readCommand(tag, a, b), 'Leitura da saída', 0, true, true, x => parseFrame(clean(x), tag).size === size);
        if (this.eye !== eye) return; const got = parseFrame(r.reply, tag); frame.push(...got); if (got.size < size) { whole = false; break; }
      }
      misses = whole ? 0 : misses + 1; if (frame.length) this.emit('dmx', frame); if (misses >= 5) { this.eye = null; this.emit('mirrorend', 'A mesa parou de responder à leitura.'); return; }
      await new Promise(r => setTimeout(r, Math.max(20, 60 - (Date.now() - t))));
    }
  }
  setMode(mode: LinkMode) { if (mode === 'sim' && this.eye) { this.mirror(null); this.emit('mirrorend', ''); } if (mode !== 'real') this.frame.clear(); this.set({ mode }); }

  async connect(host: string, port: number, user: string, password: string): Promise<LinkInfo> {
    this.disconnect(); this.wanted = true; this.tries = 0; this.password = password;
    this.set({ host, port, user, state: 'connecting', loginVerified: false, message: undefined, streamErrors: 0 });
    try { await this.open(); } catch (e) { this.wanted = false; this.drop(); this.set({ state: 'offline', message: friendly(e as Error, host, port) }); }
    return this.info;
  }
  disconnect() { this.wanted = false; clearTimeout(this.retryT); this.drop(); this.set({ state: 'offline', loginVerified: false, message: undefined }); }

  private drop() {
    if (this.eye) { this.mirror(null); this.emit('mirrorend', 'A conexão com a mesa caiu.'); }
    this.epoch++; clearInterval(this.keepT); clearTimeout(this.quietT); clearTimeout(this.limitT);
    const s = this.sock; this.sock = undefined; s?.removeAllListeners(); s?.on('error', () => {}); s?.destroy();
    this.frame.clear(); this.frameBusy = false; this.buf = '';
    const lost = [...(this.cur ? [this.cur] : []), ...this.queue], sent = this.cur; this.cur = undefined; this.queue = [];
    for (const j of lost) j.done(res(j.shown, j === sent ? 'unverified' : 'blocked', '', j === sent ? 'A conexão caiu antes da resposta. Confira na mesa se o comando foi executado.' : 'Não enviado: a conexão caiu.'));
  }
  private open() {
    const { host, port, user } = this.info, epoch = this.epoch;
    return new Promise<void>((ok, fail) => {
      const s = net.connect({ host, port }); s.setNoDelay(true); s.setKeepAlive(true, 5000); this.sock = s;
      const to = setTimeout(() => fail(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), 5000);
      s.on('data', d => this.onData(d as Buffer));
      s.once('error', e => { clearTimeout(to); fail(e); });
      s.on('close', () => { clearTimeout(to); fail(new Error('closed')); if (epoch === this.epoch && this.info.state === 'online') this.lost(); });
      s.once('connect', async () => {
        clearTimeout(to);
        await new Promise(r => setTimeout(r, 250)); this.buf = '';
        if (epoch !== this.epoch) return fail(new Error('closed'));
        const q = (v: string) => v.replace(/["\r\n]/g, '');
        const r = await this.push(`Login "${q(user)}" "${q(this.password)}"`, `Login "${q(user)}" "***"`);
        if (epoch !== this.epoch) return fail(new Error('closed'));
        if (r.status === 'error') return fail(Object.assign(new Error(r.error), { code: 'ELOGIN' }));
        if (r.status !== 'ok') return fail(Object.assign(new Error('sem resposta'), { code: 'ENOREPLY' }));
        this.tries = 0; this.misses = 0;
        this.set({ state: 'online', loginVerified: /logged in/i.test(r.reply), message: undefined });
        this.keepT = setInterval(() => { if (!this.cur && !this.queue.length) void this.push('Version', 'Version (verificação de conexão)', 40, false, true); }, this.o.keepAlive);
        ok();
      });
    });
  }
  private lost() {
    this.drop(); if (!this.wanted) return;
    if (++this.tries > this.o.maxRetries) { this.wanted = false; return this.set({ state: 'offline', loginVerified: false, message: 'Não foi possível reconectar. Verifique a rede e conecte de novo.' }); }
    this.set({ state: 'reconnecting', loginVerified: false, message: `Conexão perdida. Tentativa ${this.tries} de ${this.o.maxRetries}.` });
    this.retryT = setTimeout(() => { this.open().catch(() => { if (this.wanted) this.lost(); }); }, Math.min(15000, this.o.retryBase * 2 ** (this.tries - 1)));
  }
  private onData(d: Buffer) {
    // Negociação Telnet: recusa todas as opções e remove os bytes de controle.
    const out: number[] = [], reply: number[] = [];
    for (let i = 0; i < d.length; i++) {
      if (d[i] !== 255) { out.push(d[i]); continue; }
      const c = d[++i];
      if (c === 255) out.push(255);
      else if (c === 250) { while (i < d.length && !(d[i] === 255 && d[i + 1] === 240)) i++; i++; }
      else if (c >= 251 && c <= 254) { const o = d[++i]; if (c === 251) reply.push(255, 254, o); if (c === 253) reply.push(255, 252, o); }
    }
    if (reply.length) this.sock?.write(Buffer.from(reply));
    const old = this.buf; this.buf += Buffer.from(out).toString('utf8');
    if (!this.cur?.full) { this.buf = this.buf.replace(NOISE, ''); if (this.buf === old) return; }
    if (!this.cur) { this.buf = this.buf.slice(-4000); return; }
    clearTimeout(this.quietT); if (this.cur.full) { if (this.cur.full(this.buf)) this.finish(true); return; }
    DONE.lastIndex = 0; const ready = DONE.test(this.buf) || PROMPT.test(clean(this.buf));
    this.quietT = setTimeout(() => this.finish(true), ready ? this.cur.quiet : 600);
  }
  private finish(answered: boolean) {
    const j = this.cur; if (!j) return; clearTimeout(this.quietT); clearTimeout(this.limitT); this.cur = undefined;
    const reply = j.full ? clean(this.buf) : ownReply(this.buf, j.text); this.buf = ''; const err = parseError(reply);
    if (answered && reply) this.misses = 0; else if (!j.full) this.misses++;
    j.done(!answered || !reply ? res(j.shown, 'unverified', reply, 'A mesa não respondeu a tempo.') : err ? res(j.shown, 'error', reply, err) : res(j.shown, 'ok', reply));
    if (this.misses >= 3 && this.info.state === 'online') return this.lost();
    this.next();
  }
  private next() {
    if (this.cur || !this.sock) return; const j = this.queue.shift(); if (!j) return;
    this.cur = j; this.buf = ''; this.sock.write(j.text + '\r\n'); this.limitT = setTimeout(() => this.finish(false), j.timeout);
  }
  private push(text: string, shown = text, quiet = 30, stream = false, silent = false, full?: Job['full']): Promise<CmdResult> {
    return new Promise(done => { this.queue.push({ text, shown, quiet, timeout: stream ? 800 : this.o.timeout, stream, full, done: r => { if (!stream && !silent) this.log(r); done(r); } }); this.next(); });
  }
  private gate(cmd: string, confirmed: boolean): CmdResult | null {
    const v = validateCommand(cmd);
    if (v.error) return res(cmd, 'blocked', '', v.error);
    if (this.info.mode === 'sim') return res(cmd, 'simulated', 'Modo simulação: nada foi enviado.');
    if (this.info.mode === 'test' && !isQuery(cmd)) return res(cmd, 'blocked', '', 'Modo teste: só consultas são enviadas.');
    if (v.critical && !confirmed) return res(cmd, 'blocked', '', 'Comando crítico: precisa de confirmação.');
    if (this.info.state !== 'online') return res(cmd, 'blocked', '', 'Sem conexão com a mesa.');
    return null;
  }
  /** Envia em ordem e para no primeiro erro. */
  async send(cmds: string[], confirmed = false): Promise<CmdResult[]> {
    const out: CmdResult[] = [];
    for (const c of cmds) { const g = this.gate(c, confirmed); const r = g ? this.log(g) : await this.push(c.trim()); out.push(r); if (!['ok', 'simulated'].includes(r.status)) break; }
    return out;
  }
  /** Cria um objeto na mesa: confere se o número está livre, envia e confere se passou a existir. */
  async create(b: Block, overwrite = false): Promise<{ status: 'created' | 'exists' | 'failed' | 'simulated'; detail: string }> {
    if (!b.lines.length) return { status: 'failed', detail: b.warnings[0] ?? 'Nada para enviar.' };
    if (this.info.mode === 'sim') { await this.send(b.lines); return { status: 'simulated', detail: `${b.lines.length} comandos simulados.` }; }
    if (this.info.mode === 'test') return { status: 'failed', detail: 'O modo teste só permite consultas.' };
    if (this.info.state !== 'online') return { status: 'failed', detail: 'Sem conexão com a mesa.' };
    const look = async (ref = b.ref) => { const r = await this.push(`List ${ref}`); return r.status === 'unverified' ? null : objectExists(r.reply); };
    // A mesa aceita, sem avisar, um preset ou efeito que não existe. Por isso as dependências são conferidas antes.
    for (const n of b.needs) if ((await look(n)) === false) return { status: 'failed', detail: `${n} não existe na mesa. Crie-o antes.` };
    const before = await look();
    if (before === null) return { status: 'failed', detail: 'A mesa não respondeu à consulta. Nada foi enviado.' };
    let lines = b.lines;
    if (before) {
      if (!overwrite) return { status: 'exists', detail: `${b.ref} já existe na mesa.` };
      if (!/^(Group|Preset) /.test(b.ref)) return { status: 'failed', detail: `${b.ref} já existe. Escolha um número livre.` };
      lines = lines.map(l => (l.startsWith('Store ') ? `${l} /o` : l));
    }
    for (const l of packValues(lines)) { const r = await this.push(l); if (r.status !== 'ok') return { status: 'failed', detail: `"${l}": ${r.error}` }; }
    return (await look()) ? { status: 'created', detail: `${b.ref} criado e conferido.` } : { status: 'failed', detail: `A mesa não confirmou ${b.ref}.` };
  }
  /** Controle contínuo: só o valor mais novo de cada atributo segue para a mesa. */
  stream(lines: string[]) {
    if (this.info.mode !== 'real' || this.info.state !== 'online') return;
    for (const l of lines) this.frame.set(l.replace(/ At [-\d.]+$/, ''), l);
    void this.pump();
  }
  private async pump() {
    if (this.frameBusy) return; this.frameBusy = true; const epoch = this.epoch;
    while (this.frame.size && epoch === this.epoch) {
      const keys = [...this.frame.keys()].slice(0, 24), text = keys.map(k => this.frame.get(k)!).join('; '); keys.forEach(k => this.frame.delete(k));
      const t = Date.now(), r = await this.push(text, text, 5, true);
      if (r.status !== 'ok' && epoch === this.epoch) {
        this.set({ streamErrors: this.info.streamErrors + 1 }); this.log(r);
        if (this.info.streamErrors >= 5) { this.frame.clear(); this.emit('streamfail', r.error); break; }
      } else if (this.info.streamErrors) this.set({ streamErrors: 0 });
      await new Promise(r => setTimeout(r, Math.max(0, 40 - (Date.now() - t))));
    }
    if (epoch === this.epoch) this.frameBusy = false;
  }
  /** Libera atributos: descarta valores pendentes para que nada volte depois do Off. */
  async release(lines: string[]): Promise<CmdResult[]> { this.frame.clear(); return this.send(lines, true); }
  /** Parada de emergência: descarta a fila e envia só a liberação. */
  async panic(release: string[]): Promise<CmdResult[]> {
    this.frame.clear(); const q = this.queue; this.queue = [];
    q.forEach(j => j.done(res(j.shown, 'blocked', '', 'Cancelado pela parada de emergência.')));
    this.set({ streamErrors: 0 });
    const out: CmdResult[] = []; for (const l of release) { const g = this.gate(l, true); out.push(g ? this.log(g) : await this.push(l)); }
    return out;
  }
}
function friendly(e: Error & { code?: string }, host: string, port: number): string {
  const where = `${host}:${port}`;
  switch (e.code) {
    case 'ECONNREFUSED': return `${where} recusou a conexão. Na mesa, ative Setup > Console > Global Settings > Telnet: Login Enabled.`;
    case 'ETIMEDOUT': case 'EHOSTUNREACH': case 'ENETUNREACH': return `${where} não respondeu. Confira o IP, o cabo de rede e o firewall.`;
    case 'ENOTFOUND': return `Endereço não encontrado: ${host}.`;
    case 'ELOGIN': return `A mesa recusou o login: ${e.message}. Usuário e senha diferenciam maiúsculas.`;
    case 'ENOREPLY': return `${where} aceitou a conexão, mas não respondeu ao login. Confira se a porta é a do Telnet (30000).`;
    default: return `Falha ao conectar em ${where}: ${e.message}`;
  }
}

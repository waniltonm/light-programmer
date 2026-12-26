import dns from 'node:dns/promises';
import net from 'node:net';
import os from 'node:os';

/** Mesa encontrada na rede. here: está neste computador. */
export interface FoundDesk { host: string; port: number; name: string; via: string; here: boolean }
type Nic = { address: string; netmask: string; family: string; internal: boolean };
const toNum = (ip: string) => ip.split('.').reduce((a, x) => a * 256 + +x, 0), toIp = (n: number) => [24, 16, 8, 0].map(s => Math.floor(n / 2 ** s) % 256).join('.');
const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
/** Endereços vizinhos deste computador. Só redes locais; em redes grandes, só os 254 mais próximos. */
export function neighbors(nics: Record<string, Nic[] | undefined>): { host: string; via: string }[] {
  const out = new Map<string, string>(), own = new Set(Object.values(nics).flatMap(a => a ?? []).map(a => a.address));
  for (const [via, list] of Object.entries(nics)) for (const a of list ?? []) {
    if (a.family !== 'IPv4' || a.internal || !isPrivate(a.address)) continue;
    const size = Math.min(1024, 2 ** 32 - toNum(a.netmask)), span = 2 ** 32 - toNum(a.netmask) > 1024 ? 256 : size, base = Math.floor(toNum(a.address) / span) * span;
    for (let i = 1; i < span - 1; i++) { const h = toIp(base + i); if (!own.has(h) && !out.has(h)) out.set(h, via); }
  }
  return [...out].map(([host, via]) => ({ host, via }));
}
/** A grandMA2 se apresenta com o logotipo em letras e pede login. Nenhum comando é enviado. */
export const isDesk = (hello: string) => /MMMMMMMM\s+MMMMMMMM/.test(hello) && /Please login/i.test(hello);
function knock(host: string, port: number, wait: number): Promise<boolean> {
  return new Promise(ok => {
    let hello = '', t: NodeJS.Timeout; const s = net.connect({ host, port }), end = (v: boolean) => { clearTimeout(t); s.destroy(); ok(v); }; t = setTimeout(() => end(false), wait);
    s.setEncoding('latin1'); s.once('connect', () => { clearTimeout(t); t = setTimeout(() => end(isDesk(hello)), 2000); }); s.on('data', d => { hello = (hello + d).slice(0, 8000); if (isDesk(hello)) end(true); }); s.once('error', () => end(false)); s.once('close', () => end(isDesk(hello)));
  });
}
const nameOf = (host: string): Promise<string> => Promise.race([dns.lookupService(host, 0).then(r => (r.hostname === host ? '' : r.hostname.split('.')[0]), () => ''), new Promise<string>(r => setTimeout(() => r(''), 1500))]);
/** Procura mesas com o Telnet ligado na rede deste computador. */
export async function findDesks(port = 30000, only?: string[], wait = 700): Promise<FoundDesk[]> {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta inválida.');
  const list = only ? only.map(host => ({ host, via: '' })) : [{ host: '127.0.0.1', via: '' }, ...neighbors(os.networkInterfaces() as Record<string, Nic[]>)], found: FoundDesk[] = [], queue = [...list];
  await Promise.all(Array.from({ length: 128 }, async () => { for (let x = queue.shift(); x; x = queue.shift()) if (await knock(x.host, port, wait)) { const here = x.host.startsWith('127.'); found.push({ ...x, port, here, name: here ? '' : await nameOf(x.host) }); } }));
  return found.sort((a, b) => +b.here - +a.here || toNum(a.host) - toNum(b.host));
}

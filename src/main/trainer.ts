import net from 'node:net';
import { splitCommands } from '../shared/ma.ts';
/** Mesa de treino: imita o diálogo Telnet para praticar e testar. NÃO reproduz a grandMA2 real. */
export function startTrainer(port = 0, opt: { password?: string } = {}): Promise<{ port: number; log: string[]; objects: Map<string, string>; close: () => void; dropAll: () => void; mute: boolean; dmx: Uint8Array }> {
  const objects = new Map<string, string>(), log: string[] = [], socks = new Set<net.Socket>();
  const norm = (s: string) => s.replace(/\bEffect 1\.(\d+)/i, 'Effect $1').replace(/\bMacro 1\.(\d+)/i, 'Macro $1').replace(/^Cue (\S+) (Sequence \d+)$/i, '$2 Cue $1');
  for (let i = 1; i <= 24; i++) objects.set(`Fixture ${i}`, `Aparelho ${i}`);
  for (const [k, v] of [['Group 1', 'Beams'], ['Group 2', 'Wash'], ['Preset 2.1', 'Centro'], ['Preset 4.1', 'Azul'], ['Effect 1', 'Circle'], ['Sequence 1', 'Main'], ['Macro 1', 'Clear'], ['Executor 1', 'Main']]) objects.set(k, v);
  const run = (c: string): string => {
    let m: RegExpMatchArray | null;
    if ((m = c.match(/^Login "([^"]*)" "([^"]*)"/i))) return opt.password !== undefined && m[2] !== opt.password ? 'Error #1: LOGIN FAILED' : `Logged in as User '${m[1]}'`;
    if (/^Version/i.test(c)) return 'Mesa de treino do Light Programmer';
    if ((m = c.match(/^List (\w+)\s*(.*)$/i))) {
      const key = norm(`${m[1]} ${m[2]}`.trim()), rows = [...objects].filter(([k]) => k === key || (!m![2] && k.toLowerCase().startsWith(m![1].toLowerCase() + ' ') && !/ Cue /.test(k)));
      return rows.length ? rows.map(([k, v]) => `${k.replace(/ (?=\S+$)/, '  ')}  ${v}`).join('\r\n') : 'WARNING, NO OBJECTS FOUND FOR LIST';
    }
    if ((m = c.match(/^Store (.+?)((?: \/\S+)*)$/i))) {
      const k = norm(m[1]), q = k.match(/^(Effect \d+)\.(\d+)$/); if (q && !objects.has(q[1])) return 'Error #14: OBJECT DOES NOT EXIST'; const s = k.match(/^(Sequence \d+) Cue/i); if (s) objects.set(s[1], objects.get(s[1]) ?? '');
      objects.set(k, objects.get(k) ?? ''); return '';
    }
    if ((m = c.match(/^Label (.+?) "([^"]*)"$/i))) { const k = norm(m[1]); if (!objects.has(k)) return 'Error #14: OBJECT DOES NOT EXIST'; objects.set(k, m[2]); return ''; }
    if ((m = c.match(/^(?:SelFix )?(Fixture|Group) ([\d+ ]+)/i))) { for (const n of m[2].split('+')) if (!objects.has(`${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${n.trim()}`)) return 'Error #14: OBJECT DOES NOT EXIST'; return ''; }
    if ((m = c.match(/^Dmx (\d+)\.(\d+) At ([\d.]+)$/i))) { state.dmx[(+m[1] - 1) * 512 + +m[2] - 1] = Math.round(+m[3] * 2.55); return ''; }
    if (/^(Assign|Clear|Off|On|Go|Goto|At|Attribute|SelFix|Macro|Release|Blackout|Highlight|Set)/i.test(c)) return '';
    if ((m = c.match(/^LUA ".*for b=(\d+),(\d+) do.*feedback\('(\w+):'/i))) { const a = +m[1], t = m[3]; return Array.from({ length: +m[2] - a + 1 }, (_, i) => `${t}:${a + i}:${Buffer.from(state.dmx.slice((a + i) * 128, (a + i + 1) * 128)).toString('hex')}#`).join('\r\n'); }
    return 'Error #1: UNKNOWN COMMAND';
  };
  const state = { mute: false, dmx: new Uint8Array(131072) };
  return new Promise((ok, fail) => {
    const srv = net.createServer(s => {
      socks.add(s); s.on('close', () => socks.delete(s)); s.on('error', () => {}); let b = '', logged = false;
      s.write(Buffer.from([255, 251, 1])); s.write('\x1b[32mMesa de treino\x1b[0m\r\nPlease login !\r\n[Channel]>');
      s.on('data', d => {
        if (state.mute) return; b += d.toString('latin1').replace(/\xff[\xfb-\xfe]./g, ''); let i: number;
        while ((i = b.indexOf('\r\n')) >= 0) {
          const line = Buffer.from(b.slice(0, i), 'latin1').toString('utf8'); b = b.slice(i + 2); if (!line.trim()) { s.write('\r\n[Channel]>'); continue; }
          log.push(line); let out = '';
          for (const c of splitCommands(line)) { const r = logged || /^login/i.test(c) ? run(c) : 'Error #9: PLEASE LOGIN'; if (/^Logged in/.test(r)) logged = true; out += `\x1b[36mExecuting : ${c.replace(/^(Login "[^"]*") .*/i, '$1')}\x1b[0m\r\n${r ? r + '\r\n' : ''}`; }
          s.write(`${out}[Channel]>\x1b[K`); for (const o of socks) if (o !== s) o.write(out);
        }
      });
    });
    srv.once('error', fail);
    srv.listen(port, '127.0.0.1', () => ok(Object.assign(state, { port: (srv.address() as net.AddressInfo).port, log, objects, close: () => { socks.forEach(s => s.destroy()); srv.close(); }, dropAll: () => socks.forEach(s => s.destroy()) })));
  });
}

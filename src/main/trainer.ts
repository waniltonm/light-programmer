import net from 'node:net';
import { splitCommands } from '../shared/ma.ts';
export interface TrainType { no: number; name: string; short: string; maker: string; foot: number; mode: string; tree?: string }
export interface TrainFix { fid: number; name: string; no: number; dmx: number; pos?: number[]; rot?: number[] }
/** Um tipo de exemplo, no formato em que o onPC 3.9 descreve os dele. */
const SPOT = [['0~CMD_FIXTURE_TYPE~'], ['1~CMD_DMX_MODULE_COLLECT~'], ['2~CMD_DMX_MODULE~', 'No.=1', 'Name=Main Module', 'BeamAngle=3.00', 'Class=Headmover', 'Beam=Wash'],
  ['3~CMD_CHANNEL_TYPE~', 'Attrib=PAN (Pan)', 'Break=1', 'Coarse=1', 'Fine=2', 'Default=0.00'], ['4~CMD_CHANNEL_FUNCTION~', 'SubAttrib=PAN', 'Wheel=None', 'From=-270.00', 'To=270.00', 'From|DMX=0', 'To|DMX=65535'],
  ['3~CMD_CHANNEL_TYPE~', 'Attrib=TILT (Tilt)', 'Break=1', 'Coarse=3', 'Default=0.00'], ['4~CMD_CHANNEL_FUNCTION~', 'SubAttrib=TILT', 'Wheel=None', 'From=-135.00', 'To=135.00', 'From|DMX=0', 'To|DMX=255'],
  ['3~CMD_CHANNEL_TYPE~', 'Attrib=DIM (Dim)', 'Break=1', 'Coarse=4', 'Default=0.00'], ['4~CMD_CHANNEL_FUNCTION~', 'SubAttrib=DIM', 'Wheel=None', 'From=0.00', 'To=100.00', 'From|DMX=0', 'To|DMX=255'],
  ['3~CMD_CHANNEL_TYPE~', 'Attrib=COLOR1 (C1)', 'Break=1', 'Coarse=5', 'Default=0.00'], ['4~CMD_CHANNEL_FUNCTION~', 'SubAttrib=COLOR1', 'Wheel=C1 - Select 1', 'From=0.00', 'To=50.00', 'From|DMX=0', 'To|DMX=127'], ['5~CMD_CHANNEL_SET~', 'Name=open', 'From=0.00', 'To=25.00', 'From|DMX=0', 'To|DMX=63', 'Slot|No=1'], ['5~CMD_CHANNEL_SET~', 'Name=red', 'From=25.00', 'To=50.00', 'From|DMX=64', 'To|DMX=127', 'Slot|No=2'], ['4~CMD_CHANNEL_FUNCTION~', 'SubAttrib=COLOR1_SPIN', 'Wheel=None', 'From=50.00', 'To=100.00', 'From|DMX=128', 'To|DMX=255'],
  ...[1, 2, 3].flatMap(i => [['3~CMD_CHANNEL_TYPE~', `Attrib=COLORRGB${i} (${'RGB'[i - 1]})`, 'Break=1', `Coarse=${5 + i}`, 'Default=100.00'], ['4~CMD_CHANNEL_FUNCTION~', `SubAttrib=COLORRGB${i}`, 'Wheel=None', 'From=100.00', 'To=0.00', 'From|DMX=0', 'To|DMX=255']]),
  ['1~CMD_DMX_MODULE_INSTANCE_COLLECT~'], ['2~CMD_DMX_MODULE_INSTANCE~', 'No.=1', 'Module|Type=Main Module', 'Patch=1'], ['1~CMD_WHEEL_COLLECT~'], ['2~CMD_WHEEL~', 'No.=1', 'Name=C1 - Select', 'SubAttrib=COLOR1'], ['3~CMD_WHEEL_SLOT~', 'No.=1', 'Media Name=open', 'Color=255 255 255'], ['3~CMD_WHEEL_SLOT~', 'No.=2', 'Media Name=red', 'Color=178 33 38']].map(([h, ...p]) => h + p.join('\t')).join('\n');
/** Mesa de treino: imita o diálogo Telnet para praticar e testar. NÃO reproduz a grandMA2 real. */
export function startTrainer(port = 0, opt: { password?: string } = {}): Promise<{ port: number; log: string[]; objects: Map<string, string>; close: () => void; dropAll: () => void; mute: boolean; dmx: Uint8Array; types: TrainType[]; patch: TrainFix[]; inSetup: boolean; macros: Map<number, { cmd: string; wait: string }[]>; execs: Map<string, { seq: number; fn: Record<string, string>; on?: boolean }> }> {
  const objects = new Map<string, string>(), log: string[] = [], socks = new Set<net.Socket>();
  const norm = (s: string) => s.replace(/\bEffect 1\.(\d+)/i, 'Effect $1').replace(/\bMacro 1\.(\d+)/i, 'Macro $1').replace(/^Cue (\S+) (Sequence \d+)$/i, '$2 Cue $1');
  for (let i = 1; i <= 24; i++) objects.set(`Fixture ${i}`, `Aparelho ${i}`);
  for (const [k, v] of [['Group 1', 'Beams'], ['Group 2', 'Wash'], ['Preset 2.1', 'Centro'], ['Preset 4.1', 'Azul'], ['Effect 1', 'Circle'], ['Sequence 1', 'Main'], ['Macro 1', 'Clear'], ['Executor 1', 'Main']]) objects.set(k, v);
  let file: { path: string; hex: string } | null = null, dest = ''; const files = new Map<string, string>(), tab = (r: (string | number)[], w: number[]) => r.map((x, i) => String(x).padEnd(w[i])).join('  ');
  const patchCmd = (c: string): string | null => {
    let m: RegExpMatchArray | null;
    if (/^Version/i.test(c)) return 'Mesa de treino do Light Programmer\r\nConsole onPC 3.9.63.11';
    if (/^List FixtureType$/i.test(c) || (dest === 'setup/3' && /^List$/i.test(c))) { const w = [16, 4, 26, 18, 14, 10, 13, 10, 12, 5, 6]; return [tab(['', 'No.', 'LongName', 'ShortName', 'Manufacturer', 'ShortManu', 'DMXFootprint', 'Instances', 'Mode', 'Used', 'Model'], w), ...state.types.map(t => tab([`FixtureType ${t.no}`, t.no, t.name, t.short, t.maker, t.maker, t.foot, 1, t.mode, 0, '[auto]'], w))].join('\r\n'); }
    if (/^List Fixture$/i.test(c) && state.patch.length) return state.patch.map(f => { const t = state.types.find(x => x.no === f.no)!; return `Fixture ${f.fid} ${f.name}  ${f.fid}  -  ${t.no} ${t.name} ${t.mode}  ${Math.floor((f.dmx - 1) / 512) + 1}.${String(((f.dmx - 1) % 512) + 1).padStart(3, '0')}  No  0.00  0.00  0.00  (1)`; }).join('\r\n');
    if ((m = c.match(/^List Fixture (\d+)\.1$/i)) && state.patch.length) { const f = state.patch.find(x => x.fid === +m![1]), t = f && state.types.find(x => x.no === f.no); return f && t ? `SubFixture ${f.fid} ${f.fid}  -  ${f.name}  ${t.no} ${t.name} ${t.mode}  ${Math.floor((f.dmx - 1) / 512) + 1}.${String(((f.dmx - 1) % 512) + 1).padStart(3, '0')}  On  Off  Off  Off  Off  0.00  0.00  Off  No  255 255 255  ${[...(f.pos ?? [0, 0, 0]), ...(f.rot ?? [0, 0, 0])].map(v => v.toFixed(2)).join('  ')}  No  (1)` : 'WARNING, NO OBJECTS FOUND FOR LIST'; }
    if ((m = c.match(/^(Move|Rotate)3D Fixture (\d+) At (\S+) (\S+) (\S+)$/i))) { const f = state.patch.find(x => x.fid === +m![2]); if (!f) return `WARNING, NO OBJECTS FOUND FOR ${m[1].toUpperCase()}3D`; f[/^move/i.test(m[1]) ? 'pos' : 'rot'] = m.slice(3, 6).map(Number); return ''; }
    if ((m = c.match(/^ChangeDest (.+)$/i))) { if (m[1] === '/') dest = ''; else if (m[1] === '..') dest = dest.replace(/\/?[^/]*$/, ''); else if (/^EditSetup$/i.test(m[1])) { if (state.inSetup) return 'Error #22: CANNOT ENTER DESTINATION'; dest = 'setup'; } else dest += `/${m[1]}`; return ''; }
    if (dest === 'setup/4' && /^List$/i.test(c)) return 'Layer 1  Auto-Created';
    if ((m = c.match(/^Import "([^"]+)" At (\d+)$/i))) {
      const x = files.get(`${dest === 'setup/3' ? 'library' : 'fixture_layers'}/${m[1]}.xml`); if (!/^setup\/[34]$/.test(dest)) return 'Error #16: RESIZE FORBIDDEN'; if (!x) return 'Error #28: FILE NOT FOUND'; const at = (k: string, s: string) => new RegExp(`${k}="([^"]*)"`).exec(s)?.[1] ?? '';
      if (dest === 'setup/3') { const h = /<FixtureType [^>]*>/.exec(x)![0]; state.types.push({ no: +m[2], name: at('name', h), short: /<short_name>([^<]*)/.exec(x)![1], maker: /<manufacturer>([^<]*)/.exec(x)![1], foot: Math.max(...[...x.matchAll(/(?:coarse|fine)="(\d+)"/g)].map(q => +q[1])), mode: at('mode', h) }); }
      else for (const q of x.matchAll(/<Fixture index[^>]*>[\s\S]*?<\/Fixture>/g)) state.patch.push({ fid: +at('fixture_id', q[0]), name: at('name', q[0]), no: +/<No>(\d+)/.exec(q[0])![1], dmx: +/<Address>(\d+)/.exec(q[0])![1], pos: ['x', 'y', 'z'].map(k => +at(k, /<Location[^>]*>/.exec(q[0])?.[0] ?? '')) });
      return '';
    }
    if ((m = c.match(/^LUA "LPw=io\.open\(gma\.show\.getvar\('PATH'\)\.\.'\/([^']+)'/))) { file = { path: m[1], hex: '' }; return ''; }
    if ((m = c.match(/^LUA "LPh\('([0-9a-f]*)'\)"$/)) && file) { file.hex += m[1]; return ''; }
    if (/^LUA "LPw:close/.test(c) && file) { files.set(file.path, Buffer.from(file.hex, 'hex').toString('utf8')); return `LPSIZE${file.hex.length / 2}`; }
    if ((m = c.match(/^LUA "os\.remove.*'\/([^']+)'\)"$/))) { files.delete(m[1]); return ''; }
    if (/^LUA "LPo=/.test(c)) return ''; if ((m = c.match(/^LUA "function LPd.*feedback\('(\w+)@'/))) { tag = m[1]; return ''; }
    if ((m = c.match(/^LUA "local h=LPo\.handle\('FixtureType (\d+)'/))) return [...(state.types.find(t => t.no === +m![1])?.tree?.split('\n').map(l => `${tag}@${l}`) ?? []), `${tag}@end#`].join('\r\n');
    return null;
  };
  let tag = '', picked = false;
  const run = (c: string): string => {
    const own = patchCmd(c); if (own !== null) return own; let m: RegExpMatchArray | null;
    if ((m = c.match(/^Login "([^"]*)" "([^"]*)"/i))) return opt.password !== undefined && m[2] !== opt.password ? 'Error #1: LOGIN FAILED' : `Logged in as User '${m[1]}'`;
    // Executores com página, como o onPC 3.9.63.11 responde.
    if ((m = c.match(/^(?:List|Assign|Delete) .*?(?:Executor|ExecButton\d|Fader) (\d+)\.\d+/i)) && m[1] !== '1' && !objects.has(`Page ${m[1]}`)) return 'Error #14: OBJECT DOES NOT EXIST';
    if ((m = c.match(/^List Executor (\d+)\.(\d+)(?: Thru \d+\.(\d+))?$/i))) { const rows = [...state.execs].filter(([k]) => { const [p, n] = k.split('.').map(Number); return p === +m![1] && n >= +m![2] && n <= +(m![3] ?? m![2]); }); return rows.length ? rows.map(([k, x]) => `Exec ${k}  No.=${k} Name=${objects.get(`Sequence ${x.seq}`) || 'Sequ'} Sequence=Seq ${x.seq}(2) Width=1 SwopProtect=off`).join('\r\n') : 'WARNING, NO OBJECTS FOUND FOR LIST'; }
    if ((m = c.match(/^Assign Sequence (\d+) At Executor (\d+\.\d+)$/i))) { if (!objects.has(`Sequence ${m[1]}`)) return 'Error #14: OBJECT DOES NOT EXIST'; state.execs.set(m[2], { seq: +m[1], fn: {} }); return ''; }
    if ((m = c.match(/^Assign (\w+) At (ExecButton\d|Fader) (\d+\.\d+)$/i))) { const x = state.execs.get(m[3]); if (!x) return 'Error #14: OBJECT DOES NOT EXIST'; x.fn[m[2]] = m[1]; return ''; }
    if ((m = c.match(/^Delete Executor (\d+\.\d+) \/nc$/i))) return state.execs.delete(m[1]) ? '' : 'Error #14: OBJECT DOES NOT EXIST';
    if ((m = c.match(/^Off Dmx (\d+)\.(\d+)(?: Thru \d+\.(\d+))?$/i))) { for (let i = +m[2]; i <= +(m[3] ?? m[2]); i++) state.dmx[(+m[1] - 1) * 512 + i - 1] = 0; return ''; }
    if ((m = c.match(/^List (\w+)\s*(.*)$/i))) {
      const key = norm(`${m[1]} ${m[2]}`.trim()), rows = [...objects].filter(([k]) => k === key || (!m![2] && k.toLowerCase().startsWith(m![1].toLowerCase() + ' ') && !/ Cue /.test(k)));
      return rows.length ? rows.map(([k, v]) => `${k.replace(/ (?=\S+$)/, '  ')}  ${v}`).join('\r\n') : 'WARNING, NO OBJECTS FOUND FOR LIST';
    }
    if ((m = c.match(/^Store Macro 1\.(\d+)\.(\d+)(?: Thru 1\.\d+\.(\d+))?$/i))) { if (!objects.has(`Macro ${m[1]}`)) return 'Error #14: OBJECT DOES NOT EXIST'; const l = state.macros.get(+m[1]) ?? []; for (let i = +m[2]; i <= +(m[3] ?? m[2]); i++) l[i - 1] = { cmd: '', wait: '' }; state.macros.set(+m[1], l); return ''; }
    // Como o onPC, corta o texto na primeira aspa interna.
    if ((m = c.match(/^Assign Macro 1\.(\d+)\.(\d+) \/(cmd|wait)="?([^"]*)/i))) { const l = state.macros.get(+m[1])?.[+m[2] - 1]; if (!l) return 'Error #14: OBJECT DOES NOT EXIST'; l[m[3].toLowerCase() as 'cmd' | 'wait'] = m[4]; return ''; }
    if ((m = c.match(/^Store (.+?)((?: \/\S+)*)$/i))) {
      const k = norm(m[1]), q = k.match(/^(Effect \d+)\.(\d+)$/); if (q && !objects.has(q[1])) return 'Error #14: OBJECT DOES NOT EXIST'; const s = k.match(/^(Sequence \d+) Cue/i); if (s) objects.set(s[1], objects.get(s[1]) ?? '');
      objects.set(k, objects.get(k) ?? ''); return '';
    }
    if ((m = c.match(/^Label (.+?) "([^"]*)"$/i))) { const k = norm(m[1]); if (!objects.has(k)) return 'Error #14: OBJECT DOES NOT EXIST'; objects.set(k, m[2]); return ''; }
    if ((m = c.match(/^(?:SelFix )?(Fixture|Group) ([\d+ ]+)/i))) { for (const n of m[2].split('+')) if (!objects.has(`${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${n.trim()}`)) return 'Error #14: OBJECT DOES NOT EXIST'; return ''; }
    if ((m = c.match(/^Dmx (\d+)\.(\d+) At ([\d.]+)$/i))) { state.dmx[(+m[1] - 1) * 512 + +m[2] - 1] = Math.floor(+m[3] * 2.55 + 1e-6); return ''; }
    if ((m = c.match(/^(Go|Off) Executor (\d+\.\d+)$/i))) { const x = state.execs.get(m[2]); if (!x) return 'Error #72: COMMAND NOT EXECUTED'; x.on = m[1].toLowerCase() === 'go'; return ''; }
    if ((m = c.match(/^(?:Go|Off) (Sequence \d+)$/i)) && !objects.has(norm(m[1]))) return 'Error #72: COMMAND NOT EXECUTED';
    if ((m = c.match(/^Delete ((?:Sequence|Effect|Macro|Preset|Group) \S+) \/nc$/i))) { const k = norm(m[1]); if (!objects.has(k)) return 'Error #14: OBJECT DOES NOT EXIST'; for (const x of [...objects.keys()]) if (x === k || x.startsWith(`${k} Cue`)) objects.delete(x); if (k.startsWith('Macro ')) state.macros.delete(+k.slice(6)); for (const [a, x] of state.execs) if (k === `Sequence ${x.seq}`) state.execs.delete(a); return ''; }
    if (/^SelFix/i.test(c)) picked = true; if (/^Clear(All)?$/i.test(c)) picked = false;
    if (/^ClearSelection$/i.test(c)) { if (!picked) return 'Error #72: COMMAND NOT EXECUTED'; picked = false; return ''; }
    if (/^(Assign|Clear|Off|On|Go|Goto|At|Attribute|SelFix|Macro|Release|Blackout|Highlight|Set|Stomp)/i.test(c)) return '';
    if ((m = c.match(/^LUA ".*for b=(\d+),(\d+) do.*feedback\('(\w+):'/i))) { const a = +m[1], t = m[3]; return Array.from({ length: +m[2] - a + 1 }, (_, i) => `${t}:${a + i}:${Buffer.from(state.dmx.slice((a + i) * 128, (a + i + 1) * 128)).toString('hex')}#`).join('\r\n'); }
    return 'Error #1: UNKNOWN COMMAND';
  };
  const state = { macros: new Map<number, { cmd: string; wait: string }[]>(), mute: false, dmx: new Uint8Array(131072), inSetup: false, execs: new Map<string, { seq: number; fn: Record<string, string>; on?: boolean }>(), patch: [] as TrainFix[], types: [{ no: 1, name: 'Universal Attributes', short: 'Universal Attr', maker: 'AutoMA', foot: 0, mode: '' }, { no: 2, name: 'Dimmer', short: 'Dim', maker: 'Generic', foot: 1, mode: '00' }, { no: 3, name: 'Spot de treino', short: 'SPTREINO', maker: 'Treino', foot: 8, mode: '8 canais', tree: SPOT }] as TrainType[] };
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

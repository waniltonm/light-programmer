// Cada arquivo roda em um processo próprio, em paralelo e com limite de tempo.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const only = process.argv[2] ?? '', files = fs.readdirSync('test').filter(f => f.endsWith('.test.ts') && f.includes(only));
const run = f => new Promise(ok => { let out = ''; const p = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', '--test-force-exit', '--test-timeout=20000', '--test-reporter=spec', `test/${f}`], { timeout: 50000 }); p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('close', c => ok({ f, c, out })); });
let bad = 0; for (const r of await Promise.all(files.map(run))) { console.log(`== ${r.f} (${r.c === 0 ? 'ok' : 'FALHOU'})\n${r.out}`); if (r.c !== 0) bad = 1; } process.exit(bad);

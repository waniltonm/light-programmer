import { build } from 'esbuild'; import fs from 'node:fs';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist');
const licenses = 'React, React DOM e Scheduler\n\n' + ['react', 'three'].map(n => (n === 'three' ? 'three.js\n\n' : '') + fs.readFileSync(`node_modules/${n}/LICENSE`, 'utf8').replace(/\r/g, '')).join('\n\n') + '\n\nlighting-network-tools (leitor de patch adaptado)\n\n' + fs.readFileSync('third_party/lighting-network-tools.LICENSE.txt', 'utf8').replace(/\r/g, '');
fs.writeFileSync('dist/LICENCAS_DE_TERCEIROS.txt', licenses + '\nElectron: veja LICENSE.electron.txt.\nChromium, Node.js, SQLite, FFmpeg e outros: veja LICENSES.chromium.html.\n');
const common = { bundle: true, minify: true, sourcemap: false, legalComments: 'none', logLevel: 'warning', charset: 'utf8' };
await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', external: ['electron'], target: 'node22' }),
  build({ ...common, entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/renderer/index.tsx'], outfile: 'dist/app.js', platform: 'browser', format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"', __LICENSES__: JSON.stringify(licenses) } }),
]);
fs.copyFileSync('src/renderer/index.html', 'dist/index.html');
if (fs.existsSync('build/icon.png')) fs.copyFileSync('build/icon.png', 'dist/icon.png');

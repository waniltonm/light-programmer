import { build } from 'esbuild'; import fs from 'node:fs';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist');
const common = { bundle: true, minify: true, sourcemap: false, legalComments: 'none', logLevel: 'warning', charset: 'utf8' };
await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', external: ['electron'], target: 'node22' }),
  build({ ...common, entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/renderer/index.tsx'], outfile: 'dist/app.js', platform: 'browser', format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } }),
]);
fs.copyFileSync('src/renderer/index.html', 'dist/index.html');
if (fs.existsSync('build/icon.png')) fs.copyFileSync('build/icon.png', 'dist/icon.png');

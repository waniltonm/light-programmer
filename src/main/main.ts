import { LINKS } from '../shared/credits.ts';
import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from './db.ts';
import { MaLink } from './telnet.ts';
import { findDesks } from './discover.ts';
import { startTrainer } from './trainer.ts';
import type { Api, CALLS } from './api.ts';
import type { Profile } from '../shared/types.ts';
import { ShowLab } from './shows.ts';
import { slug } from '../shared/exporter.ts';

/** A Lixeira do Windows recusa pastas com caminhos de mais de 260 letras. Nesse caso, a pasta vai antes para um caminho curto. */
async function toTrash(dir: string) {
  try { return await shell.trashItem(dir); } catch { /* tenta pelo caminho curto */ }
  const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'lp-')), short = path.join(tmp, path.basename(dir)); let moved = false;
  try { fs.renameSync(dir, short); moved = true; await shell.trashItem(short); moved = false; }
  catch { if (moved) fs.renameSync(short, dir); throw new Error('O Windows não mandou a pasta para a Lixeira. Feche os arquivos dela que estiverem abertos e tente de novo, ou use Abrir pasta e apague por lá.'); }
  finally { try { fs.rmdirSync(tmp); } catch { /* só sai se estiver vazia */ } }
}

if (process.env.LP_DATA) app.setPath('userData', process.env.LP_DATA);
// O instalador abre o programa com este argumento para pedir que ele salve e encerre sem perguntar.
const QUIT = '--encerrar';
if (!app.requestSingleInstanceLock() || process.argv.includes(QUIT)) app.quit(); else void app.whenReady().then(start);
let win: BrowserWindow | undefined, finish: ((force?: boolean) => void) | undefined;
app.on('second-instance', (_e, argv) => { if (argv.includes(QUIT)) return finish?.(); if (win?.isMinimized()) win.restore(); win?.focus(); });

function start() {
  Menu.setApplicationMenu(null);
  const data = app.getPath('userData'), backups = path.join(data, 'backups');
  let store: Store;
  try { store = new Store(path.join(data, 'light-programmer.db')); }
  catch (e) { dialog.showErrorBox('Light Programmer', `Não foi possível abrir o banco de dados.\n\n${(e as Error).message}\n\nHá cópias de segurança em:\n${backups}`); return app.quit(); }
  const autoBackup = () => { try { store.backup(backups); } catch (e) { console.error(e); } };
  if (store.projects().length) autoBackup();
  setInterval(() => { if (store.projects().length) autoBackup(); }, 30 * 60e3).unref();
  const link = new MaLink(); let trainer: Awaited<ReturnType<typeof startTrainer>> | undefined;
  const emit = (ev: string, v?: unknown) => { if (win && !win.isDestroyed()) win.webContents.send(ev, v); };
  link.on('state', v => emit('state', v)); link.on('streamfail', v => emit('streamfail', v)); link.on('dmx', v => emit('dmx', v)); link.on('mirrorend', v => emit('mirrorend', v)); link.on('log', v => { store.logCommand(v); emit('log', v); });

  const saveText = async (name: string, ext: string, label: string, text: string) => { const r = await dialog.showSaveDialog(win!, { defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: label, extensions: [ext] }] }); if (r.canceled || !r.filePath) return null; fs.writeFileSync(r.filePath, text); return r.filePath; };
  const openText = async (ext: string, label: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: label, extensions: [ext] }] }); return r.canceled ? null : fs.readFileSync(r.filePaths[0], 'utf8'); };
  const safe = (base: string, rel: string) => { const f = path.resolve(base, rel); if (!f.startsWith(path.resolve(base) + path.sep)) throw new Error('Caminho inválido.'); return f; };
  const maRoot = path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'MA Lighting Technologies', 'grandma');
  const findOnpc = async () => { try { return fs.readdirSync(maRoot).filter(d => /^gma2_V_/i.test(d)).map(d => path.join(maRoot, d)); } catch { return []; } };

  const lab = new ShowLab(data, { app: app.getVersion(), maRoot, programs: [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter((p): p is string => !!p) }), exes = () => { const v = store.settings().onpcExes; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; };

  const h: { [K in (typeof CALLS)[number]]: Api[K] } = {
    boot: async () => ({ projects: store.projects(), profiles: store.profiles(), settings: store.settings(), link: link.info, version: app.getVersion(), log: store.commands(), dataDir: data }),
    projects: async () => store.projects(), load: async id => store.load(id), save: async p => store.save(p), removeProject: async id => { autoBackup(); store.removeProject(id); },
    history: async id => store.history(id), historyData: async id => store.historyData(id),
    saveProfile: async p => store.saveProfile(p), removeProfile: async id => store.removeProfile(id), setSetting: async (k, v) => store.setSetting(k, v),
    exportProject: async id => saveText(`${slug(store.load(id)?.name ?? 'projeto')}.lpproj`, 'lpproj', 'Projeto Light Programmer', store.exportProject(id)),
    importProject: async () => { const t = await openText('lpproj', 'Projeto Light Programmer'); return t === null ? null : store.importProject(t); },
    exportProfile: async p => saveText(`${slug(p.model)}.lpfixture`, 'lpfixture', 'Perfil de aparelho', JSON.stringify({ format: 'light-programmer-fixture/1', profile: { ...p, builtin: undefined } }, null, 2)),
    importProfile: async () => { const t = await openText('lpfixture', 'Perfil de aparelho'); if (t === null) return null; let d: { format?: string; profile?: Profile } = {}; try { d = JSON.parse(t); } catch { /* tratado abaixo */ } if (d.format !== 'light-programmer-fixture/1' || !Array.isArray(d.profile?.channels)) throw new Error('O arquivo não é um perfil do Light Programmer.'); return d.profile; },
    backup: async () => store.backup(backups), openBackups: async () => { fs.mkdirSync(backups, { recursive: true }); await shell.openPath(backups); },
    pickImage: async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] }); if (r.canceled) return null; const f = r.filePaths[0]; if (fs.statSync(f).size > 5e6) throw new Error('A imagem passa de 5 MB.'); return `data:image/${path.extname(f).slice(1).toLowerCase().replace('jpg', 'jpeg')};base64,${fs.readFileSync(f).toString('base64')}`; },
    writePackage: async (files, name) => { const r = await dialog.showOpenDialog(win!, { title: 'Onde salvar o pacote', defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return null; let dir = path.join(r.filePaths[0], slug(name)); for (let i = 2; fs.existsSync(dir); i++) dir = path.join(r.filePaths[0], `${slug(name)}_${i}`); for (const [f, t] of Object.entries(files)) { const o = safe(dir, f); fs.mkdirSync(path.dirname(o), { recursive: true }); fs.writeFileSync(o, t); } return dir; },
    findOnpc,
    installPackage: async (files, dir) => { if (!(await findOnpc()).includes(dir)) throw new Error('Pasta da grandMA2 não encontrada.'); const copied: string[] = [], skipped: string[] = []; for (const [f, t] of Object.entries(files)) { if (!/^(plugins|macros)\//.test(f)) continue; const o = safe(dir, f); fs.mkdirSync(path.dirname(o), { recursive: true }); try { fs.writeFileSync(o, t, { flag: 'wx' }); copied.push(o); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; skipped.push(o); } } return { copied, skipped }; },
    openLink: async url => { if (!LINKS.includes(url)) throw new Error('Endereço não permitido.'); await shell.openExternal(url); },
    openLicenses: async () => { shell.showItemInFolder(path.join(path.dirname(process.execPath), 'LICENSES.chromium.html')); },
    reveal: async p => { shell.showItemInFolder(p); },
    findDesks: port => findDesks(port, process.env.LP_SCAN?.split(',')),
    connect: (a, b, c, d) => link.connect(a, b, c, d), disconnect: async () => link.disconnect(),
    trainer: async () => { trainer ??= await startTrainer(); return link.connect('127.0.0.1', trainer.port, 'treino', 'treino'); },
    setMode: async m => link.setMode(m), send: (c, k) => link.send(c, k), create: (b, o) => link.create(b, o), mirror: async b => link.mirror(b), deskTypes: () => link.deskTypes(), deskType: n => link.deskType(n), deskPatch: (t, a) => link.deskPatch(t, a), panic: r => link.panic(r), release: l => link.release(l),
    showPick: async kind => { const r = await dialog.showOpenDialog(win!, kind === 'folder' ? { title: 'Pasta com os exports', properties: ['openDirectory'] } : { title: 'Abrir show ou exports', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Arquivos da grandMA2', extensions: ['gz', 'show', 'xml', 'zip'] }] }); return r.canceled ? null : lab.open(r.filePaths); },
    showOpen: async p => { if (!Array.isArray(p) || p.some(x => typeof x !== 'string' || !path.isAbsolute(x))) throw new Error('Caminho inválido.'); return lab.open(p); }, showPlan: async (...a) => lab.plan(...a), showConvert: async (s, i, t, k, c) => lab.convert(s, i, t, k, c), showList: async () => lab.list(),
    showCopy: async dir => { const r = await dialog.showOpenDialog(win!, { title: 'Onde salvar a cópia', defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : lab.copyTo(dir, r.filePaths[0]); },
    showReport: async dir => { const e = await shell.openPath(path.join(lab.owned(dir), 'Relatorio.html')); if (e) throw new Error(e); }, showFolder: async dir => { await shell.openPath(lab.owned(dir)); }, showDiscard: async dir => { await toTrash(lab.owned(dir)); }, showValidate: async (dir, v) => lab.validate(dir, v),
    onpcList: async () => lab.onpc(exes()), onpcPick: async () => { const r = await dialog.showOpenDialog(win!, { title: 'Onde está o gma2onpc.exe', properties: ['openFile'], filters: [{ name: 'grandMA2 onPC', extensions: ['exe'] }] }); if (r.canceled) return null; if (!/^gma2onpc\.exe$/i.test(path.basename(r.filePaths[0]))) throw new Error('Escolha o arquivo gma2onpc.exe.'); store.setSetting('onpcExes', [...new Set([...exes(), r.filePaths[0]])]); return lab.onpc(exes()); },
    onpcLaunch: async (dir, exe) => { const pc = lab.onpc(exes()).find(x => x.exe === exe); if (!pc) throw new Error('O onPC não foi encontrado.'); return lab.launch(dir, pc); }, onpcState: async () => lab.state(),
    fullscreen: async () => { win?.setFullScreen(!win.isFullScreen()); },
  };
  for (const [k, f] of Object.entries(h)) ipcMain.handle(k, (_e, ...a) => (f as (...x: unknown[]) => unknown)(...a));
  ipcMain.on('stream', (_e, l: string[]) => link.stream(l));

  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 1024, minHeight: 680, show: false, backgroundColor: '#111315', title: 'Light Programmer', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  win.once('ready-to-show', () => { if (!process.env.LP_HIDDEN) { win!.maximize(); win!.show(); } });
  let closing = false, ended = false, ui = false, wait: ReturnType<typeof setTimeout> | undefined;
  const end = () => { ended = true; link.disconnect(); trainer?.close(); try { store.close(); } catch { /* já fechado */ } win?.destroy(); };
  // A interface salva o que falta e libera o controle externo antes de sair.
  finish = force => { if (closing) return; closing = true; clearTimeout(wait); if (!ui) return end(); wait = setTimeout(end, 6000); emit('flush', !!force); };
  const front = () => { if (win?.isMinimized()) win.restore(); win?.focus(); };
  ipcMain.on('ready', () => { ui = true; }); ipcMain.on('flushed', () => { if (!closing || ended) return; clearTimeout(wait); end(); });
  ipcMain.on('closing', (_e, v: 'asked' | 'ok' | 'force' | 'failed') => { if (v === 'asked') clearTimeout(wait); else if (v === 'failed') { clearTimeout(wait); closing = false; front(); } else finish!(v === 'force'); });
  win.on('close', e => {
    if (ended) return; e.preventDefault(); if (closing) return; if (!ui || win!.webContents.isCrashed()) return end();
    front(); clearTimeout(wait); emit('askclose');
    // Se a interface não responder, o aviso vem do Windows.
    wait = setTimeout(() => { if (!closing && dialog.showMessageBoxSync(win!, { type: 'warning', title: 'Light Programmer', message: 'O programa não está respondendo. Fechar mesmo assim?', detail: 'A última alteração pode não ter sido salva.', buttons: ['Continuar no programa', 'Fechar'], defaultId: 0, cancelId: 0, noLink: true }) === 1) end(); }, 3000);
  });
  // Desligar ou reiniciar o Windows não espera resposta: guarda na hora.
  win.on('query-session-end', () => emit('savenow'));
  app.on('window-all-closed', () => app.quit());
  void win.loadFile(path.join(__dirname, 'index.html'));
}

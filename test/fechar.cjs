// Fecha e reabre o aplicativo real. Uso: electron test/fechar.cjs <pasta de saída> <1|2|3>, nesta ordem.
const { app, BrowserWindow, dialog, ipcMain } = require('electron'), fs = require('fs'), path = require('path');
const out = path.resolve(process.argv[2]), n = process.argv[3]; if (n === '1') fs.rmSync(path.join(out, 'data'), { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
process.env.LP_DATA = path.join(out, 'data'); process.env.LP_HIDDEN = '1';
const wait = ms => new Promise(r => setTimeout(r, ms)); let fails = 0, leaving = false; const check = (t, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FALHA'} ${t} ${ok ? '' : d}`); if (!ok) fails++; };
const end = () => { console.log(fails ? `${fails} FALHAS` : 'TUDO OK'); app.exit(fails ? 1 : 0); };
setTimeout(() => { check('terminar a tempo', false); end(); }, 40000);
app.on('will-quit', e => { e.preventDefault(); check('só fecha quando confirmado', leaving); end(); });
const real = ipcMain.handle.bind(ipcMain); let breakSave = false; ipcMain.handle = (k, f) => real(k, k === 'save' ? (...a) => { if (breakSave) throw new Error('disco cheio'); return f(...a); } : f);
let native = 0; dialog.showMessageBoxSync = () => { native++; return 0; };
require('../dist/main.js');
app.whenReady().then(async () => { try {
  await wait(300); const w = BrowserWindow.getAllWindows()[0], c = w.webContents; w.setBounds({ x: -4000, y: 0, width: 1440, height: 900 }); w.showInactive(); await wait(1000);
  const js = s => c.executeJavaScript(`(()=>{${s}})()`), text = s => js(`return document.querySelector(${JSON.stringify(s)})?.innerText??''`), shot = async t => fs.writeFileSync(path.join(out, `${t}.png`), (await c.capturePage()).toPNG());
  const click = async (t, sel = 'button') => { if (!(await js(`const b=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(x=>x.offsetParent&&(x.textContent.trim().startsWith(${JSON.stringify(t)})||x.dataset.tip?.startsWith(${JSON.stringify(t)})))[0];if(!b)return false;b.click();return true`))) check(`achar "${t}"`, false); await wait(200); };
  const tryClose = async () => { w.close(); await wait(350); }, open = () => !w.isDestroyed();
  const facts = () => text('.closing'), dim = () => js(`const i=[...document.querySelectorAll('.dock input[type=range]')][0];return i?.value`);
  if (n === '1') {
    for (let i = 0; i < 4; i++) await click('Próximo', '.modal button'); await click('Abrir exemplo', '.modal button'); await wait(400); await click('Entendi'); await click('Controle', '.nav button'); await click('Entendi'); await click('Beams', '.tile'); await js(`const s=[...document.querySelectorAll('.dock input[type=range]')][0];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'42');s.dispatchEvent(new Event('input',{bubbles:true}))`); await wait(200);
    await tryClose(); check('pergunta antes de fechar', open() && /Fechar o Light Programmer/.test(await facts())); check('diz o que volta', /6 aparelhos/.test(await facts()), await facts()); check('foco em continuar', (await js('return document.activeElement.textContent')) === 'Continuar no programa'); await shot('1_fechar');
    c.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); c.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await wait(200); check('Esc continua no programa', open() && !(await facts()));
    c.executeJavaScript('{const t=Date.now();while(Date.now()-t<4500);}').catch(() => {}); await wait(200); w.close(); await wait(5200); check('sem resposta, avisa pelo Windows', native === 1 && open(), String(native)); if (await facts()) await click('Continuar', '.closing button');
    await click('Palco e grupos', '.nav button'); if (await text('.guide')) await click('Entendi'); await js(`return window.lp.setSetting('lastVersion','1.6.0')`); await click('Controle', '.nav button'); await wait(100);
    breakSave = true; await click('Gravar preset', '.dock button'); if (await js(`return !!document.querySelector('.modal input')`)) { await js(`const s=document.querySelector('.modal input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'Antes de fechar');s.dispatchEvent(new Event('input',{bubbles:true}))`); await click('', '.modal form .primary'); } await wait(700);
    await tryClose(); await click('Salvar e fechar'); await wait(500); check('falha ao salvar não fecha', open() && /não foi salvo/.test(await text('.closing')), await facts()); await shot('1_falha'); breakSave = false; leaving = true; await click('Tentar de novo'); await wait(3000); check('fecha depois de salvar', false);
  }
  if (n === '2') {
    check('aviso de atualização', /atualizado para/.test(await text('.modal'))); await shot('2_atualizado'); await click('Entendi', '.modal button'); check('volta na mesma tela', (await text('h1')) === 'Controle', await text('h1')); check('volta com a seleção e os valores', /6 aparelhos/.test(await text('.dock')) && (await dim()) === '42', await dim()); check('avisa que recuperou', /Sessão recuperada/.test(await text('.toasts'))); await shot('2_recuperado');
    await click('Aplica looks', '.side .seg button'); check('o preset ficou salvo', /Antes de fechar|42/.test(await text('.dock')), (await text('.dock')).slice(-160));
    await click('Gravador', '.nav button'); if (await text('.guide')) await click('Entendi'); fs.writeFileSync(path.join(out, 'n.txt'), String(await js(`return document.querySelectorAll('.side .list li').length`))); await click('REC'); const b = await js(`const b=document.querySelector('.main .stage').getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height}`), at = (type, k) => c.sendInputEvent({ type, x: Math.round(b.x + b.w * (0.4 + k * 0.2)), y: Math.round(b.y + b.h * (0.5 + 0.1 * Math.sin(k * 6))), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] });
    at('mouseDown', 0); for (let i = 1; i <= 25; i++) { at('mouseMove', i / 25); await wait(30); }
    await tryClose(); check('avisa da gravação', /gravação em andamento/.test(await facts()), await facts()); leaving = true; await click('Salvar e fechar'); await wait(3000); check('fecha', false);
  }
  if (n === '3') {
    check('sem aviso repetido', !(await text('.modal'))); check('a gravação foi salva', (await text('h1')) .startsWith('Gravador') && (await js(`return document.querySelectorAll('.side .list li').length`)) === 1 + Number(fs.readFileSync(path.join(out, 'n.txt'), 'utf8')), JSON.stringify([await text('h1'), await js(`return [...document.querySelectorAll('.side .list li')].map(x=>x.innerText)`)])); end();
  }
} catch (e) { check('roteiro', false, String(e)); end(); } });

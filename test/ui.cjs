// Teste de ponta a ponta no aplicativo real. Uso: electron test/ui.cjs <pasta de saída> <telas|fluxo>
const { app, BrowserWindow, dialog } = require('electron'), fs = require('fs'), path = require('path');
const part = process.argv[3], out = path.resolve(process.argv[2], part); fs.rmSync(path.join(out, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'pkg'), { recursive: true });
process.env.LP_DATA = path.join(out, 'data'); process.env.LP_HIDDEN = '1';
const wait = ms => new Promise(r => setTimeout(r, ms)), fails = [], check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FALHA'} ${n} ${ok ? '' : d}`); if (!ok) fails.push(n); };
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(out, 'pkg')] });
const limit = setTimeout(() => { console.log('FALHA tempo esgotado'); app.exit(2); }, 55000);
require('../dist/main.js');
app.whenReady().then(async () => {
  try {
    await wait(300); const w = BrowserWindow.getAllWindows()[0], c = w.webContents, errs = []; c.on('console-message', e => { if (e.level === 'error') errs.push(e.message); });
    w.setBounds({ x: -4000, y: 0, width: 1440, height: 900 }); w.showInactive(); await wait(900);
    const js = s => c.executeJavaScript(`(()=>{${s}})()`), shot = async n => fs.writeFileSync(path.join(out, `${n}.png`), (await c.capturePage()).toPNG());
    const click = async (t, sel = 'button') => { const r = await js(`const b=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(x=>x.offsetParent&&(x.textContent.trim().startsWith(${JSON.stringify(t)})||x.dataset.tip?.startsWith(${JSON.stringify(t)})));const m=document.querySelector('.modal');const k=(m?b.filter(x=>m.contains(x)):b)[0];if(!k)return false;k.click();return true`); if (!r) check(`achar "${t}"`, false); await wait(170); };
    const box = s => js(`const b=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height}`);
    const mouse = (type, x, y) => c.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] });
    const drag = async (s, pts, ms = 25) => { const b = await box(s), P = pts.map(([x, y]) => [b.x + x * b.w, b.y + y * b.h]); mouse('mouseDown', ...P[0]); for (const p of P.slice(1)) { mouse('mouseMove', ...p); await wait(ms); } mouse('mouseUp', ...P.at(-1)); await wait(120); };
    const tips = n => js(`return [...document.querySelectorAll('button,input,select,textarea,canvas,.xy')].filter(e=>e.offsetParent&&!e.closest('[data-tip]')).map(e=>e.outerHTML.slice(0,120))`).then(r => check(`explicação em todos os controles: ${n}`, !r.length, r.slice(0, 3).join(' | ')));
    const fit = n => js(`const d=document.documentElement;return d.scrollWidth>innerWidth||[...document.querySelectorAll('.top .stop,.top')].some(e=>e.getBoundingClientRect().right>innerWidth+1)`).then(r => check(`cabe na janela: ${n}`, !r));
    const text = s => js(`return document.querySelector(${JSON.stringify(s)})?.innerText??''`);

    await shot('00_boas_vindas'); await tips('apresentação'); for (let i = 0; i < 4; i++) await click('Próximo'); await click('Abrir demonstração'); await wait(500);
    check('demonstração aberta', (await text('.proj')).includes('Demonstração'));
    await shot('01_palco'); check('instruções na primeira visita', !!(await text('.guide'))); await click('Entendi');
    const nav = ['Projetos', 'Aparelhos', 'Palco e grupos', 'Programador', 'Presets', 'Efeitos', 'Gravador', 'Cenas', 'Seguir alvo', 'Mesa', 'Exportar', 'Ajuda', 'Ajustes', 'Sobre'];
    const NV = '.nav button'; await click('Ajustes', NV); await click('Entendi'); await click('Completa'); nav.splice(8, 0, 'Macros');
    if (part === 'telas') {
    for (const n of nav) { await click(n, NV); if (await text('.guide')) await click('Entendi'); await tips(n); await fit(n); await shot(`10_${n.replace(/\W/g, '_')}`); }
    await click('Sobre', NV); check('créditos na tela Sobre', (await js(`return document.querySelectorAll('.content .log li').length`)) === 10 && (await text('.lic')).includes('Meta Platforms'));
    await click('Aparelhos', NV); await click('Biblioteca'); await tips('biblioteca'); await click('Duplicar'); await tips('editor de perfil'); await shot('20_perfil'); await click('Salvar perfil'); await click('Aparelhos do show'); await click('Adicionar aparelhos'); await tips('adicionar'); await click('Adicionar', '.modal button.primary');
    check('aparelhos adicionados', (await js(`return document.querySelectorAll('tbody tr').length`)) === 18);
    // Dica real com o ponteiro
    const nb = await box('.stop'); c.sendInputEvent({ type: 'mouseMove', x: 5, y: 890 }); await wait(50); c.sendInputEvent({ type: 'mouseMove', x: Math.round(nb.x + 20), y: Math.round(nb.y + 15) }); await wait(600); check('dica aparece ao passar o mouse', (await text('.tip')).includes('Parada de emergência')); await shot('21_dica');
    await click('Ajustes', NV); await wait(200); check('histórico preenchido', /criou/.test(await text('.log'))); await click('Touchscreen'); for (const n of nav) { await click(n, NV); await fit(`${n} touchscreen`); } await click('Programador', NV); await shot('60_touch'); w.setSize(1024, 700); await wait(250); await fit('1024x700 touchscreen'); await shot('61_minima');
    c.sendInputEvent({ type: 'keyDown', keyCode: 'F1' }); c.sendInputEvent({ type: 'keyUp', keyCode: 'F1' }); await wait(150); check('F1 abre as instruções', !!(await text('.guide')));
    } else {
    // Mesa de treino em modo Real
    await click('Mesa', NV); await click('Usar mesa de treino'); await wait(900); check('mesa de treino conectada', (await text('.conn')).includes('treino'));
    await click('Teste'); await click('Group'); await wait(250); check('leitura de grupos', (await text('.col.main')).includes('Beams'));
    await click('Real'); await click('Entrar no modo Real'); await click('Todos'); await click('Criar na mesa'); await shot('30_confirmar'); await click('Criar na mesa', '.modal button'); for (let i = 0; i < 60 && !(await text('.toasts')).match(/criados/); i++) await wait(200);
    check('objetos criados e conferidos', /Objetos criados e conferidos/.test(await text('.toasts')), await text('.toasts')); await shot('31_mesa');
    await click('Saída ao vivo'); await click('Ligar saída'); const log = () => text('.log');
    await click('Seguir alvo', NV); await click('Ativar'); await drag('.stage', [[0.5, 0.6], [0.4, 0.5], [0.3, 0.4], [0.35, 0.3]], 90); await wait(500); await shot('40_tracking'); check('tracking controla 6 aparelhos', (await text('.side')).split('Tracking').length === 7);
    
    await click('Mostra a conexão'); const before = await log();
    await click('Seguir alvo', NV); await click('Seguindo'); await wait(700); await click('Mesa', NV); const l2 = await log(); check('liberação só de Pan e Tilt', l2.includes('Off Attribute "PAN"') && l2.includes('Off Attribute "TILT"') && !l2.includes('Off Attribute "DIM"') && !before.includes('Off Attribute')); await shot('41_registro');
    // Programador + parada de emergência
    await click('Programador', NV); await click('Beams', '.tile'); await drag('.main .stage', [[0.5, 0.7], [0.55, 0.65], [0.6, 0.6]]); await click('Aplica Azul', '.sw'); await wait(200); await shot('50_programador'); await click('Parada de emergência'); await wait(700); check('parada libera e desliga a saída', /liberados na mesa/.test(await text('.toasts')) && !(await js(`return document.querySelector('.top .live')`)), await text('.toasts'));
    // Gravador
    await click('Gravador', NV); await click('Beams', '.tile'); await click('REC'); await drag('.stage', Array.from({ length: 50 }, (_, i) => [0.5 + 0.2 * Math.sin(i / 8), 0.45 + 0.15 * Math.cos(i / 8)]), 20); await click('Parar gravação'); await wait(200); check('movimento gravado', /Movimento gravado/.test(await text('.toasts'))); await tips('gravador com movimento'); await click('Reproduzir'); await wait(400); await shot('51_gravador'); await click('Parar', '.transport button');
    // Efeitos, cenas, macro, exportação
    await click('Efeitos', NV); await click('Chase de cor'); await wait(400); await tips('efeito de cor'); await shot('52_efeitos'); await click('Cenas', NV); await click('Adicionar cue'); await click('Azul', '.chip'); await shot('53_cenas'); check('item na cue', (await js(`return document.querySelectorAll('.cues>li').length`)) === 3);
    await click('Exportar', NV); await shot('54_exportar'); check('sem erros de exportação', !/para corrigir/.test(await text('.col.main'))); await click('Salvar pacote'); await wait(300); const d = fs.readdirSync(path.join(out, 'pkg')); check('pacote no disco', d.length > 0 && fs.existsSync(path.join(out, 'pkg', d[0], 'Como_importar.txt')));
    await js(`[...document.querySelectorAll('.top button')].find(b=>/sob controle/.test(b.dataset.tip)).click()`); await wait(150); await tips('camadas'); await click('Fechar');
    }
    check('sem erros no console', !errs.length, errs.slice(0, 3).join(' | '));
    app.once('quit', () => { console.log(`ok   fecha com segurança\n${fails.length ? `${fails.length} FALHAS` : 'TUDO OK'}`); process.exitCode = fails.length ? 1 : 0; }); w.close(); await wait(8000); check('fecha com segurança', false);
  } catch (e) { check('roteiro', false, e.stack); }
  clearTimeout(limit); console.log(fails.length ? `${fails.length} FALHAS` : 'TUDO OK'); app.exit(fails.length ? 1 : 0);
});

// Teste de ponta a ponta no aplicativo real. Uso: electron test/ui.cjs <pasta de saída> <telas|fluxo|espaco>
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
    const nav = ['Projetos', 'Aparelhos', 'Palco e grupos', 'Ambiente 3D', 'Programador', 'Presets', 'Efeitos', 'Gravador', 'Cenas', 'Seguir alvo', 'Mesa', 'Exportar', 'Ajuda', 'Ajustes', 'Sobre'];
    const NV = '.nav button'; await click('Ajustes', NV); await click('Entendi'); await click('Completa'); nav.splice(9, 0, 'Macros');
    if (part === 'telas') {
    for (const n of nav) { await click(n, NV); if (await text('.guide')) await click('Entendi'); await tips(n); await fit(n); await shot(`10_${n.replace(/\W/g, '_')}`); }
    await click('Sobre', NV); check('créditos na tela Sobre', (await js(`return document.querySelectorAll('.content .log li').length`)) === 11 && (await text('.lic')).includes('three.js authors'));
    await click('Aparelhos', NV); await click('Biblioteca'); await tips('biblioteca'); await click('Duplicar'); await tips('editor de perfil'); await shot('20_perfil'); await click('Salvar perfil'); await click('Aparelhos do show'); await click('Adicionar aparelhos'); await tips('adicionar'); await click('Adicionar', '.modal button.primary');
    check('aparelhos adicionados', (await js(`return document.querySelectorAll('tbody tr').length`)) === 18);
    // Dica real com o ponteiro
    const nb = await box('.stop'); c.sendInputEvent({ type: 'mouseMove', x: 5, y: 890 }); await wait(50); c.sendInputEvent({ type: 'mouseMove', x: Math.round(nb.x + 20), y: Math.round(nb.y + 15) }); await wait(600); check('dica aparece ao passar o mouse', (await text('.tip')).includes('Parada de emergência')); await shot('21_dica');
    await click('Ajustes', NV); await wait(200); check('histórico preenchido', /criou/.test(await text('.log'))); await click('Touchscreen'); for (const n of nav) { await click(n, NV); await fit(`${n} touchscreen`); } await click('Programador', NV); await shot('60_touch'); w.setSize(1024, 700); await wait(250); await fit('1024x700 touchscreen'); await shot('61_minima');
    c.sendInputEvent({ type: 'keyDown', keyCode: 'F1' }); c.sendInputEvent({ type: 'keyUp', keyCode: 'F1' }); await wait(150); check('F1 abre as instruções', !!(await text('.guide')));
    } else if (part === 'espaco') {
    // Ambiente 3D com o ponteiro real
    await js('window.lpTest = true'); await click('Ambiente 3D', NV); await click('Entendi'); await wait(1200); await shot('70_ambiente');
    const S = q => js(`return ${q}`), count = () => S(`document.querySelectorAll('.nav button').length&&window.lpSpace['nodes'].size`), at = async id => S(`lpSpace.screenOf(${JSON.stringify(id)})`), ids = () => S(`[...lpSpace['nodes'].values()].map(n=>[n.id,n.type,n.kind])`), G = (x, y, z = 0) => S(`lpSpace.groundAt({x:${x},y:${y},z:${z}})`), val = l => js(`return [...document.querySelectorAll('.side .field')].find(f=>f.innerText.startsWith(${JSON.stringify(l)}))?.querySelector('input,select')?.value`);
    const ptr = (type, p, mod = []) => c.sendInputEvent({ type, x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1, modifiers: mod }), dragTo = async (a, b) => { ptr('mouseMove', a); ptr('mouseDown', a); for (let i = 1; i <= 8; i++) { ptr('mouseMove', { x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }, ['leftButtonDown']); await wait(30); } ptr('mouseUp', b); await wait(250); };
    const n0 = await count(); check('demonstração montada em 3D', n0 === 25, String(n0)); check('miniaturas na biblioteca', (await S(`[...document.querySelectorAll('.th img')].filter(i=>i.src.length>2000).length`)) >= 8); await tips('ambiente vazio');
    await click('Planta'); await wait(300); await shot('71_planta');
    // Desenhar, puxar, desfazer
    await click('Bloco: '); await dragTo(await G(-5, -2), await G(-3, -3.5)); check('bloco desenhado', (await count()) === n0 + 1); check('medidas do bloco', (await val('Largura')) === '2' && (await val('Profundidade')) === '1.5', `${await val('Largura')} x ${await val('Profundidade')}`); await tips('peça selecionada');
    await click('3D'); await click('Enquadra'); await wait(300); const top = await G(-4, -2.75, 0.1), up = await G(-4, -2.75, 1.3); await dragTo(top, up); const h = +(await val('Altura')); check('puxar deu altura ao bloco', h > 0.8 && h < 1.8, String(h)); await shot('72_puxar');
    await click('Desfaz'); await wait(150); check('desfazer a altura', (await S(`[...lpSpace['nodes'].values()].find(n=>n.type==='bloco').params.h`)) === 0.1); await click('Refaz'); await wait(150); check('refazer a altura', (await S(`[...lpSpace['nodes'].values()].find(n=>n.type==='bloco').params.h`)) === h);
    await click('Planta'); await wait(200); await click('Parede: '); await dragTo(await G(-6, -4.5), await G(-1, -4.5)); check('parede de 5 m', (await val('Largura')) === '5' || (await val('Comprimento')) === '5'); await click('Medir: '); await dragTo(await G(1, -4.5), await G(5, -4.5)); check('cota de 4 m', (await val('Medida')) === '4', await val('Medida'));
    // Mover arrastando e prender luz na treliça
    await click('Selecionar: '); const beam = (await ids()).find(x => x[1] === 'movbeam'); const before = await S(`lpSpace['nodes'].get('${beam[0]}').group.position.toArray()`); ptr('mouseMove', await G(6.5, -2.5)); ptr('mouseDown', await G(6.5, -2.5)); ptr('mouseUp', await G(6.5, -2.5)); await wait(150);
    const b0 = await at(beam[0]); await dragTo(b0, { x: b0.x + 40, y: b0.y + 12 }); const after = await S(`lpSpace['nodes'].get('${beam[0]}').group.position.toArray()`); check('luz desliza presa na treliça', after[0] > before[0] + 0.3 && Math.abs(after[2] - before[2]) < 0.01 && Math.abs(after[1] - before[1]) < 0.06, JSON.stringify([before, after])); await tips('aparelho selecionado');
    // Pendurar várias luzes de uma vez
    await click('3D'); await js(`const s=document.querySelector('.space select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'estruturas');s.dispatchEvent(new Event('change',{bubbles:true}))`); await wait(900); await shot('73_estruturas'); await click('Adiciona 1 Trave (portal)'); await wait(200);
    await js(`const f=[...document.querySelectorAll('.space .lib3 .field')].find(x=>x.innerText.startsWith('Quantidade')).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(f,'4');f.dispatchEvent(new Event('input',{bubbles:true}));const s=document.querySelector('.space select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'luzes');s.dispatchEvent(new Event('change',{bubbles:true}))`); await wait(300); const f0 = (await ids()).filter(x => x[2] === 'fixture').length; await click('Pendura 4 Spot CMY'); await wait(300); check('4 luzes penduradas na trave', (await ids()).filter(x => x[2] === 'fixture').length === f0 + 4 && /pendurados/.test(await text('.toasts'))); await tips('vários selecionados'); await shot('74_pendurar');
    const k = (key, mod = []) => { c.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers: mod }); c.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers: mod }); }; await js('document.activeElement.blur()'); const n1 = await count(); k('D', ['control']); await wait(250); check('Ctrl+D duplica', (await count()) === n1 + 4); k('Delete'); await wait(250); check('Delete exclui', (await count()) === n1); k('Z', ['control']); await wait(200); check('Ctrl+Z traz de volta', (await count()) === n1 + 4); k('Y', ['control']); await wait(200);
    // Seta do eixo vertical do gizmo
    const cantor = (await ids()).find(x => x[1] === 'cantor')[0]; await click('Frente'); await wait(250); await click('Selecionar: '); const pc = await at(cantor); ptr('mouseMove', pc); ptr('mouseDown', pc); ptr('mouseUp', pc); await wait(200); await click('Mover: '); await wait(200); await shot('75_mover'); { const g = await S(`(()=>{const p=lpSpace['pivot'].position;return lpSpace.groundAt({x:p.x,y:-p.z,z:p.y})})()`), y0 = +(await val('Elevação')), a = { x: g.x, y: g.y - 55 }; ptr('mouseMove', a); await wait(80); await dragTo(a, { x: a.x, y: a.y - 50 }); check('seta sobe a peça', +(await val('Elevação')) > y0 + 0.3, `${y0} para ${await val('Elevação')}`); await click('Desfaz'); } await click('Lado'); await wait(200); await shot('76_lado'); await click('3D'); await click('Girar: '); await wait(200); await shot('77_girar');
    // Fachos seguem o programador
    await click('Programador', NV); await click('Beams', '.tile'); await drag('.main .stage', [[0.5, 0.7], [0.55, 0.65], [0.6, 0.6]]); await click('Aplica Azul', '.sw'); await click('Ambiente 3D', NV); await wait(700); const sl = `const s=[...document.querySelectorAll('.side .slide')].find(x=>x.innerText.startsWith('Luz geral')).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'6');s.dispatchEvent(new Event('input',{bubbles:true}))`; await js(sl); await wait(400); await shot('78_fachos');
    check('facho usa a cor do programador', (await S(`lpSpace['nodes'].get('${beam[0]}').lamp.lens.color.getHexString()`)) === '1546ff', await S(`lpSpace['nodes'].get('${beam[0]}').lamp.lens.color.getHexString()`));
    await wait(700); await click('Projetos', NV); await click('Abre o projeto'); await click('Ambiente 3D', NV); await wait(600); check('ambiente salvo e reaberto', (await count()) === n1, `${await count()} de ${n1}`);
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

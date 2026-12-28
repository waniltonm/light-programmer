import { isNative } from './fx.ts';
import type { Project } from './types.ts';
import { validatePatch, validateProfile } from './profiles.ts';
import { effectBlock, groupBlock, macroLines, maName, motionBlock, nativeCue, presetBlock, sceneBlock, type Block, type Ctx } from './ma.ts';

export interface Selection { groups: boolean; presets: boolean; effects: boolean; motions: boolean; scenes: boolean; macros: boolean }
export const EVERYTHING: Selection = { groups: true, presets: true, effects: true, motions: true, scenes: true, macros: true };
export interface Issue { level: 'erro' | 'aviso'; object: string; text: string }
export interface Package { files: Record<string, string>; blocks: Block[]; issues: Issue[]; ok: boolean; base: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const lua = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n')}"`;
export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'projeto';
const doc = (body: string, at: string) => `<?xml version="1.0" encoding="utf-8"?>
<MA xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="http://schemas.malighting.de/grandma2/xml/MA" xsi:schemaLocation="http://schemas.malighting.de/grandma2/xml/MA http://schemas.malighting.de/grandma2/xml/3.9.60/MA.xsd" major_vers="3" minor_vers="9" stream_vers="60">
\t<Info datetime="${at.slice(0, 19)}" showfile="Light Programmer" />
${body}
</MA>
`;
export const macroXml = (macros: { index: number; name: string; lines: { text: string; delay?: number }[] }[], at: string) => doc(macros.map(m => `\t<Macro index="${m.index}" name="${esc(m.name)}">
${m.lines.map((l, i) => `\t\t<Macroline index="${i}"${l.delay ? ` delay="${l.delay}"` : ''}${l.text ? `>\n\t\t\t<text>${esc(l.text)}</text>\n\t\t</Macroline>` : ' />'}`).join('\n')}
\t</Macro>`).join('\n'), at);

export function collect(c: Ctx, sel: Selection): Block[] {
  const p = c.project;
  return [...(sel.groups ? p.groups.map(g => groupBlock(c, g)) : []), ...(sel.presets ? p.presets.map(x => presetBlock(c, x)) : []), ...(sel.effects ? p.effects.flatMap(e => [effectBlock(c, e), ...(e.key && isNative(e) ? [nativeCue(c, e)] : [])]) : []), ...(sel.motions ? p.motions.map(m => motionBlock(c, m)) : []), ...(sel.scenes ? p.scenes.map(s => sceneBlock(c, s)) : [])];
}
export const fidsOf = (lines: string[]) => new Set(lines.flatMap(l => [...l.matchAll(/Fixture ([\d+ ]+)/g)].flatMap(m => m[1].split('+').map(Number).filter(Boolean))));
/** Bloco pronto para esta mesa. left: IDs que ela não tem e que ficaram de fora. */
export interface DeskBlock extends Block { left: number[] }
/** Um ID ausente faz a mesa recusar o comando inteiro. Por isso, o envio direto gera os objetos sem ele. O pacote exportado continua completo. */
export function forDesk(c: Ctx, gone: Set<number>, make: (c: Ctx) => Block[]): DeskBlock[] {
  const full = make(c); if (!gone.size) return full.map(b => ({ ...b, left: [] }));
  const cut = make({ ...c, project: { ...c.project, fixtures: c.project.fixtures.filter(f => !gone.has(f.fid)) } });
  return cut.map((b, i) => { const left = [...fidsOf(full[i].lines)].filter(n => gone.has(n)).sort((x, y) => x - y); return { ...b, left, warnings: full[i].lines.length && !b.lines.length ? ['Nenhum aparelho deste item está na mesa. Em Aparelhos, use Enviar patch para a mesa.'] : b.warnings }; });
}
export function check(c: Ctx, sel: Selection, blocks: Block[]): Issue[] {
  const out: Issue[] = [], refs = new Map<string, string>();
  const p = c.project;
  for (const t of validatePatch(p.fixtures, c.profiles)) out.push({ level: 'erro', object: 'Aparelhos', text: t });
  for (const pr of c.profiles.filter(x => p.fixtures.some(f => f.profileId === x.id))) for (const t of validateProfile(pr)) out.push({ level: 'erro', object: pr.model, text: t });
  const macroRefs = sel.macros ? p.macros.map(m => ({ ref: `Macro 1.${m.maId}`, name: m.name })) : [];
  for (const b of [...blocks, ...macroRefs]) {
    if (refs.has(b.ref)) out.push({ level: 'erro', object: b.name, text: `${b.ref} também é usado por "${refs.get(b.ref)}". Troque um dos números.` });
    refs.set(b.ref, b.name);
    const n = Number(b.ref.split(/[ .]/).pop()); if (!Number.isInteger(n) || n < 1 || n > 9999) out.push({ level: 'erro', object: b.name, text: `Número inválido na grandMA2: ${b.ref}.` });
  }
  const keys = new Map<string, string>();
  for (const b of blocks) {
    if (b.key) { if (keys.has(b.key.at)) out.push({ level: 'erro', object: b.name, text: `O executor ${b.key.at} também é usado por "${keys.get(b.key.at)}". Troque um dos dois.` }); keys.set(b.key.at, b.name); }
    for (const w of b.warnings) out.push({ level: b.lines.length ? 'aviso' : 'erro', object: b.name, text: w });
    for (const n of b.needs) if (!refs.has(n)) out.push({ level: 'aviso', object: b.name, text: `Depende de ${n}, que não está neste pacote. Ele precisa existir no show.` });
  }
  if (sel.macros) for (const m of p.macros) { const r = macroLines(c, m); for (const e of r.errors) out.push({ level: 'erro', object: m.name, text: e }); for (const n of r.needs) if (!refs.has(n)) out.push({ level: 'aviso', object: m.name, text: `Depende de ${n}, que não está neste pacote.` }); }
  if (!blocks.length && !macroRefs.length) out.push({ level: 'erro', object: 'Pacote', text: 'Não há nada para exportar com esta seleção.' });
  return out;
}
export function pluginLua(blocks: Block[], title: string): string {
  return `-- ${title.replace(/[\r\n]/g, ' ')}
-- Gerado pelo Light Programmer. Não sobrescreve: se algum número já estiver em uso, nada é criado.
local TITLE = ${lua(title)}
local BLOCKS = {
${blocks.map(b => `  { ref = ${lua(b.ref)}, name = ${lua(maName(b.name))},${b.key ? ` exec = ${lua(`Executor ${b.key.at}`)}, page = ${b.key.page},` : ''} cmds = {\n${[...b.lines, ...(b.key?.lines ?? [])].map(l => `    ${lua(l)},`).join('\n')}\n  } },`).join('\n')}
}

local function exists(ref)
  return gma.show.getobj.handle(ref) ~= nil
end

local function run()
  local busy = {}
  for _, b in ipairs(BLOCKS) do
    if exists(b.ref) then busy[#busy + 1] = b.ref .. " (" .. b.name .. ")" end
    if b.exec and exists(b.exec) then busy[#busy + 1] = b.exec .. " (" .. b.name .. ")" end
  end
  if #busy > 0 then
    gma.gui.msgbox(TITLE, "Nada foi criado. Ja existem:\\n" .. table.concat(busy, "\\n"))
    return
  end
  if not gma.gui.confirm(TITLE, "Criar " .. #BLOCKS .. " objetos? O programmer sera limpo.") then return end
  local failed = {}
  for _, b in ipairs(BLOCKS) do
    if b.page and not exists("Page " .. b.page) then gma.cmd("Store Page " .. b.page) end
    for i, c in ipairs(b.cmds) do
      gma.cmd(c)
      if i % 25 == 0 then gma.sleep(0.02) end
    end
    gma.sleep(0.05)
    if not exists(b.ref) then
      failed[#failed + 1] = b.ref .. " (" .. b.name .. ")"
      gma.feedback("Light Programmer: FALHOU " .. b.ref)
    end
  end
  if #failed > 0 then
    gma.gui.msgbox(TITLE, "Nao foram criados:\\n" .. table.concat(failed, "\\n"))
  else
    gma.gui.msgbox(TITLE, #BLOCKS .. " objetos criados e conferidos.")
  end
end

return run
`;
}
export function buildPackage(c: Ctx, sel: Selection, at: string, version: string): Package {
  const blocks = collect(c, sel), issues = check(c, sel, blocks), p: Project = c.project, base = `LP_${slug(p.name)}`, title = maName(p.name), files: Record<string, string> = {};
  const usable = blocks.filter(b => b.lines.length);
  if (usable.length) {
    files[`plugins/${base}.lua`] = pluginLua(usable, title);
    files[`plugins/${base}.xml`] = doc(`\t<Plugin index="1" execute_on_load="0" name="${esc(title)}" luafile="${base}.lua" />`, at);
  }
  if (sel.macros && p.macros.length) files[`macros/${base}_Macros.xml`] = macroXml(p.macros.map(m => ({ index: m.maId, name: maName(m.name), lines: macroLines(c, m).lines })), at);
  const used = p.fixtures.map(f => ({ f, pr: c.profiles.find(x => x.id === f.profileId) }));
  files['Patch.csv'] = '\ufeff' + [['ID', 'Nome', 'Fabricante', 'Modelo', 'Modo', 'Universo', 'Endereço', 'X', 'Y', 'Z'], ...used.map(({ f, pr }) => [f.fid, f.name, pr?.maker, pr?.model, pr?.mode, f.universe, f.address, f.pos.x, f.pos.y, f.pos.z])].map(r => r.map(v => { const s = String(v ?? ''); return `"${(/^[=+@]|^-(?!\d)/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(';')).join('\r\n');
  const report = [`RELATÓRIO DE EXPORTAÇÃO: ${p.name}`, `Gerado em ${at} pelo Light Programmer ${version}`, '', `OBJETOS (${usable.length + (sel.macros ? p.macros.length : 0)})`, ...usable.map(b => `  ${b.ref.padEnd(18)} ${b.type.padEnd(16)} ${b.name}  [${b.lines.length} comandos]${b.key ? `  Executor ${b.key.at}` : ''}`), ...(sel.macros ? p.macros.map(m => `  ${`Macro 1.${m.maId}`.padEnd(18)} ${'Macro'.padEnd(16)} ${m.name}`) : []), '', `PENDÊNCIAS (${issues.length})`, ...(issues.length ? issues.map(i => `  [${i.level.toUpperCase()}] ${i.object}: ${i.text}`) : ['  Nenhuma.']), '', 'O QUE PRECISA EXISTIR NO SHOW ANTES DE IMPORTAR', ...used.map(({ f, pr }) => `  Fixture ${f.fid}: ${pr?.model ?? '?'}, atributos ${pr?.channels.map(x => x.attr).join(', ') ?? '?'}`), '', 'COMPATIBILIDADE', '  Estrutura XML de macros e plugins baseada em arquivos exportados da grandMA2 3.9.60 e 3.9.61.', '  Este pacote não foi verificado em uma mesa. Confira cada objeto depois de importar.', ''].join('\r\n');
  files['Relatorio.txt'] = '\ufeff' + report;
  files['Como_importar.txt'] = '\ufeff' + [`COMO IMPORTAR "${p.name}" NA grandMA2`, '', '1. Faça uma cópia de segurança do show da mesa.', '2. Confira no Patch se os aparelhos têm os mesmos IDs e atributos listados em Relatorio.txt.', '3. Copie o conteúdo das pastas "plugins" e "macros" deste pacote para as pastas de mesmo nome da grandMA2.', '   No onPC elas ficam em C:\\ProgramData\\MA Lighting Technologies\\grandma\\gma2_V_x.x.x\\', '   Em um pendrive, use a pasta gma2 e escolha o drive com SelectDrive.', ...(usable.length ? [`4. No pool Plugins, edite uma posição vazia, toque em Import e escolha ${base}.`, '5. Toque no plugin. Ele confere se os números estão livres, pede confirmação e cria os objetos.', '   Se algum número já estiver em uso, nada é alterado.', '   Atenção: o programmer é limpo durante a criação.'] : []), ...(files[`macros/${base}_Macros.xml`] ? [`6. No pool Macros, importe ${base}_Macros em posições vazias:`, `   Import "${base}_Macros" At Macro ${Math.min(...p.macros.map(m => m.maId))}`] : []), '7. Confira cada objeto antes de levar para o show real.', ''].join('\r\n');
  files['Manifest.json'] = JSON.stringify({ format: 'light-programmer/1', app: version, project: p.name, createdAt: at, target: 'grandMA2 3.9.x', validatedOnConsole: false, objects: usable.map(b => ({ ref: b.ref, type: b.type, name: b.name, commands: b.lines.length, needs: b.needs })), macros: sel.macros ? p.macros.map(m => ({ ref: `Macro 1.${m.maId}`, name: m.name })) : [], issues, files: [...Object.keys(files), 'Manifest.json'] }, null, 2);
  return { files, blocks: usable, issues, ok: !issues.some(i => i.level === 'erro'), base };
}

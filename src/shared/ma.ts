import { keyAt, keyError, keyLines } from './deskkey.ts';
import type { DeskKey, Effect, Fixture, Group, MacroObj, Motion, Preset, Profile, Project, Scene, Values, Vec3 } from './types.ts';
import { PRESET_POOL } from './types.ts';
import { capabilities } from './profiles.ts';
import { deskRot } from './geometry.ts';
import { bake, isNative, loopMs, periodMs, phaseSpan, sampleFx } from './fx.ts';
import { duration, motionValues, sampleMotion, smoothPoints } from './motion.ts';

/** Remove o que quebraria a linha de comando da MA2: aspas, ponto e vírgula, $, quebras. */
export const maName = (s: string) => s.replace(/["$;@\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Sem nome';
const num = (v: number) => String(+v.toFixed(3));
export const list = (ids: number[]) => [...ids].sort((a, b) => a - b).join(' + ');
export const COLOR_ATTRS = ['COLORRGB1', 'COLORRGB2', 'COLORRGB3', 'COLOR1'];

/** Monta o mínimo de linhas: aparelhos com o mesmo valor vão juntos. O ";" é obrigatório: sem ele, o onPC 3.9.63.11 só altera o primeiro aparelho. */
export function valueLines(perFixture: { fid: number; values: Values }[]): string[] {
  const by = new Map<string, number[]>();
  for (const { fid, values } of perFixture) for (const [a, v] of Object.entries(values)) { const k = `${a}|${num(v)}`; by.set(k, [...(by.get(k) ?? []), fid]); }
  return [...by].map(([k, ids]) => { const [a, v] = k.split('|'); return `Fixture ${list(ids)}; Attribute "${a}" At ${v}`; });
}
/** Segura os efeitos e sequences da mesa nos atributos que já estão no programmer. Sem isso, um efeito relativo se soma ao valor enviado. Off Attribute solta. */
export const stompLines = (fids: number[]): string[] => Array.from({ length: Math.ceil(fids.length / 30) }, (_, i) => `Fixture ${fids.slice(i * 30, i * 30 + 30).join(' + ')}; Stomp`);
export const releaseLines = (items: { fid: number; attrs: string[] }[]): string[] => {
  const by = new Map<string, number[]>(); for (const { fid, attrs } of items) for (const a of attrs) by.set(a, [...(by.get(a) ?? []), fid]);
  const sel = new Map<string, string[]>(); for (const [a, ids] of by) sel.set(list(ids), [...(sel.get(list(ids)) ?? []), a]);
  return [...sel].flatMap(([ids, attrs]) => ['ClearSelection', `SelFix Fixture ${ids}`, ...attrs.map(a => `Off Attribute "${a}"`), 'ClearSelection']);
};

/** Um bloco cria um objeto. ref é o endereço usado para checar se já existe e se foi criado. */
/** key: botão ou fader ligado à sequence, com os comandos que fazem a ligação. */
export interface Block { key?: { at: string; page: number; lines: string[] }; type: string; name: string; ref: string; lines: string[]; warnings: string[]; needs: string[] }
export interface Ctx { project: Project; profiles: Profile[] }
const prof = (c: Ctx, f: Fixture) => c.profiles.find(p => p.id === f.profileId);
const NO_GROUP = 'O grupo deste efeito foi excluído. Escolha outro na tela Efeitos.';
export const fixturesOf = (c: Ctx, groupId?: string): Fixture[] => (c.project.groups.find(g => g.id === groupId)?.fixtureIds ?? []).flatMap(id => c.project.fixtures.find(f => f.id === id) ?? []);
/** Número do efeito no pool Effects. */
export const fxNo = (e: Effect) => e.fxId ?? e.maId;
const keyed = (b: Block, seq: number, k?: DeskKey): Block => { if (!k || !b.lines.length) return b; const bad = keyError(k); return bad ? { ...b, warnings: [...b.warnings, bad] } : { ...b, key: { at: keyAt(k), page: k.page, lines: keyLines(seq, k) } }; };
export const presetRef = (p: Preset) => `Preset ${PRESET_POOL[p.category]}.${p.maId}`;

export function groupBlock(c: Ctx, g: Group): Block {
  const f = fixturesOf(c, g.id);
  // Um comando por aparelho mantém a ordem de seleção, que define a fase dos efeitos.
  return { type: 'Grupo', name: g.name, ref: `Group ${g.maId}`, needs: [], warnings: f.length ? [] : ['Grupo sem aparelhos.'], lines: f.length ? ['ClearAll', ...f.map(x => `SelFix Fixture ${x.fid}`), `Store Group ${g.maId} /nc`, `Label Group ${g.maId} "${maName(g.name)}"`, 'ClearAll'] : [] };
}
export function presetBlock(c: Ctx, p: Preset): Block {
  const vals = Object.entries(p.perFixture).flatMap(([id, values]) => { const f = c.project.fixtures.find(x => x.id === id); return f && Object.keys(values).length ? [{ fid: f.fid, values }] : []; });
  const ref = presetRef(p);
  return { type: 'Preset', name: p.name, ref, needs: [], warnings: vals.length ? [] : ['Preset sem valores para os aparelhos do projeto.'], lines: vals.length ? ['ClearAll', ...valueLines(vals), `Store ${ref} /selective /nc`, `Label ${ref} "${maName(p.name)}"`, 'ClearAll'] : [] };
}
/** Números do Form Pool padrão observados em plugins publicados. Conferir no show de laboratório. */
export const FORMS = { sin: 8, cos: 9 };
export function effectBlock(c: Ctx, e: Effect): Block {
  const all = fixturesOf(c, e.groupId), pos = all.filter(f => { const p = prof(c, f); return p && capabilities(p).has('position'); });
  if (!isNative(e)) return bakedEffect(c, e, all);
  const lines: [string, number, number, number][] = [];
  const pan = (form: number, k = 1) => lines.push(['PAN', form, e.sizePan, k]), tilt = (form: number, k = 1) => lines.push(['TILT', form, e.sizeTilt, k]);
  if (e.kind === 'circle') { pan(FORMS.sin); tilt(FORMS.cos); }
  else if (e.kind === 'eight') { pan(FORMS.sin); tilt(FORMS.sin, 2); }
  else if (e.kind === 'sweep') pan(FORMS.sin);
  else if (e.kind === 'diagonal') { pan(FORMS.sin); tilt(FORMS.sin); }
  else tilt(FORMS.sin);
  const id = `1.${fxNo(e)}`, span = phaseSpan(e), g = c.project.groups.find(x => x.id === e.groupId);
  return {
    type: 'Efeito nativo', name: e.name, ref: `Effect ${id}`, needs: g ? [`Group ${g.maId}`] : [], warnings: pos.length ? [] : [g ? 'O grupo não tem aparelhos com Pan/Tilt.' : NO_GROUP],
    // O efeito precisa existir antes da primeira linha: sem isso, o onPC 3.9.63.11 responde #14 OBJECT DOES NOT EXIST.
    lines: pos.length ? ['ClearAll', `Store Effect ${id} /nc`, ...lines.flatMap(([attr, form, size, k], i) => [
      ...pos.map(f => `SelFix Fixture ${f.fid}`), `Store Effect ${id}.${i + 1} /o /nc`, `Assign Attribute "${attr}" Effect ${id}.${i + 1}`, `Assign Form ${form} Effect ${id}.${i + 1}`,
      `Assign Effect ${id}.${i + 1} /mode="rel"`, `Assign Effect ${id}.${i + 1} /lowvalue=${num(-size)} /highvalue=${num(size)}`, `Assign Effect ${id}.${i + 1} /speed=${num(e.bpm * k)}`,
      `Assign Effect ${id}.${i + 1} /phase="0..${num(span * k)}"`, `Assign Effect ${id}.${i + 1} /dir="${e.reverse ? '<' : '>'}"`, 'ClearAll']), `Label Effect ${id} "${maName(e.name)}"`] : [],
  };
}
const MAX_STEPS = 240;
/** Para repetir, a cue 1 também é disparada por tempo. Um "Goto Cue 1" na última cue pula o último passo e pode religar a sequence depois do Off (medido no onPC 3.9.63.11). */
/** Na primeira cue, segura os efeitos da mesa nos mesmos atributos. Sem isso, um efeito relativo de outra sequence se soma ao movimento. Medido no onPC 3.9.63. */
const stomp = (lines: string[]) => { const f = [...new Set(lines.flatMap(l => (/^Fixture ([\d+ ]+)/.exec(l)?.[1] ?? '').split('+').map(Number).filter(Boolean)))]; return stompLines(f); };
function timeline(type: string, name: string, seq: number, steps: { dt: number; fade: number; lines: string[] }[], loop: boolean, warnings: string[]): Block {
  const s = `Sequence ${seq}`;
  return { type, name, ref: s, needs: [], warnings, lines: steps.length ? ['ClearAll', ...steps.flatMap((st, i) => {
    const q = `Cue ${i + 1} ${s}`;
    return [...st.lines, ...(i ? [] : stomp(st.lines)), `Store ${q} /nc`, `Assign Fade ${num(st.fade)} ${q}`, ...(i || (loop && steps.length > 1) ? [`Assign ${q} /trig="time" /trigtime=${num(st.dt)}`] : [])];
  }), `Label ${s} "${maName(name)}"`, 'ClearAll'] : [] };
}
function bakedEffect(c: Ctx, e: Effect, fixtures: Fixture[]): Block {
  const warnings: string[] = [], total = loopMs(e), n = fixtures.length, { per, fade } = bake(e, n), chase = !fade;
  const wanted = Math.round((total / periodMs(e)) * per), count = Math.min(MAX_STEPS, wanted);
  if (count < wanted) warnings.push(`Reduzido de ${wanted} para ${count} passos.`);
  const steps = Array.from({ length: n ? count : 0 }, (_, k) => ({ dt: total / count / 1000, fade: chase ? 0 : total / count / 1000, lines: valueLines(fixtures.flatMap((f, i) => { const p = prof(c, f); return p ? [{ fid: f.fid, values: sampleFx(e, p, i, n, (k * total) / count + (chase ? 1 : 0)) }] : []; })) }));
  const useful = steps.some(s => s.lines.length) ? steps : [];
  if (!useful.length) warnings.push(c.project.groups.some(g => g.id === e.groupId) ? 'Nenhum aparelho do grupo tem os atributos deste efeito.' : NO_GROUP);
  return keyed(timeline('Efeito em cues', e.name, e.maId, useful, true, warnings), e.maId, e.key);
}
export function motionBlock(c: Ctx, m: Motion): Block {
  const warnings: string[] = [], pts = smoothPoints(m.points, m.smooth), total = duration(m) / m.speed;
  let step = Math.max(50, m.stepMs); if (total / step > MAX_STEPS) { step = total / MAX_STEPS; warnings.push(`Passo aumentado para ${Math.round(step)} ms para caber em ${MAX_STEPS} cues.`); }
  const fx = m.fixtureIds.flatMap(id => c.project.fixtures.find(f => f.id === id) ?? []), prev: Record<string, Values> = {};
  const count = total ? Math.ceil(total / step) + 1 : 0, dt = count > 1 ? total / (count - 1) / 1000 : 0;
  const steps = Array.from({ length: count }, (_, k) => { const s = sampleMotion({ ...m, loop: false }, (k * total) / (count - 1), pts)!; return { dt, fade: m.interp === 'hold' ? 0 : dt, lines: valueLines(fx.flatMap(f => { const p = prof(c, f); if (!p) return []; const v = motionValues(m, s.p, f, p, prev[f.id]); prev[f.id] = v; return [{ fid: f.fid, values: v }]; })) }; });
  // Desenho fechado em repetição: a última cue seria igual à primeira e pararia um passo a cada volta.
  const a = pts[0], z = pts[pts.length - 1]; if (m.loop && steps.length > 3 && Math.hypot(a.x - z.x, a.y - z.y) < 0.02) steps.pop();
  if (!fx.length) warnings.push('Os aparelhos deste movimento foram excluídos do projeto. Abra o Gravador, em Editar, e escolha outros.');
  else if (!steps.some(s => s.lines.length)) warnings.push('A gravação não gera valores para os aparelhos escolhidos.');
  return keyed(timeline('Movimento', m.name, m.maId, steps.some(s => s.lines.length) ? steps : [], m.loop, warnings), m.maId, m.key);
}
export function sceneBlock(c: Ctx, s: Scene): Block {
  const S = `Sequence ${s.maId}`, warnings: string[] = [], needs = new Set<string>(), lines = ['ClearAll']; let running: string[] = [];
  s.cues.forEach((q, i) => {
    const Q = `Cue ${i + 1} ${S}`, cmds: string[] = running.map(r => `Off ${r}`); running = [];
    if (!q.items.length) warnings.push(`Cue ${i + 1} está vazia.`);
    // Presets antes dos efeitos: o efeito relativo precisa de uma posição de base.
    for (const it of [...q.items].sort((a, b) => Number(a.kind === 'effect') - Number(b.kind === 'effect'))) {
      const g = c.project.groups.find(x => x.id === it.groupId); if (!g) { warnings.push(`Cue ${i + 1}: grupo não encontrado.`); continue; }
      if (it.kind === 'preset') {
        const p = c.project.presets.find(x => x.id === it.refId); if (!p) { warnings.push(`Cue ${i + 1}: preset não encontrado.`); continue; }
        if (!g.fixtureIds.some(id => p.perFixture[id])) warnings.push(`Cue ${i + 1}: "${p.name}" não tem valores para "${g.name}".`);
        needs.add(`Group ${g.maId}`); needs.add(presetRef(p)); lines.push(`Group ${g.maId} At ${presetRef(p)}`);
      } else {
        const e = c.project.effects.find(x => x.id === it.refId); if (!e) { warnings.push(`Cue ${i + 1}: efeito não encontrado.`); continue; }
        if (isNative(e)) {
          needs.add(`Group ${g.maId}`); needs.add(`Effect 1.${fxNo(e)}`);
          if (!q.items.some(o => o.groupId === g.id && o.kind === 'preset' && ['position', 'all'].includes(c.project.presets.find(p => p.id === o.refId)?.category ?? ''))) lines.push(...valueLines(fixturesOf(c, g.id).filter(f => { const p = prof(c, f); return p && capabilities(p).has('position'); }).map(f => ({ fid: f.fid, values: { PAN: e.centerPan, TILT: e.centerTilt } }))));
          lines.push(`Group ${g.maId} At Effect 1.${fxNo(e)}`);
        } else { needs.add(`Sequence ${e.maId}`); cmds.push(`Go Sequence ${e.maId}`); running.push(`Sequence ${e.maId}`); if (e.groupId !== g.id) warnings.push(`Cue ${i + 1}: "${e.name}" foi criado para outro grupo.`); }
      }
    }
    const m = c.project.macros.find(x => x.id === q.macroId); if (m) { needs.add(`Macro 1.${m.maId}`); cmds.push(`Macro 1.${m.maId}`); }
    lines.push(`Store ${Q} /nc`, `Label ${Q} "${maName(q.name)}"`, `Assign Fade ${num(q.fade)} ${Q}`, `Assign Delay ${num(q.delay)} ${Q}`);
    if (q.trig === 'follow') lines.push(`Assign ${Q} /trig="follow"`);
    if (q.trig === 'time') lines.push(`Assign ${Q} /trig="time" /trigtime=${num(q.trigTime)}`);
    if (cmds.length) lines.push(`Assign ${Q} /cmd="${[...new Set(cmds)].join('; ')}"`);
    lines.push('ClearAll');
  });
  lines.push(`Label ${S} "${maName(s.name)}"`);
  if (s.executor) { if (/^\d+\.\d+$/.test(s.executor)) lines.push(`Assign ${S} At Executor ${s.executor}`); else warnings.push('Executor inválido: use página.número, por exemplo 1.5.'); }
  if (!s.cues.length) warnings.push('Cena sem cues.');
  return { type: 'Cena', name: s.name, ref: S, needs: [...needs], warnings, lines: s.cues.length ? lines : [] };
}

/** Um efeito nativo precisa de uma cue que o chame para poder rodar, parar e ficar em um botão da mesa. */
export const nativeCue = (c: Ctx, e: Effect): Block => keyed({ ...sceneBlock(c, { id: e.id, maId: e.maId, name: e.name, category: '', executor: '', cues: [{ id: 'q', name: e.name, fade: 0.5, delay: 0, trig: 'go', trigTime: 0, items: [{ id: 'i', groupId: e.groupId, kind: 'effect', refId: e.id }] }] }), type: 'Efeito nativo' }, e.maId, e.key);

export interface MacroLine { text: string; delay?: number }
/** Números das macros que esta chama, por passo próprio ou por comando livre. */
const calls = (m: MacroObj): number[] => m.steps.flatMap(s => (s.kind === 'macro' ? [Number(s.text)] : s.kind === 'cmd' ? [...(s.text ?? '').matchAll(/\bMacro (?:1\.)?(\d+)/gi)].map(x => Number(x[1])) : [])).filter(Boolean);
/** Verdadeiro se, começando pela macro n, a execução chega na macro alvo. */
function reaches(c: Ctx, n: number, goal: number, seen = new Set<number>()): boolean { if (n === goal) return true; if (seen.has(n)) return false; seen.add(n); return c.project.macros.filter(x => x.maId === n).some(x => calls(x).some(k => reaches(c, k, goal, seen))); }
/** Macro criada linha por linha no pool. A mesa corta o texto de /cmd na primeira aspa interna. Medido no onPC 3.9.63.11. */
export function macroBlock(c: Ctx, m: MacroObj): Block {
  const r = macroLines(c, m), ref = `Macro 1.${m.maId}`, text = r.lines.map(l => l.text.replace(/\bAttribute "(\w+)"/gi, 'Attribute $1')), quoted = text.find(t => t.includes('"')), warnings = [...r.errors];
  if (quoted) warnings.push(`O comando ${quoted} tem aspas, e a mesa não as aceita neste envio. Tire as aspas ou use a tela Exportar.`); if (!warnings.length && !text.length) warnings.push('A macro só tem anotações. Adicione uma ação.');
  const lines = warnings.length ? [] : [`Store ${ref}`, `Store ${ref}.1${text.length > 1 ? ` Thru ${ref.slice(6)}.${text.length}` : ''}`, ...r.lines.map((l, i) => `Assign ${ref}.${i + 1} ${l.delay ? `/wait=${num(l.delay)}` : `/cmd="${text[i]}"`}`), `Label ${ref} "${maName(m.name)}"`];
  return { type: 'Macro', name: m.name, ref, lines, warnings, needs: r.needs };
}
export function macroLines(c: Ctx, m: MacroObj): { lines: MacroLine[]; errors: string[]; needs: string[] } {
  const lines: MacroLine[] = [], errors: string[] = [], needs = new Set<string>(); let cond = '';
  m.steps.forEach((s, i) => {
    const at = `Passo ${i + 1}`; let text = '';
    if (s.kind === 'group') { const g = c.project.groups.find(x => x.id === s.ref); if (g) { text = `SelFix Group ${g.maId}`; needs.add(`Group ${g.maId}`); } else errors.push(`${at}: escolha um grupo.`); }
    else if (s.kind === 'preset') { const p = c.project.presets.find(x => x.id === s.ref); if (p) { text = `At ${presetRef(p)}`; needs.add(presetRef(p)); } else errors.push(`${at}: escolha um preset.`); }
    else if (s.kind === 'effect') { const e = c.project.effects.find(x => x.id === s.ref); if (e) { const r = isNative(e) ? `Effect 1.${fxNo(e)}` : `Sequence ${e.maId}`; text = isNative(e) ? `At ${r}` : `Go ${r}`; needs.add(r); } else errors.push(`${at}: escolha um efeito.`); }
    else if (s.kind === 'wait') { if (!((s.seconds ?? 0) > 0)) errors.push(`${at}: informe um tempo maior que zero.`); else { lines.push({ text: '', delay: s.seconds }); return; } }
    else if (s.kind === 'execGo' || s.kind === 'execOff') { if (/^\d+(\.\d+)?$/.test(s.text ?? '')) text = `${s.kind === 'execGo' ? 'Go' : 'Off'} Executor ${s.text}`; else errors.push(`${at}: informe o executor, por exemplo 1.5.`); }
    else if (s.kind === 'macro') { if (/^\d+$/.test(s.text ?? '')) { text = `Macro 1.${Number(s.text)}`; if (Number(s.text) !== m.maId) needs.add(text); } else errors.push(`${at}: informe o número da macro.`); }
    else if (s.kind === 'if') { if (/^\$\w+\s*(==|<|>)\s*[\w."]+$/.test(s.text ?? '')) { cond = `[${s.text}] `; return; } errors.push(`${at}: use o formato $variavel==valor.`); }
    else if (s.kind === 'comment') return;
    else { const v = validateCommand(s.text ?? ''); if (v.error) errors.push(`${at}: ${v.error}`); text = (s.text ?? '').trim(); }
    if (text) { lines.push({ text: cond + text }); cond = ''; }
  });
  m.steps.forEach((s, i) => { const k = calls({ ...m, steps: [s] }), n = k.find(x => reaches(c, x, m.maId)); if (n !== undefined) errors.push(`Passo ${i + 1}: ${n === m.maId ? 'a macro chama a si mesma' : `a macro ${n} chama esta de volta`} e se repetiria sem parar. Apague o passo ou escolha outra macro.`); });
  if (cond) errors.push('Há uma condição sem ação depois dela.');
  if (!m.steps.length) errors.push('A macro não tem passos.');
  return { lines, errors, needs: [...needs] };
}

const VERBS = 'Assign At Attribute Block Blackout Blind BlindEdit Call Channel Clear ClearActive ClearAll ClearSelection Copy Cue DefGoBack DefGoForward DefGoPause Dmx Effect Executor Export Feature Fix Fixture Flash Freeze FullHighlight Go GoBack Goto Group Highlight Info Invert Kill Label Learn List Load LoadNext LoadPrev Lock Login Macro MAtricks Move Move3D Next Off On Page Park Pause Plugin Preset PresetType Previous Rate Release Rotate3D SelFix Select Sequence SetUserVar SetVar Solo SpecialMaster Speed Stomp Store StoreLook Swop Temp Timecode Toggle Top Unblock Unpark Update Version View World'.toLowerCase().split(' ');
const DANGER = 'Delete Remove NewShow LoadShow DeleteShow SaveShow Shutdown Reboot Restart Import PSR ChangeDest CD EditSetup Logout Telnet Lua'.toLowerCase().split(' ');
/** Checagem de sintaxe básica. critical = exige confirmação explícita do operador. */
export function validateCommand(cmd: string): { error?: string; critical: boolean } {
  const t = cmd.trim(); if (!t) return { error: 'comando vazio.', critical: false };
  if (/[\r\n]/.test(t)) return { error: 'use uma linha por comando.', critical: false };
  if ((t.match(/"/g)?.length ?? 0) % 2) return { error: 'falta fechar as aspas.', critical: false };
  let critical = false;
  for (const part of splitCommands(t)) {
    const w = part.replace(/^\[[^\]]*\]\s*/, '').match(/^[A-Za-z]+(?:3D)?/i)?.[0]?.toLowerCase();
    if (!w) return { error: `"${part}" precisa começar por uma palavra-chave.`, critical };
    if (DANGER.includes(w)) critical = true; else if (!VERBS.includes(w)) return { error: `palavra-chave desconhecida: "${w}".`, critical };
    if (/\/(o|overwrite|remove)\b/i.test(part)) critical = true;
  }
  return { critical };
}
export const splitCommands = (t: string) => (t.match(/(?:[^;"]|"[^"]*")+/g) ?? []).map(s => s.trim()).filter(Boolean);
export const isQuery = (cmd: string) => splitCommands(cmd).every(p => /^(List|Info|Version)\b/i.test(p));

const ansi = /\x1b\[[0-9;?]*[A-Za-z]/g;
export const clean = (raw: string) => raw.replace(ansi, '').replace(/\r/g, '').split('\n').map(l => l.trimEnd()).join('\n').trim();
export const PROMPT = /(^|\n)[^\n]{0,80}\][^\n]{0,4}>\s*$|(^|\n)[A-Z][\w/ .]{0,80}>\s*$/;
export function parseError(raw: string): string | null {
  // A mesa responde "Error : <comando>" e, na linha seguinte, "Error #72: <motivo>". O motivo numerado vale mais.
  const t = clean(raw), m = t.match(/Error\s*(#\d+)\s*:\s*(.*)/i) ?? t.match(/Error\s*()?:\s*(.*)/i); return m ? `${m[1] ? `${m[1]}: ` : ''}${m[2]}`.trim() : null;
}
/** Sem resposta conhecida, assume que existe: é o lado seguro para não sobrescrever. */
export function objectExists(raw: string): boolean { return !(/NO OBJECTS FOUND|DOES NOT EXIST/i.test(clean(raw))); }
/** Nome do objeto na resposta de "List", ou vazio se a mesa não o mostrou. O onPC mostra "Effect 1.5" como "Effect 5". */
export function nameIn(reply: string, ref: string): string {
  const n = ref.split(' ')[1].replace(/^1\.(?=\d+$)/, x => (/^(Effect|Macro)/.test(ref) ? '' : x)).replace('.', '\\.');
  return clean(reply).split('\n').map(l => new RegExp(`^\\S+\\s+${n}\\s+(?:${n}\\s+)?(\\S.*?)(?:\\s{2,}|$)`).exec(l)?.[1]).find(Boolean) ?? '';
}
export function parseList(raw: string): { no: string; name: string; line: string }[] {
  return clean(raw).split('\n').flatMap(line => { const m = line.match(/^\s*(?:(?:Fixture|Channel|Group|Preset|Effect|Sequence|Sequ|Cue|Exec|Executor|Macro)\s+)?(\d+(?:\.\d+)*)\s+(\S.*)$/i); return m ? [{ no: m[1], name: (m[2].startsWith(`${m[1]} `) ? m[2].slice(m[1].length).trim() : m[2]).split(/\s{2,}/)[0].replace(/^"|"$/g, ''), line: line.trim() }] : []; });
}

export interface DeskFixture { fid: number; name: string; type: string; universe: number; address: number }
/** Lê o patch na resposta de "List Fixture". Aparelho sem endereço fica de fora. */
export function parsePatch(reply: string): DeskFixture[] {
  const out: DeskFixture[] = [];
  for (const l of reply.split('\n')) {
    const m = /^\s*Fixture\s+(\d+)\s+(.*)$/.exec(l); if (!m) continue; const c = m[2].split(/\s{2,}/).map(x => x.trim()), k = c.findIndex(x => /^\d{1,3}\.\d{3}$/.test(x)); if (k < 1) continue;
    const [u, a] = c[k].split('.').map(Number); if (u >= 1 && a >= 1 && a <= 512) out.push({ fid: +m[1], name: c[0].replace(/\s+\d+$/, ''), type: c[k - 1].replace(/^\d+\s+/, ''), universe: u, address: a });
  }
  return out;
}
export interface DeskMount { pos: Vec3; rot: Vec3; panInvert: boolean; tiltInvert: boolean; panOffset: number; tiltOffset: number }
/** Montagem do aparelho no Stage da mesa, na resposta de "List Fixture 1.1". */
export function parseMount(reply: string): DeskMount | null {
  const N = '(-?[\\d.]+)', F = '(On|Off)', m = new RegExp(`SubFixture\\s.*?\\s\\d{1,3}\\.\\d{3}\\s+${F}\\s+${F}\\s+${F}\\s+${F}\\s+${F}\\s+${N}\\s+${N}\\s+${F}\\s+\\S+\\s+\\d+ \\d+ \\d+\\s+${N}\\s+${N}\\s+${N}\\s+${N}\\s+${N}\\s+${N}`).exec(reply); if (!m) return null;
  const n = (i: number) => +m[i]; return { pos: { x: n(9), y: n(10), z: n(11) }, rot: { x: n(12), y: n(13), z: n(14) }, panInvert: m[2] === 'On', tiltInvert: m[3] === 'On', panOffset: n(6), tiltOffset: n(7) };
}
/** Comando que acerta no Stage o giro, a montagem e a inclinação do projeto. */
export function rotateLine(f: Pick<Fixture, 'fid' | 'mount' | 'yaw' | 'lean'>): string { const r = deskRot(f), n = (v: number) => String(+v.toFixed(2) || 0); return `Rotate3D Fixture ${f.fid} At ${n(r.x)} ${n(r.y)} ${n(r.z)}`; }
/** Comandos que põem um aparelho já existente no lugar do projeto, no Stage. turn: também acerta giro e montagem. */
export function placeLines(f: Pick<Fixture, 'fid' | 'pos' | 'mount' | 'yaw' | 'lean'>, turn: boolean): string[] {
  const n = (v: number) => String(+v.toFixed(2) || 0); return [`Move3D Fixture ${f.fid} At ${n(f.pos.x)} ${n(f.pos.y)} ${n(f.pos.z)}`, ...(turn ? [rotateLine(f)] : [])];
}
/** Grand Master em %, na resposta de "List SpecialMaster 2.1". */
export const parseMaster = (reply: string): number | null => { const m = /SpecialMaster\s+2\.1\s.*?([\d.]+)%/i.exec(reply); return m ? +m[1] : null; };

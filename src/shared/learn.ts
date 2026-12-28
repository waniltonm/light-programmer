import { ATTRS, fromDmx } from './profiles.ts';
import { type Channel, clamp, type Profile, uid } from './types.ts';

/** Aprender o aparelho: o operador testa cada canal, vê o que acontece e anota a função. No fim, isso vira um perfil. */
export interface Mark { at: number; name: string; color?: string }
export interface Found { ch: number; fn: string; /** Nome dado pelo operador. */ name?: string; /** Curso total de Pan ou Tilt, em graus. */ range?: number; invert?: boolean; /** Valor DMX de repouso. */ rest?: number; marks?: Mark[] }
export interface Learn { universe: number; address: number; first: number; found: Found[]; maker: string; model: string; mode: string; category: string; image?: string; shape?: string; footprint?: number }
export const FADERS = 8;
/** Universos da mesa oferecidos na tela. */
export const UNIVERSES = 10;
export const freshLearn = (): Learn => ({ universe: 1, address: 1, first: 1, found: [], maker: '', model: '', mode: '', category: '' });

const CMY: [string, string][] = [['CMY1', 'Ciano'], ['CMY2', 'Magenta'], ['CMY3', 'Amarelo']];
const FINE: [string, string][] = [['FINE:PAN', 'Pan fino'], ['FINE:TILT', 'Tilt fino'], ['FINE:DIM', 'Dimmer fino'], ['FINE:*', 'Fino do canal anterior']];
const RGB: Record<string, string> = { COLORRGB1: 'Vermelho', COLORRGB2: 'Verde', COLORRGB3: 'Azul' };
/** Funções que o operador pode escolher, em grupos. */
export const FN_GROUPS: { label: string; fns: [string, string][] }[] = (() => {
  const l = (a: string): [string, string] => [a, RGB[a] ?? ATTRS.find(x => x.attr === a)!.label], rest = (used: string[]) => ATTRS.map(a => a.attr).filter(a => !used.includes(a));
  const main = ['DIM', 'SHUTTER', 'PAN', 'TILT'], cor = ATTRS.map(a => a.attr).filter(a => /^(COLOR|CTO)/.test(a)), gobo = ATTRS.map(a => a.attr).filter(a => /^(GOBO|PRISMA|EFFECT|ANIMATION)/.test(a));
  return [{ label: 'Luz e movimento', fns: main.map(l) }, { label: 'Ajuste fino (16 bits)', fns: FINE }, { label: 'Cor', fns: [...cor.map(l), ...CMY] }, { label: 'Gobo e efeitos', fns: gobo.map(l) }, { label: 'Facho e controle', fns: rest([...main, ...cor, ...gobo]).map(l) }, { label: 'Outros', fns: [['OTHER', 'Outra função'], ['NONE', 'Sem função']] }];
})();
const NAMES = new Map(FN_GROUPS.flatMap(g => g.fns));
export const fnLabel = (f: Found) => f.name?.trim() || NAMES.get(f.fn) || f.fn;
const REPEAT = ['OTHER', 'NONE', 'FINE:*'], twin = (fn: string) => fn.replace(/^CMY/, 'COLORRGB');
/** Cada função só pode ficar em um canal. Vermelho e Ciano usam o mesmo atributo na mesa. */
export const taken = (l: Learn, fn: string, ch: number) => !REPEAT.includes(fn) && l.found.some(f => f.ch !== ch && twin(f.fn) === twin(fn));
export const foundAt = (l: Learn, ch: number) => l.found.find(f => f.ch === ch);
export function setFound(l: Learn, ch: number, v: Partial<Found> | null): Learn {
  const o = foundAt(l, ch), rest = l.found.filter(f => f.ch !== ch); if (!v) return { ...l, found: rest };
  // Trocar a função descarta o que só valia para a anterior.
  const base: Found = o && (v.fn === undefined || v.fn === o.fn) ? o : { ch, fn: 'OTHER' }; return { ...l, found: [...rest, { ...base, ...v, ch }].sort((a, b) => a.ch - b.ch) };
}
/** O último canal com alguma função anotada indica o tamanho do aparelho. */
export const lastFound = (l: Learn) => Math.max(0, ...l.found.map(f => f.ch));
export const footprintOf = (l: Learn) => Math.max(lastFound(l), l.footprint ?? 0, 1);
export const missing = (l: Learn): number[] => Array.from({ length: footprintOf(l) }, (_, i) => i + 1).filter(c => !foundAt(l, c));
export const guessCategory = (l: Learn) => { const has = (a: string) => l.found.some(f => twin(f.fn) === a); return has('PAN') || has('TILT') ? 'Spot' : has('COLORRGB1') ? 'PAR' : has('DIM') && l.found.filter(f => f.fn !== 'NONE').length === 1 ? 'Dimmer' : has('SHUTTER') ? 'Strobe' : 'Outro'; };

export function learnProfile(l: Learn): { profile: Profile; errors: string[] } {
  const errors: string[] = [], channels: Channel[] = []; let other = 0;
  for (const f of l.found) {
    if (f.fn === 'NONE' || f.fn.startsWith('FINE:')) continue;
    const attr = f.fn === 'OTHER' ? `DUMMY${++other > 1 ? other : ''}` : twin(f.fn), move = attr === 'PAN' || attr === 'TILT', half = (f.range ?? (attr === 'PAN' ? 540 : 270)) / 2, cmy = f.fn.startsWith('CMY');
    let from = move ? -half : cmy ? 100 : 0, to = move ? half : cmy ? 0 : 100; if (f.invert) [from, to] = [to, from];
    const c: Channel = { attr, name: fnLabel(f), coarse: f.ch, from, to, def: /^COLORRGB[123]$|^SHUTTER$/.test(attr) ? 100 : 0 };
    if (f.rest !== undefined) c.def = fromDmx(c, f.rest);
    const m = [...(f.marks ?? [])].sort((a, b) => a.at - b.at).filter((x, i, a) => !i || x.at > a[i - 1].at);
    if (m.length) c.slots = m.map((x, i) => { const dmxTo = i < m.length - 1 ? m[i + 1].at - 1 : 255; return { name: x.name.trim() || `Faixa ${i + 1}`, dmxFrom: x.at, dmxTo, value: fromDmx(c, (x.at + dmxTo) / 2), ...(x.color ? { color: x.color } : {}) }; });
    channels.push(c);
  }
  for (const f of l.found.filter(x => x.fn.startsWith('FINE:'))) {
    const a = f.fn.slice(5), c = channels.find(x => (a === '*' ? x.coarse === f.ch - 1 : x.attr === a));
    if (!c) errors.push(a === '*' ? `Canal ${f.ch}: o canal ${f.ch - 1} precisa ter uma função para receber o ajuste fino.` : `Canal ${f.ch}: falta achar o canal principal de ${NAMES.get(f.fn)!.replace(' fino', '')}.`);
    else if (c.fine) errors.push(`Canal ${f.ch}: ${c.name} já tem ajuste fino no canal ${c.fine}.`); else c.fine = f.ch;
  }
  const footprint = footprintOf(l), has = (a: string) => channels.some(c => c.attr === a), mix = l.found.some(f => f.fn.startsWith('CMY')) ? 'cmy' as const : has('COLORRGB1') && has('COLORRGB2') && has('COLORRGB3') ? 'rgb' as const : undefined;
  return { errors, profile: { id: uid('prf'), maker: l.maker.trim(), model: l.model.trim(), mode: l.mode.trim() || `${footprint} ${footprint === 1 ? 'canal' : 'canais'}`, category: l.category || guessCategory(l), description: 'Criado com Aprender aparelho.', footprint, channels, ...(mix ? { mix } : {}), ...(l.image ? { image: l.image } : {}), ...(l.shape ? { shape: l.shape } : {}) } };
}

/** A mesa recebe porcentagem e corta as casas: 1% vira DMX 2. A sobra garante o valor exato. Medido no onPC 3.9.63.11. */
export const dmxLine = (universe: number, ch: number, v: number) => { const x = clamp(Math.round(v), 0, 255); return `Dmx ${universe}.${ch} At ${x === 255 ? 100 : x ? +((x + 0.3) / 2.55).toFixed(2) : 0}`; };
/** Solta os canais do teste de DMX. Canais vizinhos vão em um comando só. */
export function dmxOff(keys: string[]): string[] {
  const l = keys.map(k => k.split('.').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]), runs: [number, number, number][] = [];
  for (const [u, c] of l) { const r = runs.at(-1); if (r && r[0] === u && r[2] === c - 1) r[2] = c; else runs.push([u, c, c]); }
  return runs.map(([u, a, b]) => (a === b ? `Off Dmx ${u}.${a}` : `Off Dmx ${u}.${a} Thru ${u}.${b}`));
}

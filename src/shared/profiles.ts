import type { Capability, Channel, Fixture, Profile, Slot, Values } from './types.ts';
import { clamp } from './types.ts';

const ch = (attr: string, name: string, coarse: number, from: number, to: number, def: number, extra: Partial<Channel> = {}): Channel => ({ attr, name, coarse, from, to, def, ...extra });
const pct = (attr: string, name: string, c: number, def = 0) => ch(attr, name, c, 0, 100, def);
const wheel = (names: [string, string?][]): Slot[] => names.map(([name, color], i) => {
  const w = Math.floor(256 / names.length);
  const dmxFrom = i * w, dmxTo = i === names.length - 1 ? 255 : dmxFrom + w - 1;
  return { name, color, dmxFrom, dmxTo, value: +(((dmxFrom + dmxTo) / 2 / 255) * 100).toFixed(2) };
});
const COLORS: [string, string?][] = [['Aberto', '#ffffff'], ['Vermelho', '#ff1a1a'], ['Laranja', '#ff7a00'], ['Amarelo', '#ffe100'], ['Verde', '#00c853'], ['Azul', '#1546ff'], ['Magenta', '#ff00c8'], ['Ciano', '#00e5ff'], ['UV', '#5a00ff']];
const GOBOS: [string][] = [['Aberto'], ['Pontos'], ['Estrela'], ['Espiral'], ['Barras'], ['Triângulo'], ['Folhas'], ['Vidro']];

const rgbw = () => [pct('DIM', 'Dimmer', 1), pct('COLORRGB1', 'Vermelho', 2, 100), pct('COLORRGB2', 'Verde', 3, 100), pct('COLORRGB3', 'Azul', 4, 100), pct('COLORRGB5', 'Branco', 5), pct('SHUTTER', 'Strobe', 6, 100)];
const dim1 = (shape: string, model: string, description: string): Profile => ({ id: `gen-${shape}`, maker: 'Genérico', model, mode: '1 canal', category: 'Dimmer', shape, footprint: 1, builtin: true, description, channels: [pct('DIM', 'Dimmer', 1)] });
/** Perfis genéricos de partida. O canal e as faixas devem ser conferidos com o manual do aparelho real. */
export const BUILTIN_PROFILES: Profile[] = [
  { id: 'gen-beam', maker: 'Genérico', model: 'Beam com roda de cores', mode: '16 canais', category: 'Beam', shape: 'movbeam', footprint: 16, builtin: true, description: 'Moving beam sem CMY: a cor vem somente da roda.', channels: [
    ch('COLOR1', 'Roda de cores', 1, 0, 100, 0, { slots: wheel(COLORS) }), pct('SHUTTER', 'Shutter', 2, 100), pct('DIM', 'Dimmer', 3), ch('GOBO1', 'Gobo', 4, 0, 100, 0, { slots: wheel(GOBOS) }),
    pct('PRISMA1', 'Prisma', 5), pct('PRISMA1_POS', 'Rotação do prisma', 6), pct('FROST', 'Frost', 8), pct('FOCUS', 'Foco', 9, 50),
    ch('PAN', 'Pan', 10, -270, 270, 0, { fine: 11 }), ch('TILT', 'Tilt', 12, -135, 135, 0, { fine: 13 }), pct('POSITIONMSPEED', 'Velocidade P/T', 14), pct('FIXTUREGLOBALRESET', 'Reset', 16)] },
  { id: 'gen-spot', maker: 'Genérico', model: 'Spot CMY', mode: '20 canais', category: 'Spot', shape: 'movspot', footprint: 20, builtin: true, mix: 'cmy', description: 'Moving spot com mistura CMY, zoom, íris e gobos.', channels: [
    ch('PAN', 'Pan', 1, -270, 270, 0, { fine: 2 }), ch('TILT', 'Tilt', 3, -135, 135, 0, { fine: 4 }), pct('DIM', 'Dimmer', 5), pct('SHUTTER', 'Shutter', 6, 100),
    pct('COLORRGB1', 'Ciano (R)', 7, 100), pct('COLORRGB2', 'Magenta (G)', 8, 100), pct('COLORRGB3', 'Amarelo (B)', 9, 100), pct('CTO', 'CTO', 10),
    ch('GOBO1', 'Gobo fixo', 12, 0, 100, 0, { slots: wheel(GOBOS) }), ch('GOBO2', 'Gobo rotativo', 13, 0, 100, 0, { slots: wheel(GOBOS) }), pct('GOBO2_POS', 'Rotação do gobo', 14),
    pct('PRISMA1', 'Prisma', 15), pct('IRIS', 'Íris', 16, 100), pct('ZOOM', 'Zoom', 17, 50), pct('FOCUS', 'Foco', 18, 50), pct('FROST', 'Frost', 19)] },
  { id: 'gen-wash', maker: 'Genérico', model: 'Wash LED RGBW', mode: '14 canais', category: 'Wash', shape: 'movwash', footprint: 14, builtin: true, mix: 'rgb', description: 'Moving wash de LED com zoom.', channels: [
    ch('PAN', 'Pan', 1, -270, 270, 0, { fine: 2 }), ch('TILT', 'Tilt', 3, -110, 110, 0, { fine: 4 }), pct('POSITIONMSPEED', 'Velocidade P/T', 5), pct('DIM', 'Dimmer', 6), pct('SHUTTER', 'Shutter', 7, 100),
    pct('COLORRGB1', 'Vermelho', 8, 100), pct('COLORRGB2', 'Verde', 9, 100), pct('COLORRGB3', 'Azul', 10, 100), pct('COLORRGB5', 'Branco', 11), pct('ZOOM', 'Zoom', 12, 50)] },
  { id: 'gen-par', maker: 'Genérico', model: 'PAR LED RGBW', mode: '8 canais', category: 'PAR', shape: 'par', footprint: 8, builtin: true, mix: 'rgb', description: 'Refletor fixo de LED.', channels: [
    pct('DIM', 'Dimmer', 1), pct('COLORRGB1', 'Vermelho', 2, 100), pct('COLORRGB2', 'Verde', 3, 100), pct('COLORRGB3', 'Azul', 4, 100), pct('COLORRGB5', 'Branco', 5), pct('SHUTTER', 'Strobe', 6, 100)] },
  { id: 'gen-dim', maker: 'Genérico', model: 'Dimmer', mode: '1 canal', category: 'Dimmer', footprint: 1, builtin: true, description: 'Canal de dimmer convencional.', channels: [pct('DIM', 'Dimmer', 1)] },
  { id: 'gen-uplight', maker: 'Genérico', model: 'Uplight de parede', mode: '6 canais', category: 'PAR', shape: 'uplight', footprint: 6, builtin: true, mix: 'rgb', description: 'Refletor de LED de chão para paredes e colunas.', channels: rgbw() },
  { id: 'gen-ribalta', maker: 'Genérico', model: 'Ribalta LED 1 m', mode: '6 canais', category: 'Wash', shape: 'ribalta', footprint: 6, builtin: true, mix: 'rgb', description: 'Barra de LED controlada inteira.', channels: rgbw() },
  { id: 'gen-strobo', maker: 'Genérico', model: 'Strobo LED', mode: '2 canais', category: 'Strobe', shape: 'strobo', footprint: 2, builtin: true, description: 'Strobo com intensidade e velocidade.', channels: [pct('DIM', 'Dimmer', 1), pct('SHUTTER', 'Strobe', 2)] },
  { id: 'gen-laser', maker: 'Genérico', model: 'Laser RGB', mode: '5 canais', category: 'Outro', shape: 'laser', footprint: 5, builtin: true, mix: 'rgb', description: 'Laser com cor e intensidade. Confira o manual e a segurança do local.', channels: [pct('DIM', 'Dimmer', 1), pct('COLORRGB1', 'Vermelho', 2, 100), pct('COLORRGB2', 'Verde', 3, 100), pct('COLORRGB3', 'Azul', 4, 100), pct('SHUTTER', 'Shutter', 5, 100)] },
  dim1('elipso', 'Elipsoidal', 'Refletor de recorte para teatro e palestras.'), dim1('fresnel', 'Fresnel', 'Refletor de luz suave com porta de recorte.'), dim1('blinder', 'Blinder 4 lâmpadas', 'Luz de plateia controlada em um canal.'), dim1('canhao', 'Canhão seguidor', 'Operado à mão. Só a intensidade fica no DMX.'),
];
/** Desenho 3D do perfil. Sem escolha, usa o tipo do aparelho. */
export const shapeOf = (p?: Profile): string => p?.shape ?? (!p ? 'par' : channelOf(p, 'PAN') ? { Beam: 'movbeam', Wash: 'movwash' }[p.category] ?? 'movspot' : { Dimmer: 'fresnel', Strobe: 'strobo', Spot: 'elipso', Wash: 'ribalta' }[p.category] ?? 'par');
/** Próximo ID e próximos endereços livres para n aparelhos iguais. */
export function nextPatch(fixtures: Fixture[], profiles: Profile[], p: Profile, n: number, desk: { fid: number; universe: number; address: number; foot?: number }[] = []): { fid: number; universe: number; address: number }[] {
  let fid = Math.max(0, ...fixtures.map(f => f.fid), ...desk.map(d => d.fid)), universe = 1, address = 1; const end = (u: number) => fixtures.filter(f => f.universe === u).reduce((m, f) => Math.max(m, f.address + (profiles.find(x => x.id === f.profileId)?.footprint ?? 1)), desk.filter(d => d.universe === u).reduce((m, d) => Math.max(m, d.address + (d.foot ?? 1)), 1)); address = end(1);
  return Array.from({ length: n }, () => { while (address + p.footprint - 1 > 512) { universe++; address = end(universe); } const r = { fid: ++fid, universe, address }; address += p.footprint; return r; });
}

export const ATTRS: { attr: string; label: string }[] = [
  ['PAN', 'Pan'], ['TILT', 'Tilt'], ['DIM', 'Dimmer'], ['SHUTTER', 'Shutter / strobe'], ['COLORRGB1', 'Vermelho / Ciano'], ['COLORRGB2', 'Verde / Magenta'], ['COLORRGB3', 'Azul / Amarelo'], ['COLORRGB5', 'Branco'], ['CTO', 'CTO'], ['COLOR1', 'Roda de cores'],
  ['COLORRGB4', 'Âmbar'], ['COLORRGB15', 'UV'], ['COLORRGB19', 'Lima'], ['COLORTEMPERATURE', 'Temperatura de cor'], ['COLORMIXER', 'Macro de cor'], ['COLOR2', 'Roda de cores 2'],
  ['GOBO1', 'Gobo 1'], ['GOBO1_POS', 'Rotação gobo 1'], ['GOBO2', 'Gobo 2'], ['GOBO2_POS', 'Rotação gobo 2'], ['PRISMA1', 'Prisma'], ['PRISMA1_POS', 'Rotação do prisma'], ['ZOOM', 'Zoom'], ['FOCUS', 'Foco'], ['FROST', 'Frost'], ['IRIS', 'Íris'], ['POSITIONMSPEED', 'Velocidade P/T'], ['FIXTUREGLOBALRESET', 'Reset / controle'],
  ['ANIMATIONWHEEL', 'Roda de animação'], ['EFFECTWHEEL', 'Roda de efeitos'], ['EFFECTINDEXROTATE', 'Rotação do efeito'], ['STROBEDURATION', 'Duração do strobe'], ['DIMMERCURVE', 'Curva do dimmer'], ['MACROS', 'Programas internos'], ['LAMPCONTROL', 'Lâmpada'], ['FANS', 'Ventoinhas'],
  ...['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'].map(x => [`BLADE${x}`, `Faca ${x}`]),
].map(([attr, label]) => ({ attr, label }));

export const channelOf = (p: Profile | undefined, attr: string) => p?.channels.find(c => c.attr === attr);
export function capabilities(p: Profile): Set<Capability> {
  const has = (a: string) => !!channelOf(p, a), s = new Set<Capability>();
  if (has('PAN') && has('TILT')) s.add('position');
  if (has('COLORRGB1') && has('COLORRGB2') && has('COLORRGB3')) s.add(p.mix ?? 'rgb');
  const map: [string, Capability][] = [['DIM', 'dimmer'], ['SHUTTER', 'shutter'], ['COLOR1', 'colorwheel'], ['GOBO1', 'gobo'], ['PRISMA1', 'prism'], ['ZOOM', 'zoom'], ['FOCUS', 'focus'], ['FROST', 'frost'], ['IRIS', 'iris'], ['CTO', 'cto'], ['POSITIONMSPEED', 'speed'], ['FIXTUREGLOBALRESET', 'control']];
  for (const [a, c] of map) if (has(a)) s.add(c);
  return s;
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
/** Converte uma cor para o que o aparelho realmente possui. Devolve null se não há como produzir cor. */
export function colorValues(p: Profile, hex: string): { values: Values; approx?: string } | null {
  const c = capabilities(p), [r, g, b] = rgb(hex);
  if (c.has('rgb') || c.has('cmy')) return { values: { COLORRGB1: +(r / 2.55).toFixed(1), COLORRGB2: +(g / 2.55).toFixed(1), COLORRGB3: +(b / 2.55).toFixed(1) } };
  const slots = channelOf(p, 'COLOR1')?.slots?.filter(s => s.color);
  if (!slots?.length) return null;
  const dist = (s: Slot) => { const q = rgb(s.color!); return (q[0] - r) ** 2 + (q[1] - g) ** 2 + (q[2] - b) ** 2; };
  const best = slots.reduce((a, s) => (dist(s) < dist(a) ? s : a));
  return { values: { COLOR1: best.value }, approx: dist(best) > 400 ? best.name : undefined };
}
export const clampValues = (p: Profile, v: Values): Values => Object.fromEntries(Object.entries(v).flatMap(([a, x]) => { const c = channelOf(p, a); return c && Number.isFinite(x) ? [[a, +clamp(x, Math.min(c.from, c.to), Math.max(c.from, c.to)).toFixed(3)]] : []; }));

export function toDmx(c: Channel, natural: number): { coarse: number; fine?: number } {
  const r = clamp((natural - c.from) / (c.to - c.from), 0, 1);
  if (c.fine) { const v = Math.round(r * 65535); return { coarse: v >> 8, fine: v & 255 }; }
  return { coarse: Math.round(r * 255) };
}
/** Caminho inverso: do DMX lido na mesa para o valor natural do perfil. */
export const fromDmx = (c: Channel, coarse: number, fine = 0): number => +(c.from + (c.fine ? (coarse * 256 + fine) / 65535 : coarse / 255) * (c.to - c.from)).toFixed(3);
export function validateProfile(p: Profile): string[] {
  const e: string[] = [], used = new Map<number, string>(), attrs = new Set<string>();
  if (!p.model.trim()) e.push('Informe o modelo do aparelho.');
  if (!(p.footprint >= 1 && p.footprint <= 512)) e.push('A quantidade de canais deve ficar entre 1 e 512.');
  if (!p.channels.length) e.push('Adicione pelo menos um canal.');
  for (const c of p.channels) {
    if (attrs.has(c.attr)) e.push(`O atributo ${c.attr} aparece mais de uma vez.`);
    attrs.add(c.attr);
    if (c.from === c.to) e.push(`${c.name}: a faixa De / Até precisa ter valores diferentes.`);
    for (const n of [c.coarse, ...(c.fine ? [c.fine] : [])]) {
      if (!Number.isInteger(n) || n < 1 || n > p.footprint) e.push(`${c.name}: canal ${n} fora do modo de ${p.footprint} canais.`);
      if (used.has(n)) e.push(`Canal ${n} usado por ${used.get(n)} e ${c.name}.`);
      used.set(n, c.name);
    }
    for (const s of c.slots ?? []) if (s.dmxFrom < 0 || s.dmxTo > 255 || s.dmxFrom > s.dmxTo) e.push(`${c.name}: faixa DMX inválida em "${s.name}".`);
  }
  return e;
}
export function validatePatch(fixtures: Fixture[], profiles: Profile[]): string[] {
  const e: string[] = [], ids = new Map<number, string>(), dmx = new Map<string, string>();
  for (const f of fixtures) {
    const p = profiles.find(x => x.id === f.profileId);
    if (ids.has(f.fid)) e.push(`O ID ${f.fid} está em "${ids.get(f.fid)}" e "${f.name}".`);
    ids.set(f.fid, f.name);
    if (!Number.isInteger(f.fid) || f.fid < 1) e.push(`"${f.name}": o ID precisa ser um número inteiro a partir de 1.`);
    if (!p) { e.push(`"${f.name}": perfil não encontrado na biblioteca.`); continue; }
    if (f.address < 1 || f.address + p.footprint - 1 > 512) e.push(`"${f.name}": o endereço ${f.universe}.${f.address} passa do canal 512.`);
    for (let i = 0; i < p.footprint; i++) {
      const k = `${f.universe}.${f.address + i}`, o = dmx.get(k);
      if (o) { e.push(`Endereço ${k} em conflito: "${o}" e "${f.name}".`); break; }
      dmx.set(k, f.name);
    }
  }
  return e;
}

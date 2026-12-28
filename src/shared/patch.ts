import { escXml } from './gma2/xml.ts';
import { maName, type DeskFixture } from './ma.ts';
import { ATTRS, toDmx } from './profiles.ts';
import { type Channel, type Fixture, type Profile, type Slot, uid } from './types.ts';

/** Patch nos dois sentidos: tipo da mesa vira perfil, e perfil vira tipo e patch na mesa. */
export interface DeskType { no: number; name: string; short: string; maker: string; footprint: number; mode: string }
/** Resposta de "List FixtureType". As colunas são separadas por dois ou mais espaços. */
export function parseTypes(reply: string): DeskType[] {
  const lines = reply.split('\n'), head = lines.find(l => /LongName/.test(l) && /DMXFootprint/.test(l)); if (!head) return [];
  const at = (n: string) => head.indexOf(n), col = (l: string, a: string, b: string) => l.slice(at(a), at(b)).trim();
  return lines.flatMap(l => { const m = /^\s*FixtureType\s+(\d+)\s/.exec(l); return m ? [{ no: +m[1], name: col(l, 'LongName', 'ShortName'), short: col(l, 'ShortName', 'Manufacturer'), maker: col(l, 'Manufacturer', 'ShortManu'), footprint: parseInt(col(l, 'DMXFootprint', 'Instances')) || 0, mode: col(l, 'Mode', 'Used') }] : []; });
}

/** Comandos que descrevem um tipo de aparelho sem mudar nada na mesa. Cada linha fica abaixo do limite da linha de comando. */
export const typeQuery = (tag: string, no: number): string[] => [
  `LUA "LPo=gma.show.getobj LPp=gma.show.property function LPv(h) local t={} for i=0,(LPp.amount(h) or 0)-1 do local v=LPp.get(h,i) if v and v~='' then t[#t+1]=tostring(LPp.name(h,i))..'='..tostring(v) end end return table.concat(t,string.char(9)) end"`,
  `LUA "function LPd(h,n) local c=tostring(LPo.class(h)) if c:find('MACRO') or c:find('RDM') then return end gma.feedback('${tag}@'..n..'~'..c..'~'..LPv(h)) for i=0,(LPo.amount(h) or 0)-1 do LPd(LPo.child(h,i),n+1) end end"`,
  `LUA "local h=LPo.handle('FixtureType ${Math.trunc(no)}') if h then LPd(h,0) end gma.feedback('${tag}@'..'end#')"`,
];
interface Node { cls: string; p: Record<string, string>; kids: Node[] }
export function typeTree(text: string, tag: string): Node | null {
  const stack: Node[] = [];
  for (const m of text.matchAll(new RegExp(`${tag}@(\\d+)~(\\w+)~([^\\r\\n]*)`, 'g'))) {
    const n: Node = { cls: m[2], p: Object.fromEntries(m[3].split('\t').map(x => [x.slice(0, x.indexOf('=')).replace(/[|\s]/g, '').toLowerCase(), x.slice(x.indexOf('=') + 1).trim()])), kids: [] }, d = +m[1];
    stack.length = d; stack[d - 1]?.kids.push(n); stack[d] = n;
  }
  return stack[0] ?? null;
}
const LABEL: Record<string, string> = { EFFECTWHEEL: 'Roda de efeitos', EFFECTWHEEL2: 'Roda de efeitos 2', EFFECTINDEXROTATE: 'Rotação do efeito', EFFECTINDEXROTATE2: 'Rotação do efeito 2', COLOR2: 'Roda de cores 2', COLORMIXER: 'Macro de cor', GOBO3: 'Gobo 3', ...Object.fromEntries(ATTRS.map(a => [a.attr, a.label])) };
const num = (s?: string) => { const v = parseFloat(s ?? ''); return Number.isFinite(v) ? v : undefined; }, hex2 = (s?: string) => { const c = s?.split(/\s+/).map(Number); return c?.length === 3 && c.every(x => x >= 0 && x <= 255) ? `#${c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}` : undefined; };
/** Perfil deste programa a partir do tipo da mesa. O que não cabe no perfil volta em notes. */
export function profileFromDesk(t: DeskType, root: Node): { profile: Profile; notes: string[] } {
  const notes: string[] = [], get = (n: Node, c: string) => n.kids.find(k => k.cls === c)?.kids ?? [], mods = get(root, 'CMD_DMX_MODULE_COLLECT'), insts = get(root, 'CMD_DMX_MODULE_INSTANCE_COLLECT'), wheels = get(root, 'CMD_WHEEL_COLLECT');
  const channels: Channel[] = [], rgbFrom: number[] = [];
  const parts = insts.length ? insts.map(i => ({ m: mods.find(m => m.p.name === i.p.moduletype) ?? mods[0], at: (num(i.p.patch) ?? 1) - 1 })) : mods.map(m => ({ m, at: 0 }));
  if (parts.length > 1) notes.push('Este tipo tem mais de uma parte (instâncias). O perfil controla a primeira parte que usa cada atributo.');
  for (const { m, at } of parts) for (const c of m?.kids ?? []) {
    const attr = c.p.attrib?.split(' ')[0], coarse = num(c.p.coarse); if (c.cls !== 'CMD_CHANNEL_TYPE' || !attr || !coarse) continue;
    if ((num(c.p.break) ?? 1) !== 1) { notes.push(`${attr} fica em outro bloco de endereço e não foi trazido.`); continue; } if (channels.some(x => x.attr === attr)) continue;
    const fine = num(c.p.fine), max = fine ? 65535 : 255, fn = c.kids.map(f => ({ f, a: num(f.p.from), b: num(f.p.to), x: num(f.p.fromdmx), y: num(f.p.todmx) })).filter(f => f.a !== undefined && f.b !== undefined && f.x !== undefined && f.y !== undefined && f.y > f.x);
    // A mesa pode partir o canal em funções. A escala vem das pontas; se elas não emendam, vale a função principal.
    const one = fn.find(f => f.f.p.subattrib === attr) ?? fn[0], joined = fn.every((f, i) => !i || Math.abs(f.a! - fn[i - 1].b!) < 0.51), s = !one ? null : joined ? { a: fn[0].a!, b: fn.at(-1)!.b!, x: fn[0].x!, y: fn.at(-1)!.y! } : { a: one.a!, b: one.b!, x: one.x!, y: one.y! };
    if (s && !joined) notes.push(`${attr} muda de escala no meio do canal. Confira as faixas dele.`);
    const k = s ? (s.b - s.a) / (s.y - s.x) : 0; let from = s ? +(s.a - s.x * k).toFixed(3) : 0, to = s ? +(s.a + (max - s.x) * k).toFixed(3) : 100; if (from === to) { from = 0; to = 100; }
    if (attr === 'COLORRGB1') rgbFrom.push(from - to);
    const slots: Slot[] = c.kids.flatMap(f => { const w = wheels.find(x => x.p.name && f.p.wheel?.startsWith(x.p.name)); if (!w && attr !== 'SHUTTER') return []; return f.kids.flatMap(q => { const n = num(q.p.slotno), a = num(q.p.fromdmx), b = num(q.p.todmx); if ((w && !n) || a === undefined || b === undefined || !q.p.name) return []; const sl = w && w.kids.find(z => num(z.p['no.']) === n), va = num(q.p.from) ?? 0, vb = num(q.p.to) ?? va; return [{ name: q.p.name, dmxFrom: fine ? a >> 8 : a, dmxTo: fine ? b >> 8 : b, value: +((va + vb) / 2).toFixed(3), ...(attr.startsWith('COLOR') && w ? { color: hex2(sl?.p.color) ?? '#ffffff' } : {}) }]; }); });
    channels.push({ attr, name: LABEL[attr] ?? (/\((.*)\)/.exec(c.p.attrib)?.[1] || attr), coarse: coarse + at, ...(fine ? { fine: fine + at } : {}), from, to, def: num(c.p.default) ?? 0, ...(slots.length ? { slots } : {}) });
  }
  const m0 = mods[0]?.p ?? {}, moves = channels.some(c => c.attr === 'PAN'), angle = num(m0.beamangle) ?? 25, foot = Math.max(t.footprint, ...channels.flatMap(c => [c.coarse, c.fine ?? 1]));
  const category = moves ? (angle <= 6 ? 'Beam' : /wash/i.test(m0.beam ?? '') ? 'Wash' : 'Spot') : channels.length === 1 && channels[0].attr === 'DIM' ? 'Dimmer' : /strob/i.test(`${m0.class} ${t.name}`) ? 'Strobe' : 'PAR';
  return { notes: [...new Set(notes)], profile: { id: uid('prf'), maker: t.maker, model: t.name, mode: t.mode, category, footprint: foot, channels, ...(rgbFrom.length ? { mix: rgbFrom[0] > 0 ? 'cmy' as const : 'rgb' as const } : {}), description: 'Criado com os dados do tipo de aparelho da mesa.' } };
}

/** Função e grupo de cada atributo, como a mesa grava nos arquivos dela. */
const PLACE: [RegExp, string, string][] = [[/^DIM$/, 'DIMMER', 'DIMMER'], [/^(PAN|TILT)$/, 'POSITION', 'POSITION'], [/^GOBO(\d)/, 'GOBO$1', 'GOBO'], [/^COLORRGB/, 'COLORRGB', 'COLOR'], [/^COLORMIX/, 'COLORMIX', 'COLOR'], [/^COLORTEMPERATURE$/, 'COLORALL', 'COLOR'], [/^COLOR(\d)/, 'COLOR$1', 'COLOR'], [/^CTO$/, 'CTC', 'COLOR'], [/^SHUTTER$/, 'SHUTTER', 'BEAM'], [/^(IRIS|FROST|PRISMA)/, 'BEAM1', 'BEAM'], [/^EFFECT(WHEEL|INDEX)/, 'EFFECT', 'BEAM'], [/^ANIMATIONWHEEL$/, 'GOBOANIMATION', 'GOBO'], [/^STROBE/, 'SHUTTER', 'BEAM'], [/^DIMMERCURVE$/, 'DIMMER', 'DIMMER'], [/^MACROS$/, 'MACRO', 'CONTROL'], [/^LAMPCONTROL$/, 'LAMP', 'CONTROL'], [/^FANS$/, 'FIXTURE', 'CONTROL'], [/^DUMMY\d*$/, 'CONTROL', 'CONTROL'], [/^(FOCUS|ZOOM)$/, 'FOCUS', 'FOCUS'], [/^POSITIONMSPEED$/, 'MSPEED', 'CONTROL'], [/RESET$/, 'RESET', 'CONTROL'], [/^BLADE|^SHAPER/, 'SHAPER', 'SHAPERS']];
const SUB: Record<string, string> = { EFFECTWHEEL: 'EFFECTWHEELSELECT', EFFECTWHEEL2: 'EFFECTWHEELSELECT2', EFFECTINDEXROTATE: 'EFFECTINDEX', EFFECTINDEXROTATE2: 'EFFECTINDEX2', POSITIONMSPEED: 'POSITIONMSPEEDTRACK', COLORMIXER: 'COLORMIXCOLOR', ANIMATIONWHEEL: 'ANIMATIONWHEELSELECT', MACROS: 'MACROSELECT', FANS: 'FANSPEED' };
const place = (attr: string) => { for (const [r, f, p] of PLACE) { const m = r.exec(attr); if (m) return { feature: f.replace('$1', m[1] ?? ''), preset: p }; } return null; };
export const noPlace = (p: Profile) => p.channels.filter(c => !place(c.attr)).map(c => c.attr);
const xmlDoc = (body: string, [a, b, c]: number[]) => `\ufeff<?xml version="1.0" encoding="utf-8"?>\n<MA xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="http://schemas.malighting.de/grandma2/xml/MA" xsi:schemaLocation="http://schemas.malighting.de/grandma2/xml/MA http://schemas.malighting.de/grandma2/xml/${a}.${b}.${c}/MA.xsd" major_vers="${a}" minor_vers="${b}" stream_vers="${c}">\n<Info datetime="2026-01-01T00:00:00" showfile="Light Programmer" />\n${body}\n</MA>\n`;
const dmx24 = (d: number, end = false) => (d + (end ? 1 : 0)) * 65536 - (end ? 1 : 0), r3 = (n: number) => +n.toFixed(3);
/** Arquivo de tipo de aparelho para a biblioteca da mesa. */
export function typeXml(p: Profile, ver: number[]): string {
  const wheels: string[] = [], move = p.channels.some(c => c.attr === 'PAN'), body = p.channels.flatMap(c => {
    const pl = place(c.attr); if (!pl) return []; const ids = `attribute="${c.attr}" feature="${pl.feature}" preset="${pl.preset}"`, sub = `subattribute="${SUB[c.attr] ?? (c.attr.startsWith('DUMMY') ? 'NOFEATURE' : c.attr)}"`, d = toDmx(c, c.def), def = c.fine ? d.coarse * 256 + (d.fine ?? 0) : d.coarse, nat = (x: number) => r3(c.from + (x / 255) * (c.to - c.from));
    const list = [...(c.slots ?? [])].sort((a, b) => a.dmxFrom - b.dmxFrom).filter((s, i, a) => !i || s.dmxFrom > a[i - 1].dmxTo), isWheel = list.length > 0 && !c.fine && /^(COLOR|GOBO)\d$|^EFFECTWHEEL|^PRISMA\d$/.test(c.attr); let w = '';
    const names: { name: string; color?: string }[] = []; if (isWheel) { for (const s of list) { const n = s.name.replace(/\s*(\(\d+\)|\*)$/, ''); if (!names.some(x => x.name === n)) names.push({ name: n, color: s.color }); } wheels.push(`<Wheel index="${wheels.length}" ${sub} ${ids}>${names.map((s, i) => `<Slot index="${i}" media_name="${escXml(maName(s.name))}"${s.color && s.color !== '#ffffff' ? ['r', 'g', 'b'].map((k, j) => ` ${k}="${parseInt(s.color!.slice(1 + j * 2, 3 + j * 2), 16)}"`).join('') : ''} />`).join('')}</Wheel>`); w = ` wheel="${wheels.length}"`; }
    const sets = c.fine ? '' : list.map((s, i) => { const n = names.findIndex(x => x.name === s.name.replace(/\s*(\(\d+\)|\*)$/, '')); return `<ChannelSet index="${i}" name="${escXml(maName(s.name))}" from_dmx="${s.dmxFrom}" to_dmx="${s.dmxTo}"${isWheel ? ` slot_index="${n}" slot_from="0" slot_to="0"` : ''} />`; }).join(''), end = isWheel && list.at(-1)!.dmxTo < 255 ? list.at(-1)!.dmxTo : 255;
    const phys = c.attr === 'PAN' || c.attr === 'TILT' ? ` physfrom="${c.from}" physto="${c.to}"` : /^COLORRGB|^DIM$/.test(c.attr) ? ` physfrom="${r3(c.from / 100)}" physto="${r3(c.to / 100)}"` : '', fn = (i: number, a: number, b: number, x: string, q: string) => `<ChannelFunction index="${i}" from="${nat(a)}" to="${nat(b)}" min_dmx_24="${dmx24(a)}" max_dmx_24="${dmx24(b, true)}"${phys}${x} ${sub} ${ids}>${q}</ChannelFunction>`;
    return [`<ChannelType index="@" ${ids} coarse="${c.coarse}"${c.fine ? ` fine="${c.fine}"` : ''} default="${def}"${c.attr === 'DIM' ? ' highlight_value="100"' : /^COLORRGB[1-3]$/.test(c.attr) ? ' highlight_value="100"' : ''}${/^(GOBO|EFFECTWHEEL)\d?$/.test(c.attr) ? ' snap="true"' : ''}>${fn(0, 0, end, w, sets)}${end < 255 ? fn(1, end + 1, 255, '', '') : ''}</ChannelType>`];
  }).map((x, i) => x.replace('index="@"', `index="${i}"`)).join('\n');
  const beam = { Beam: ['Spot', 2], Wash: ['Wash', 25], PAR: ['Wash', 25] }[p.category] ?? ['Spot', 15], short = maName(p.model).slice(0, 16);
  return xmlDoc(`<FixtureType index="0" name="${escXml(maName(p.model))}" mode="${escXml(maName(p.mode || `${p.footprint} canais`))}">\n<InfoItems><Info>Light Programmer</Info></InfoItems><short_name>${escXml(short)}</short_name><manufacturer>${escXml(maName(p.maker || 'Light Programmer'))}</manufacturer><short_manufacturer>${escXml(maName(p.maker || 'LP').slice(0, 8))}</short_manufacturer>\n<Modules index="0"><Module index="0" name="Main Module" class="${move ? 'Headmover' : 'Conventional'}" beamtype="${beam[0]}" beam_angle="${beam[1]}" beam_intensity="10000"><Body />\n${body}\n</Module></Modules>\n<Instances index="1"><Instance index="0" module_index="0" /></Instances><Wheels index="2">${wheels.join('')}</Wheels>\n</FixtureType>`, ver);
}
/** Arquivo de camada com o patch. A posição vai junto; a rotação é enviada depois da importação, com Rotate3D. */
export const layerXml = (name: string, rows: { f: Fixture; type: string; no: number }[], ver: number[]) => xmlDoc(`<Layer index="0" name="${escXml(maName(name))}">\n${rows.map(({ f, type, no }, i) => `<Fixture index="${i}" name="${escXml(maName(f.name))}" fixture_id="${f.fid}"><FixtureType name="${escXml(type)}"><No>${no}</No></FixtureType><SubFixture index="0" react_to_grandmaster="true" color="ffffff"><Patch><Address>${(f.universe - 1) * 512 + f.address}</Address></Patch><AbsolutePosition><Location x="${r3(f.pos.x)}" y="${r3(f.pos.y)}" z="${r3(f.pos.z)}" /><Rotation x="0" y="0" z="0" /><Scaling x="1" y="1" z="1" /></AbsolutePosition></SubFixture></Fixture>`).join('\n')}\n</Layer>`, ver);

export interface PatchPlan { types: { profile: Profile; no: number; label: string; isNew: boolean }[]; add: Fixture[]; same: Fixture[]; blocked: { f: Fixture; why: string }[] }
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Compara o projeto com a mesa. Só entra o que não existe lá e não bate em endereço ocupado. Nada é substituído. */
export function planPatch(fixtures: Fixture[], profiles: Profile[], desk: DeskFixture[], types: DeskType[]): PatchPlan {
  const out: PatchPlan = { types: [], add: [], same: [], blocked: [] }, on = new Map(desk.map(d => [d.fid, d])), foot = new Map(types.map(t => [plain(`${t.name} ${t.mode}`), t.footprint])), busy = new Map<number, string>(); let next = Math.max(0, ...types.map(t => t.no)) + 1;
  for (const d of desk) { const n = foot.get(plain(d.type)) ?? 1, a = (d.universe - 1) * 512 + d.address; for (let i = 0; i < n; i++) busy.set(a + i, `aparelho ${d.fid} da mesa`); }
  for (const f of fixtures) {
    const p = profiles.find(x => x.id === f.profileId), d = on.get(f.fid), no = (why: string) => out.blocked.push({ f, why }); if (!p) { no('perfil não encontrado na biblioteca'); continue; }
    if (d) { const t = foot.get(plain(d.type)); if (d.universe === f.universe && d.address === f.address && t && t !== p.footprint && t !== Math.max(...p.channels.map(c => Math.max(c.coarse, c.fine ?? 0)))) no(`o ID ${f.fid} na mesa é outro aparelho (${d.type}). Troque o ID e o endereço aqui`); else if (d.universe === f.universe && d.address === f.address) out.same.push(f); else no(`o ID ${f.fid} já existe na mesa em ${d.universe}.${d.address}`); continue; }
    const a = (f.universe - 1) * 512 + f.address, hit = Array.from({ length: p.footprint }, (_, i) => busy.get(a + i)).find(Boolean); if (f.address < 1 || f.address + p.footprint - 1 > 512) { no('o endereço passa do canal 512'); continue; } if (hit) { no(`o endereço ${f.universe}.${f.address} é do ${hit}`); continue; }
    if (!p.channels.some(c => place(c.attr))) { no('o perfil não tem canais que a mesa conheça'); continue; }
    if (!out.types.some(t => t.profile.id === p.id)) { const mode = maName(p.mode || `${p.footprint} canais`), last = Math.max(...p.channels.map(c => Math.max(c.coarse, c.fine ?? 0))), old = types.find(t => (t.footprint === p.footprint || t.footprint === last) && plain(t.name) === plain(maName(p.model)) && plain(t.mode) === plain(mode)), no2 = old?.no ?? next++; out.types.push({ profile: p, no: no2, isNew: !old, label: old ? `${old.no} ${old.name} ${old.mode}`.trim() : `${no2} ${maName(p.model)} ${mode}` }); }
    for (let i = 0; i < p.footprint; i++) busy.set(a + i, `aparelho ${f.fid}`); out.add.push(f);
  }
  return out;
}
/** Linhas que gravam um arquivo na pasta da mesa. O conteúdo vai em hexadecimal, em pedaços que cabem na linha de comando. */
export function fileLines(folder: string, name: string, text: string): string[] {
  const h = Buffer.from(text, 'utf8').toString('hex'), out = [`LUA "LPw=io.open(gma.show.getvar('PATH')..'/${folder}/${name}.xml','wb') LPn=0 function LPh(s) LPn=LPn+#s/2 LPw:write((s:gsub('..',function(c) return string.char(tonumber(c,16)) end))) end"`];
  for (let i = 0; i < h.length; i += 220) out.push(`LUA "LPh('${h.slice(i, i + 220)}')"`); return out;
}

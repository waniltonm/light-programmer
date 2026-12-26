import type { Effect, FxDistribution, FxKind, Profile, Values } from './types.ts';
import { capabilities, channelOf, clampValues, colorValues } from './profiles.ts';

export const FX: Record<FxKind, { label: string; hint: string; group: 'Movimento' | 'Chase' | 'Luz e cor'; native: boolean }> = {
  circle: { label: 'Círculo', hint: 'Pan e Tilt desenham um círculo contínuo', group: 'Movimento', native: true },
  eight: { label: 'Oito', hint: 'Desenha um 8 deitado: o Tilt anda com o dobro da velocidade', group: 'Movimento', native: true },
  sweep: { label: 'Varredura', hint: 'Vai e volta de um lado ao outro, só no Pan', group: 'Movimento', native: true },
  fan: { label: 'Leque', hint: 'Os fachos abrem e fecham a partir do centro do grupo', group: 'Movimento', native: false },
  diagonal: { label: 'Diagonal', hint: 'Pan e Tilt juntos, em linha inclinada', group: 'Movimento', native: true },
  cross: { label: 'Cruzado', hint: 'Metade do grupo vai para um lado, metade para o outro', group: 'Movimento', native: false },
  wave: { label: 'Onda', hint: 'O Tilt sobe e desce, passando de aparelho em aparelho', group: 'Movimento', native: true },
  spiral: { label: 'Espiral', hint: 'Círculo que abre e fecha ao longo do ciclo', group: 'Movimento', native: false },
  random: { label: 'Aleatório', hint: 'Cada aparelho procura pontos sorteados, sempre os mesmos ao repetir', group: 'Movimento', native: false },
  bounce: { label: 'Quique', hint: 'O Tilt cai e quica como uma bola', group: 'Movimento', native: false },
  square: { label: 'Quadrado', hint: 'Os fachos percorrem um quadrado', group: 'Movimento', native: false },
  triangle: { label: 'Triângulo', hint: 'Os fachos percorrem um triângulo', group: 'Movimento', native: false },
  star: { label: 'Estrela', hint: 'Desenha uma estrela de cinco pontas', group: 'Movimento', native: false },
  heart: { label: 'Coração', hint: 'Desenha um coração', group: 'Movimento', native: false },
  flower: { label: 'Flor', hint: 'Desenha quatro pétalas passando pelo centro', group: 'Movimento', native: false },
  eightv: { label: 'Oito em pé', hint: 'Desenha um 8 na vertical', group: 'Movimento', native: false },
  search: { label: 'Busca', hint: 'Vasculha o espaço como um holofote', group: 'Movimento', native: false },
  gear: { label: 'Engrenagem', hint: 'Círculos em que os vizinhos giram ao contrário', group: 'Movimento', native: false },
  pendulum: { label: 'Pêndulo', hint: 'Balança de um lado ao outro em arco', group: 'Movimento', native: false },
  zigzag: { label: 'Zigue-zague', hint: 'Atravessa o palco subindo e descendo', group: 'Movimento', native: false },
  fountain: { label: 'Chafariz', hint: 'Os fachos sobem e abrem juntos, depois voltam', group: 'Movimento', native: false },
  poschase: { label: 'Chase de posição', hint: 'Um aparelho por vez salta para a segunda posição', group: 'Chase', native: false },
  dimchase: { label: 'Chase de dimmer', hint: 'Um aparelho acende por vez', group: 'Chase', native: false },
  colorchase: { label: 'Chase de cor', hint: 'As cores escolhidas correm pelo grupo', group: 'Chase', native: false },
  gobochase: { label: 'Chase de gobo', hint: 'Os gobos escolhidos correm pelo grupo', group: 'Chase', native: false },
  altern: { label: 'Alternado', hint: 'Pares e ímpares acendem um de cada vez', group: 'Chase', native: false },
  fill: { label: 'Preencher', hint: 'Acendem um a um até encher e apagam na mesma ordem', group: 'Chase', native: false },
  centerout: { label: 'Do centro para fora', hint: 'A luz nasce no meio do grupo e corre para as pontas', group: 'Chase', native: false },
  twinkle: { label: 'Cintilar', hint: 'Aparelhos piscam em ordem sorteada, como estrelas', group: 'Chase', native: false },
  dimwave: { label: 'Onda de luz', hint: 'A intensidade sobe e desce, passando de aparelho em aparelho', group: 'Luz e cor', native: false },
  pulse: { label: 'Pulso', hint: 'Batida forte que se apaga aos poucos', group: 'Luz e cor', native: false },
  comet: { label: 'Cometa', hint: 'Um ponto de luz corre pelo grupo e deixa um rastro', group: 'Luz e cor', native: false },
  rainbow: { label: 'Arco-íris', hint: 'Todas as cores passam pelo grupo', group: 'Luz e cor', native: false },
  colorfade: { label: 'Fusão de cores', hint: 'As cores escolhidas se misturam devagar', group: 'Luz e cor', native: false },
  zoompulse: { label: 'Zoom que respira', hint: 'O facho abre e fecha', group: 'Luz e cor', native: false },
};
export const DISTRIBUTION: Record<FxDistribution, { label: string; hint: string }> = {
  sync: { label: 'Sincronizado', hint: 'Todos fazem o mesmo movimento ao mesmo tempo' },
  offset: { label: 'Com fase', hint: 'Cada aparelho começa um pouco depois, conforme a Fase' },
  sequence: { label: 'Em sequência', hint: 'O ciclo é dividido igualmente entre os aparelhos' },
  symmetric: { label: 'Simétrico', hint: 'O lado direito espelha o Pan do lado esquerdo' },
  inverted: { label: 'Invertido', hint: 'Aparelhos alternados andam ao contrário' },
};
export const periodMs = (e: Pick<Effect, 'bpm'>) => 60000 / Math.max(1, e.bpm);
/** Nativo só quando a distribuição também é reproduzível pela fase da MA2. */
export const isNative = (e: Effect) => FX[e.kind].native && ['sync', 'offset', 'sequence'].includes(e.distribution);
export const phaseSpan = (e: Effect) => (e.distribution === 'sync' ? 0 : e.distribution === 'sequence' ? 360 : e.phase);

/** Quantos passos por ciclo entram na sequence da mesa. fade: a mesa passa de um passo ao outro sem salto. */
export function bake(e: Effect, n: number): { per: number; fade: boolean } {
  const k = e.kind, step = FX[k].group === 'Chase', per: Partial<Record<FxKind, number>> = { random: 4, star: 20, triangle: 18, heart: 24, flower: 24, eightv: 20, search: 32, zigzag: 32, altern: 2, fill: n * 2, centerout: Math.ceil(n / 2), twinkle: 16, comet: Math.max(16, n), colorfade: Math.max(16, e.colors.length * 4), colorchase: e.colors.length, gobochase: e.gobos.length };
  return { per: Math.max(1, per[k] ?? (step ? (e.distribution === 'sync' ? Math.max(2, n) : n) : 16)), fade: !step };
}

const TAU = Math.PI * 2, frac = (x: number) => ((x % 1) + 1) % 1;
const noise = (a: number, b: number) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453) * 2 - 1;
const tri = (x: number) => 1 - Math.abs(frac(x) * 2 - 1);

/** Ponto de um polígono percorrido em velocidade constante. t de 0 a 1. */
const path = (pts: [number, number][], t: number): [number, number] => { const v = frac(t) * pts.length, k = Math.floor(v) % pts.length, f = v - Math.floor(v), [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % pts.length]; return [ax + (bx - ax) * f, ay + (by - ay) * f]; };
const SQUARE: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]], TRIANGLE: [number, number][] = [[-1, -1], [1, -1], [0, 1]], STAR = [0, 2, 4, 1, 3].map((k): [number, number] => [Math.sin((k * TAU) / 5), Math.cos((k * TAU) / 5)]);
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const hue = (h: number) => hex(...([5, 3, 1].map(n => { const k = (n + h * 6) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); }) as [number, number, number]));
const mix = (a: string, b: string, f: number) => { const c = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16) / 255; return hex(...([1, 3, 5].map(i => c(a, i) + (c(b, i) - c(a, i)) * f) as [number, number, number])); };

/** Valor do efeito no instante t (ms) para o aparelho i de n. */
export function sampleFx(e: Effect, p: Profile, i: number, n: number, tMs: number): Values {
  const caps = capabilities(p), dir = e.reverse ? -1 : 1;
  const c = tMs / periodMs(e), order = e.distribution === 'symmetric' && FX[e.kind].group !== 'Movimento' ? Math.min(i, n - 1 - i) : i, off = n > 1 ? ((phaseSpan(e) / 360) * order) / (e.distribution === 'sequence' || phaseSpan(e) === 360 ? n : n - 1) : 0;
  let u = dir * c + off;
  if (e.distribution === 'inverted' && i % 2) u = -u;
  const a = u * TAU, side = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
  let x = 0, y = 0; const level = (v: number) => clampValues(p, { DIM: e.low + (e.high - e.low) * v });
  switch (e.kind) {
    case 'circle': x = Math.sin(a); y = Math.cos(a); break;
    case 'eight': x = Math.sin(a); y = Math.sin(2 * a); break;
    case 'sweep': x = Math.sin(a); break;
    case 'fan': x = side * (0.5 - 0.5 * Math.cos(a)); break;
    case 'diagonal': x = y = Math.sin(a); break;
    case 'cross': x = Math.sin(a) * (i % 2 ? -1 : 1); break;
    case 'wave': y = Math.sin(a); break;
    case 'spiral': { const r = tri(u / 4); x = r * Math.sin(a); y = r * Math.cos(a); break; }
    case 'random': { const k = Math.floor(u) % 16, f = frac(u), s = f * f * (3 - 2 * f), at = (j: number, z: number) => noise(((j % 16) + 16) % 16 + z, i + 1); x = at(k, 0) * (1 - s) + at(k + 1, 0) * s; y = at(k, 50) * (1 - s) + at(k + 1, 50) * s; break; }
    case 'bounce': { const f = frac(u); const [s, l, h] = f < 0.5 ? [0, 0.5, 1] : f < 0.8 ? [0.5, 0.3, 0.45] : [0.8, 0.2, 0.15]; const q = (f - s) / l; y = h * 4 * q * (1 - q) * 2 - 1; break; }
    case 'square': [x, y] = path(SQUARE, u); break;
    case 'triangle': [x, y] = path(TRIANGLE, u); break;
    case 'star': [x, y] = path(STAR, u); break;
    case 'heart': x = Math.sin(a) ** 3; y = (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17; break;
    case 'flower': { const r = Math.cos(2 * a); x = r * Math.sin(a); y = r * Math.cos(a); break; }
    case 'eightv': x = Math.sin(2 * a); y = Math.sin(a); break;
    case 'search': x = Math.sin(2 * a); y = Math.sin(3 * a); break;
    case 'gear': x = Math.sin(a) * (i % 2 ? -1 : 1); y = Math.cos(a); break;
    case 'pendulum': x = Math.sin(a); y = Math.cos(2 * a) / 2 - 0.5; break;
    case 'zigzag': x = tri(u) * 2 - 1; y = tri(u * 4) * 2 - 1; break;
    case 'fountain': y = 0.5 - 0.5 * Math.cos(a); x = side * y; break;
    case 'dimwave': return level(0.5 - 0.5 * Math.cos(a));
    case 'pulse': return level((1 - frac(u)) ** 2);
    case 'zoompulse': { const z = channelOf(p, 'ZOOM'); return z ? clampValues(p, { ZOOM: z.from + ((z.to - z.from) * (e.low + (e.high - e.low) * (0.5 - 0.5 * Math.cos(a)))) / 100 }) : {}; }
    case 'rainbow': return colorValues(p, hue(frac(u)))?.values ?? {};
    case 'colorfade': { const m = e.colors.length; if (!m) return {}; const v = frac(u) * m, k = Math.floor(v) % m; return colorValues(p, mix(e.colors[k], e.colors[(k + 1) % m], v - Math.floor(v)))?.values ?? {}; }
    case 'comet': { const at = e.distribution === 'inverted' ? n - 1 - i : order, m = e.distribution === 'symmetric' ? Math.ceil(n / 2) : n, d = frac((frac(dir * c) * m - at) / m) * m, back = e.distribution === 'sync' ? frac(dir * c) * m : d; return level(Math.max(0, 1 - back / Math.max(1.5, m * 0.45))); }
    case 'altern': return level(Math.floor(frac(dir * c) * 2 + 1e-6) % 2 === (e.distribution === 'sync' ? 0 : i % 2) ? 1 : 0);
    case 'fill': { const k = Math.floor(frac(dir * c) * 2 * n + 1e-6) % (2 * n), at = e.distribution === 'inverted' ? n - 1 - i : order; return level(e.distribution === 'sync' ? (k < n ? 1 : 0) : (k < n ? at <= k : at > k - n) ? 1 : 0); }
    case 'centerout': { const m = Math.ceil(n / 2), ring = Math.floor(Math.abs(i - (n - 1) / 2)), k = Math.floor(frac(dir * c) * m + 1e-6) % m; return level(ring === (e.distribution === 'inverted' ? m - 1 - k : k) ? 1 : 0); }
    case 'twinkle': return level(noise(Math.floor(frac(dir * c) * 16 + 1e-6) % 16, e.distribution === 'sync' ? 1 : order + 1) > 0.25 ? 1 : 0);
    case 'poschase': case 'dimchase': case 'colorchase': case 'gobochase': {
      const step = Math.floor(frac(dir * c) * n + 1e-6) % n, idx = e.distribution === 'symmetric' ? Math.min(i, n - 1 - i) : e.distribution === 'inverted' ? n - 1 - i : i;
      const on = e.distribution === 'sync' ? step % 2 === 0 : idx === (e.distribution === 'symmetric' ? step % Math.ceil(n / 2) : step);
      if (e.kind === 'dimchase') return clampValues(p, { DIM: on ? e.high : e.low });
      if (e.kind === 'poschase') { x = y = on ? 1 : 0; break; }
      const list = e.kind === 'colorchase' ? e.colors : e.gobos; if (!list.length) return {};
      const m = list.length, s = Math.floor(frac(dir * c) * m + 1e-6), k = (((s + (e.distribution === 'sync' ? 0 : idx)) % m) + m) % m;
      if (e.kind === 'colorchase') return colorValues(p, e.colors[k])?.values ?? {};
      const slots = channelOf(p, 'GOBO1')?.slots; const slot = slots?.[e.gobos[k] % (slots.length || 1)];
      return slot ? { GOBO1: slot.value } : {};
    }
  }
  if (!caps.has('position')) return {};
  if (e.distribution === 'symmetric' && side > 0) x = -x;
  return clampValues(p, { PAN: e.centerPan + x * e.sizePan, TILT: e.centerTilt + y * e.sizeTilt });
}
/** Duração até o efeito voltar ao início (para gravar em cues sem salto). */
export const loopMs = (e: Effect) => periodMs(e) * (e.kind === 'spiral' ? 4 : e.kind === 'random' ? 16 : 1) * Math.max(1, e.cycles);

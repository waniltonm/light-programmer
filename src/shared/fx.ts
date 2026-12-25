import type { Effect, FxDistribution, FxKind, Profile, Values } from './types.ts';
import { capabilities, channelOf, clampValues, colorValues } from './profiles.ts';

export const FX: Record<FxKind, { label: string; hint: string; group: 'Movimento' | 'Chase'; native: boolean }> = {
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
  poschase: { label: 'Chase de posição', hint: 'Um aparelho por vez salta para a segunda posição', group: 'Chase', native: false },
  dimchase: { label: 'Chase de dimmer', hint: 'Um aparelho acende por vez', group: 'Chase', native: false },
  colorchase: { label: 'Chase de cor', hint: 'As cores escolhidas correm pelo grupo', group: 'Chase', native: false },
  gobochase: { label: 'Chase de gobo', hint: 'Os gobos escolhidos correm pelo grupo', group: 'Chase', native: false },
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

const TAU = Math.PI * 2, frac = (x: number) => ((x % 1) + 1) % 1;
const noise = (a: number, b: number) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453) * 2 - 1;
const tri = (x: number) => 1 - Math.abs(frac(x) * 2 - 1);

/** Valor do efeito no instante t (ms) para o aparelho i de n. */
export function sampleFx(e: Effect, p: Profile, i: number, n: number, tMs: number): Values {
  const caps = capabilities(p), dir = e.reverse ? -1 : 1;
  const c = tMs / periodMs(e), off = n > 1 ? ((phaseSpan(e) / 360) * i) / (e.distribution === 'sequence' || phaseSpan(e) === 360 ? n : n - 1) : 0;
  let u = dir * c + off;
  if (e.distribution === 'inverted' && i % 2) u = -u;
  const a = u * TAU, side = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
  let x = 0, y = 0;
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
/** O efeito usa quais atributos? */
export const fxAttrs = (e: Effect): string[] => e.kind === 'dimchase' ? ['DIM'] : e.kind === 'colorchase' ? ['COLORRGB1', 'COLORRGB2', 'COLORRGB3', 'COLOR1'] : e.kind === 'gobochase' ? ['GOBO1'] : e.kind === 'sweep' || e.kind === 'fan' || e.kind === 'cross' ? ['PAN'] : e.kind === 'wave' || e.kind === 'bounce' ? ['TILT'] : ['PAN', 'TILT'];

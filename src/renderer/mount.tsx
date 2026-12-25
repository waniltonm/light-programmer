import { facing, remount, restTilt } from '../shared/geometry.ts';
import { channelOf, shapeOf } from '../shared/profiles.ts';
import type { Fixture, Mount } from '../shared/types.ts';
import { ITEMS } from './space/view.ts';
import { get, profileOf } from './store.ts';
import { Seg, Slide } from './ui.tsx';

export const MOUNTS: [Mount, string, string][] = [['hang', 'Pendurado', 'Aparelho pendurado na estrutura, de cabeça para baixo.'], ['floor', 'No piso', 'Aparelho apoiado no chão ou em uma base, com a luz para cima.'], ['wall', 'Na parede', 'Aparelho preso de lado, com a luz saindo da parede. O Giro escolhe a parede.']];
export const mountTo = (f: Fixture, m: Mount) => remount(f, m, get().project!.stage, ITEMS[shapeOf(profileOf(f))]?.light?.y);
/** Como o aparelho está preso e para onde ele aponta. Vale para toda a seleção. */
export function MountPanel({ fixtures, apply }: { fixtures: Fixture[]; apply: (change: (f: Fixture) => Fixture) => void }) {
  const f = fixtures[0]; if (!f) return null; const fixed = (x: Fixture) => !channelOf(profileOf(x), 'PAN'), still = fixtures.find(fixed), far = [...new Set(fixtures.map(x => facing(x, !fixed(x))))];
  return <><Seg label="Montagem" value={f.mount} set={m => apply(x => mountTo(x, m))} opts={MOUNTS} />
    <Slide label="Inclinação da base" tip="Tomba o aparelho inteiro para a frente ou para trás. Com 90° ele fica deitado. Zero é a montagem normal." min={-180} max={180} step={5} unit="°" value={f.lean ?? 0} set={lean => apply(x => ({ ...x, lean: lean || undefined }))} />
    {still && <Slide label="Inclinação da luz" tip="Vira o refletor no suporte. Só para aparelhos sem Pan e Tilt." min={-180} max={180} step={5} unit="°" value={restTilt(still)} set={tilt => apply(x => (fixed(x) ? { ...x, tilt } : x))} />}
    <p className="muted">{far.length === 1 ? `Em repouso, aponta para ${far[0]}.` : 'Em repouso, os selecionados apontam para lados diferentes.'}</p></>;
}

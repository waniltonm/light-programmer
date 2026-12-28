import type { DeskKey, Project } from './types.ts';

/** Botão ou fader da mesa que dispara um efeito ou movimento. Sintaxe medida no onPC 3.9.63.11. */
export const KEY_RANGE = { button: [101, 190], fader: [1, 100] } as const;
export const PRESS: Record<DeskKey['press'], [string, string]> = { Toggle: ['Liga e desliga', 'Um toque liga e outro desliga.'], Temp: ['Enquanto aperta', 'Roda enquanto o botão está apertado.'], Flash: ['Flash', 'Roda na hora, sem fade, enquanto o botão está apertado.'], Go: ['Go', 'Dispara. Para desligar, use Off na mesa.'] };
export const FADER: Record<DeskKey['fader'], [string, string]> = { Master: ['Dimmer (intensidade)', 'O fader aumenta e reduz a intensidade gravada no efeito.'], Rate: ['Velocidade', 'O fader acelera e desacelera o efeito.'] };
export const newKey = (kind: DeskKey['kind']): DeskKey => ({ kind, page: 1, no: KEY_RANGE[kind][0], press: 'Toggle', fader: 'Master' });
export const keyAt = (k: DeskKey) => `${k.page}.${k.no}`;
export function keyError(k: DeskKey): string {
  const [a, b] = KEY_RANGE[k.kind]; if (!Number.isInteger(k.page) || k.page < 1 || k.page > 999) return 'A página vai de 1 a 999.';
  return !Number.isInteger(k.no) || k.no < a || k.no > b ? `${k.kind === 'button' ? 'Os botões vão' : 'Os faders vão'} de ${a} a ${b}.` : '';
}
/** O botão 1 de um executor de fader é o que fica logo abaixo do fader. */
export const keyLines = (seq: number, k: DeskKey): string[] => [`Assign Sequence ${seq} At Executor ${keyAt(k)}`, `Assign ${k.press} At ExecButton1 ${keyAt(k)}`, ...(k.kind === 'fader' ? [`Assign ${k.fader} At Fader ${keyAt(k)}`] : [])];
/** Quem está no executor, na resposta de "List Executor p.n". Um executor só com o nome "Exec" está vazio. */
export function readExec(reply: string, at: string): { state: 'free' | 'nopage' } | { state: 'busy'; name: string; seq?: number } {
  if (/#14\b|DOES NOT EXIST/i.test(reply)) return { state: 'nopage' };
  const l = reply.split('\n').find(x => new RegExp(`^\\s*Exec\\s+${at.replace('.', '\\.')}\\s`).test(x)); if (!l || !/\bWidth=/.test(l)) return { state: 'free' };
  const seq = /\bSequence=Seq\w*\s+(\d+)/.exec(l)?.[1]; return { state: 'busy', name: /\bName=(.*?)(?=\s+\w+=|$)/.exec(l)?.[1] ?? '', ...(seq ? { seq: +seq } : {}) };
}
/** Números ocupados na resposta de "List Executor p.1 Thru p.190". */
export const busyExecs = (reply: string): number[] => [...reply.matchAll(/^\s*Exec\s+\d+\.(\d+)\s.*\bWidth=/gm)].map(m => +m[1]);
/** Outro item do projeto no mesmo botão ou fader. */
export const keyClash = (p: Project, id: string, k: DeskKey): string => [...p.effects, ...p.motions].find(x => x.id !== id && x.key && keyAt(x.key) === keyAt(k))?.name ?? p.scenes.find(s => s.id !== id && s.executor === keyAt(k))?.name ?? '';
export const freeFrom = (busy: Iterable<number>, from: number, max = 9999): number | null => { const b = new Set(busy); for (let n = from; n <= max; n++) if (!b.has(n)) return n; return null; };

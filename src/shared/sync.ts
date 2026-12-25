import type { Values } from './types.ts';
/** Tempo em que o ajuste feito aqui aparece na hora, antes de a mesa responder. */
export const HOLD = 700;
type Side = Map<string, { v: Values; at: Record<string, number> }>;
/** Junta os dois lados: em cada atributo aparece quem mexeu por último. Com o envio ligado, a verdade é o que sai da mesa. */
export class Sync {
  private mine: Side = new Map(); private desk: Side = new Map();
  /** Valores presos antes de ligar a leitura não contam como mexida nova. */
  reset(now: Iterable<[string, Values]>) { this.mine.clear(); this.desk.clear(); for (const [id, v] of now) this.note(this.mine, id, v, -Infinity); }
  private note(side: Side, id: string, v: Values, t: number) {
    const o = side.get(id), at: Record<string, number> = {}; for (const a in v) at[a] = o && o.v[a] === v[a] ? o.at[a] : t; side.set(id, { v: { ...v }, at });
  }
  local(id: string, v: Values, t: number) { this.note(this.mine, id, v, t); }
  remote(id: string, v: Values, t: number) { this.note(this.desk, id, v, t); }
  /** O operador pediu este valor de novo, mesmo que ele já estivesse guardado. */
  touch(id: string, attrs: string[], t: number) { const o = this.mine.get(id); if (o) for (const a of attrs) if (a in o.at) o.at[a] = t; }
  pick(id: string, desk: Values, mine: Values, t: number, sending: boolean): Values {
    const m = this.mine.get(id)?.at ?? {}, d = this.desk.get(id)?.at ?? {}, out: Values = { ...desk };
    for (const a in mine) { const at = m[a] ?? t; if (desk[a] === undefined || t - at < HOLD || (!sending && at >= (d[a] ?? -Infinity))) out[a] = mine[a]; }
    return out;
  }
}

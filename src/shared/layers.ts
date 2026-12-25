/** Camadas de controle: quem comanda cada atributo de cada aparelho. A base é sempre o show da mesa. */
export interface Layer { owner: string; label: string; priority: number; values: Map<string, Record<string, number>> }
export interface Conflict { fixtureId: string; attr: string; winner: string; loser: string }
export class LayerStack {
  layers = new Map<string, Layer>();
  set(owner: string, label: string, priority: number, fixtureId: string, values: Record<string, number>) {
    let l = this.layers.get(owner); if (!l) this.layers.set(owner, l = { owner, label, priority, values: new Map() });
    l.values.set(fixtureId, { ...l.values.get(fixtureId), ...values });
  }
  /** Devolve o que deixou de ser controlado por qualquer camada (precisa voltar à base). */
  release(owner: string, fixtureIds?: string[], attrs?: string[]): Record<string, string[]> {
    const l = this.layers.get(owner), out: Record<string, string[]> = {}; if (!l) return out;
    for (const id of fixtureIds ?? [...l.values.keys()]) {
      const v = l.values.get(id); if (!v) continue;
      for (const a of attrs ?? Object.keys(v)) { if (!(a in v)) continue; delete v[a]; if (!this.owner(id, a)) (out[id] ??= []).push(a); }
      if (!Object.keys(v).length) l.values.delete(id);
    }
    if (!l.values.size) this.layers.delete(owner);
    return out;
  }
  owner(id: string, attr: string): Layer | undefined {
    let best: Layer | undefined; for (const l of this.layers.values()) if (l.values.get(id)?.[attr] !== undefined && (!best || l.priority > best.priority)) best = l;
    return best;
  }
  resolve(id: string): Record<string, number> {
    const r: Record<string, number> = {};
    for (const l of [...this.layers.values()].sort((a, b) => a.priority - b.priority)) Object.assign(r, l.values.get(id));
    return r;
  }
  controlled(): Record<string, string[]> { const r: Record<string, string[]> = {}; for (const l of this.layers.values()) for (const [id, v] of l.values) r[id] = [...new Set([...(r[id] ?? []), ...Object.keys(v)])]; return r; }
  conflicts(): Conflict[] {
    const out: Conflict[] = [];
    for (const [id, attrs] of Object.entries(this.controlled())) for (const attr of attrs) {
      const w = this.owner(id, attr)!; for (const l of this.layers.values()) if (l !== w && l.values.get(id)?.[attr] !== undefined) out.push({ fixtureId: id, attr, winner: w.label, loser: l.label });
    }
    return out;
  }
}

import type { Values } from '../shared/types.ts';
import { live, setProg } from './engine.ts';
import { api, get, type Page, saveNow, toast } from './store.ts';

/** O que não faz parte do projeto, mas o operador perderia ao fechar. */
export interface Session { project: string; page: Page; sel: string[]; prog: Record<string, Values> }
let last = '', frozen = false;
function snap(): Session | null {
  const { project: p, page, sel } = get(); if (!p) return null;
  const known = new Set(p.fixtures.map(f => f.id));
  return { project: p.id, page, sel, prog: Object.fromEntries([...(live.layers.get('prog')?.values ?? [])].filter(([id]) => known.has(id))) };
}
/** Grava só quando algo mudou. */
export async function keep() { if (frozen) return; const v = snap(), t = JSON.stringify(v); if (!v || t === last) return; last = t; try { await api.setSetting('session', v); } catch { last = ''; } }
export const watchSession = () => { setInterval(() => void keep(), 1000); };
/** Guarda tudo e para de observar: a liberação dos aparelhos não pode apagar a sessão guardada. */
export async function sealSession() { const ok = await saveNow(); if (ok) { await keep(); frozen = true; } return ok; }
export function restore(v: Session) {
  const n = setProg(Object.keys(v.prog ?? {}), f => v.prog[f.id]); last = JSON.stringify(snap());
  if (n) toast(`Sessão recuperada. ${n} ${n === 1 ? 'aparelho continua' : 'aparelhos continuam'} com valores no programador.`, 'info');
}

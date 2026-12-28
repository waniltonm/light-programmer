import { useSyncExternalStore } from 'react';
import type { Api } from '../main/api.ts';
import type { ProjectRow } from '../main/db.ts';
import { type CmdResult, type Collection, type Fixture, type LinkInfo, type Profile, type Project, newProject, now, PRESET_POOL, type PresetCategory } from '../shared/types.ts';
import { demoProject } from '../shared/demo.ts';
import { isNative } from '../shared/fx.ts';
import { fxNo } from '../shared/ma.ts';
import type { Learn } from '../shared/learn.ts';

declare global { interface Window { lp: Api } }
export const api = window.lp;
export type Page = 'home' | 'fixtures' | 'stage' | 'space' | 'prog' | 'presets' | 'fx' | 'motion' | 'scenes' | 'macros' | 'desk' | 'export' | 'shows' | 'help' | 'settings' | 'versions' | 'about';
export interface Settings { scale: 'compact' | 'normal' | 'touch'; expert: boolean; welcomed: boolean; seen: string[]; host: string; port: number; user: string; tips: boolean; lastVersion: string; sent: Record<string, string>; learn: Learn | null; ctl: { layout: 'padrao' | 'mesa'; dock: 'side' | 'bottom'; viz: '2d' | '3d' } }
export interface Ask { title: string; text?: string; ok: string; danger?: boolean; input?: string; label?: string; check?: string; done: (v: string | null) => void }
export interface State { ready: boolean; page: Page; projects: ProjectRow[]; project: Project | null; profiles: Profile[]; settings: Settings; link: LinkInfo; log: CmdResult[]; sel: string[]; saving: 'saved' | 'pending' | 'error'; toasts: { id: number; kind: 'ok' | 'bad' | 'info'; text: string }[]; ask: Ask | null; version: string; dataDir: string; out: boolean; desk: boolean; welcome: boolean; guide: boolean; layers: boolean; closing: '' | 'ask' | 'failed'; news: boolean }
let s: State = { ready: false, page: 'home', projects: [], project: null, profiles: [], settings: { scale: 'normal', expert: false, welcomed: false, seen: [], host: '127.0.0.1', port: 30000, user: 'administrator', tips: true, lastVersion: '', sent: {}, learn: null, ctl: { layout: 'padrao', dock: 'side', viz: '2d' } }, link: { state: 'offline', host: '', port: 0, user: '', loginVerified: false, mode: 'sim', streamErrors: 0 }, log: [], sel: [], saving: 'saved', toasts: [], ask: null, version: '', dataDir: '', out: false, desk: false, welcome: false, guide: false, layers: false, closing: '', news: false };
const subs = new Set<() => void>();
export const get = () => s;
export const set = (p: Partial<State>) => { s = { ...s, ...p }; subs.forEach(f => f()); };
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useS = <T,>(f: (s: State) => T): T => useSyncExternalStore(sub, () => f(s));
export const useP = () => useS(x => x.project!);

let tid = 0;
export const toast = (text: string, kind: 'ok' | 'bad' | 'info' = 'ok') => { const id = ++tid; set({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }); setTimeout(() => set({ toasts: s.toasts.filter(t => t.id !== id) }), kind === 'bad' ? 9000 : 4500); };
/** Executa uma ação e mostra o erro ao operador em vez de falhar em silêncio. */
export const attempt = async <T,>(f: () => Promise<T>): Promise<T | undefined> => { try { return await f(); } catch (e) { toast(String((e as Error).message).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''), 'bad'); return undefined; } };
export const ask = (a: Omit<Ask, 'done'>) => new Promise<string | null>(done => set({ ask: { ...a, done: v => { set({ ask: null }); done(v); } } }));
export const confirm = async (title: string, text: string, ok: string, danger = true) => (await ask({ title, text, ok, danger })) !== null;
export const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => { set({ settings: { ...s.settings, [k]: v } }); void attempt(() => api.setSetting(k, v)); };

let timer: ReturnType<typeof setTimeout> | undefined;
export async function saveNow(): Promise<boolean> {
  clearTimeout(timer); const p = s.project; if (!p || s.saving === 'saved') return true;
  try { await api.save(p); if (s.project === p) { set({ saving: 'saved' }); } } catch (e) { set({ saving: 'error' }); toast(`Não foi possível salvar: ${(e as Error).message}`, 'bad'); return false; }
  // Uma edição feita durante a gravação também precisa entrar.
  return s.project === p || saveNow();
}
/** Trabalho em andamento que precisa ser concluído antes de fechar, como uma gravação. */
export const pending: { stop?: () => void } = {};
export function edit(f: (p: Project) => Partial<Project>) { if (!s.project) return; set({ project: { ...s.project, ...f(s.project), updatedAt: now() }, saving: 'pending' }); clearTimeout(timer); timer = setTimeout(saveNow, 500); }
type Item<C extends Collection> = Project[C][number];
export const add = <C extends Collection>(c: C, o: Item<C>) => edit(p => ({ [c]: [...p[c], o] }) as Partial<Project>);
export const patch = <C extends Collection>(c: C, id: string, v: Partial<Item<C>>) => edit(p => ({ [c]: (p[c] as Item<C>[]).map(o => (o.id === id ? { ...o, ...v } : o)) }) as Partial<Project>);
export const LABEL: Record<Collection, string> = { fixtures: 'aparelho', groups: 'grupo', presets: 'preset', effects: 'efeito', motions: 'movimento', macros: 'macro', scenes: 'cena', targets: 'alvo', props: 'peça' };
export async function remove(c: Collection, id: string) {
  const o = s.project?.[c].find(x => x.id === id); if (!o) return false;
  if (!(await confirm(`Excluir ${LABEL[c]} "${o.name}"?`, 'Você pode restaurar depois em Ajustes > Histórico.', 'Excluir'))) return false;
  edit(p => ({ [c]: (p[c] as { id: string }[]).filter(x => x.id !== id) }) as Partial<Project>); return true;
}
export async function openProject(id: string, page: Page = 'stage') { await saveNow(); const p = await attempt(() => api.load(id)); if (p) set({ project: p, page, sel: [], saving: 'saved' }); }
export async function createProject(demo = false) {
  const name = demo ? 'Projeto de exemplo' : await ask({ title: 'Novo projeto', label: 'Nome do projeto', input: `Show ${new Date().toLocaleDateString('pt-BR')}`, ok: 'Criar projeto' }); if (!name?.trim()) return;
  await saveNow(); const p = demo ? demoProject(newProject(name)) : newProject(name.trim());
  if ((await attempt(async () => { await api.save(p); return true; })) === undefined) return;
  set({ project: p, projects: await api.projects(), page: demo ? 'stage' : 'fixtures', sel: [], saving: 'saved' });
}
export const profileOf = (f: Fixture | undefined) => s.profiles.find(p => p.id === f?.profileId);
export const byIds = (ids: string[]) => ids.flatMap(id => s.project?.fixtures.find(f => f.id === id) ?? []);
const free = (used: number[], from = 101) => { const u = new Set(used); let n = from; while (u.has(n)) n++; return n; };
export function nextId(kind: 'groups' | 'macros' | 'effects' | 'motions' | 'scenes' | PresetCategory): number {
  const p = s.project!; if (kind in PRESET_POOL) return free(p.presets.filter(x => x.category === kind).map(x => x.maId));
  if (kind === 'groups' || kind === 'macros') return free(p[kind].map(x => x.maId));
  // Cenas, movimentos e efeitos gravados em cues dividem o mesmo pool de sequences.
  return free([...[...p.scenes, ...p.motions, ...p.effects].map(x => x.maId), ...p.effects.map(fxNo)]);
}
export const seqClash = (id: string, maId: number) => { const p = s.project!; return [...p.scenes, ...p.motions, ...p.effects.filter(e => !isNative(e) || e.key)].some(x => x.id !== id && x.maId === maId); };
/** Dois efeitos nativos com o mesmo número no pool Effects. */
export const fxClash = (id: string, no: number) => s.project!.effects.some(e => e.id !== id && isNative(e) && fxNo(e) === no);

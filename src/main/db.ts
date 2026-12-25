import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { COLLECTIONS, newProject, now, uid, type CmdResult, type Collection, type Profile, type Project } from '../shared/types.ts';
import { BUILTIN_PROFILES } from '../shared/profiles.ts';

export interface HistoryRow { id: number; at: string; action: string; collection: string; objectId: string; name: string; restorable: boolean }
export interface ProjectRow { id: string; name: string; createdAt: string; updatedAt: string; objects: number }
const parse = <T>(s: unknown): T => JSON.parse(String(s)) as T;

export class Store {
  db: DatabaseSync;
  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true }); this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, name TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL, stage TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS objects(id TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, collection TEXT NOT NULL, position INTEGER NOT NULL, ma_id INTEGER, name TEXT NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY(project_id, id));
      CREATE INDEX IF NOT EXISTS objects_by ON objects(project_id, collection, position);
      CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, data TEXT NOT NULL, updated TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, at TEXT NOT NULL, action TEXT NOT NULL, collection TEXT NOT NULL, object_id TEXT NOT NULL, name TEXT NOT NULL, before TEXT);
      CREATE TABLE IF NOT EXISTS commands(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, command TEXT NOT NULL, status TEXT NOT NULL, reply TEXT, error TEXT);
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL); PRAGMA user_version=1;`);
  }
  private tx<T>(f: () => T): T { this.db.exec('BEGIN IMMEDIATE'); try { const r = f(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
  projects(): ProjectRow[] { return this.db.prepare('SELECT p.id, p.name, p.created AS createdAt, p.updated AS updatedAt, (SELECT COUNT(*) FROM objects o WHERE o.project_id=p.id) AS objects FROM projects p ORDER BY p.updated DESC').all() as unknown as ProjectRow[]; }
  load(id: string): Project | null {
    const r = this.db.prepare('SELECT * FROM projects WHERE id=?').get(id); if (!r) return null;
    const p: Project = { ...newProject(String(r.name)), id, createdAt: String(r.created), updatedAt: String(r.updated), stage: parse(r.stage) };
    for (const o of this.db.prepare('SELECT collection, data FROM objects WHERE project_id=? ORDER BY position').all(id)) (p[o.collection as Collection] as unknown[]).push(parse(o.data));
    return p;
  }
  /** Grava só o que mudou e guarda a versão anterior no histórico. */
  save(p: Project): void {
    this.tx(() => {
      const t = now(); this.db.prepare('INSERT INTO projects VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, updated=excluded.updated, stage=excluded.stage').run(p.id, p.name, p.createdAt, t, JSON.stringify(p.stage));
      const old = new Map(this.db.prepare('SELECT id, collection, position, name, data FROM objects WHERE project_id=?').all(p.id).map(r => [String(r.id), r]));
      const up = this.db.prepare('INSERT INTO objects VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(project_id, id) DO UPDATE SET position=excluded.position, ma_id=excluded.ma_id, name=excluded.name, data=excluded.data, updated=excluded.updated');
      for (const c of COLLECTIONS) p[c].forEach((o, i) => {
        const d = JSON.stringify(o), b = old.get(o.id); old.delete(o.id);
        if (b && b.data === d && Number(b.position) === i) return;
        up.run(o.id, p.id, c, i, 'maId' in o ? o.maId : 'fid' in o ? o.fid : null, o.name, d, t);
        if (!b) this.note(p.id, 'criou', c, o.id, o.name, null); else if (b.data !== d) this.note(p.id, 'editou', c, o.id, o.name, String(b.data));
      });
      for (const [id, b] of old) { this.db.prepare('DELETE FROM objects WHERE project_id=? AND id=?').run(p.id, id); this.note(p.id, 'excluiu', String(b.collection), id, String(b.name), String(b.data)); }
      this.db.prepare('DELETE FROM history WHERE project_id=? AND id NOT IN (SELECT id FROM history WHERE project_id=? ORDER BY id DESC LIMIT 1000)').run(p.id, p.id);
    });
  }
  private note(pid: string, action: string, c: string, oid: string, name: string, before: string | null) {
    // Ajustes seguidos do mesmo objeto (arrastar um controle) viram um registro só.
    if (action === 'editou') { const l = this.db.prepare('SELECT at, action, object_id FROM history WHERE project_id=? ORDER BY id DESC LIMIT 1').get(pid); if (l && l.object_id === oid && l.action === 'editou' && Date.now() - Date.parse(String(l.at)) < 60000) return; }
    this.db.prepare('INSERT INTO history(project_id, at, action, collection, object_id, name, before) VALUES(?,?,?,?,?,?,?)').run(pid, now(), action, c, oid, name, before);
  }
  history(pid: string): HistoryRow[] { return this.db.prepare('SELECT id, at, action, collection, object_id AS objectId, name, before IS NOT NULL AS r FROM history WHERE project_id=? ORDER BY id DESC LIMIT 300').all(pid).map(({ r, ...x }) => ({ ...x, restorable: !!r }) as unknown as HistoryRow); }
  historyData(id: number): { collection: Collection; object: { id: string } } | null { const r = this.db.prepare('SELECT collection, before FROM history WHERE id=?').get(id); return r?.before ? { collection: r.collection as Collection, object: parse(r.before) } : null; }
  removeProject(id: string) { this.db.prepare('DELETE FROM projects WHERE id=?').run(id); }
  profiles(): Profile[] { const own = this.db.prepare('SELECT data FROM profiles').all().map(r => parse<Profile>(r.data)); return [...own, ...BUILTIN_PROFILES.filter(b => !own.some(o => o.id === b.id))]; }
  saveProfile(p: Profile) { this.db.prepare('INSERT INTO profiles VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=excluded.updated').run(p.id, JSON.stringify(p), now()); }
  removeProfile(id: string) { this.db.prepare('DELETE FROM profiles WHERE id=?').run(id); }
  settings(): Record<string, unknown> { return Object.fromEntries(this.db.prepare('SELECT key, value FROM settings').all().map(r => [r.key, parse(r.value)])); }
  setSetting(k: string, v: unknown) { this.db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v)); }
  logCommand(r: CmdResult) { this.db.prepare('INSERT INTO commands(at, command, status, reply, error) VALUES(?,?,?,?,?)').run(r.at, r.command, r.status, r.reply.slice(0, 4000), r.error ?? null); }
  commands(): CmdResult[] { return this.db.prepare('SELECT at, command, status, reply, error FROM commands ORDER BY id DESC LIMIT 300').all() as unknown as CmdResult[]; }
  backup(dir: string, keep = 10): string {
    fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `backup_${now().replace(/[:.]/g, '-')}.db`);
    this.db.prepare('VACUUM INTO ?').run(f);
    fs.readdirSync(dir).filter(x => /^backup_.*\.db$/.test(x)).sort().slice(0, -keep).forEach(x => fs.rmSync(path.join(dir, x)));
    return f;
  }
  exportProject(id: string): string { const project = this.load(id); if (!project) throw new Error('Projeto não encontrado.'); const used = new Set(project.fixtures.map(f => f.profileId)); return JSON.stringify({ format: 'light-programmer-project/1', project, profiles: this.profiles().filter(p => used.has(p.id) && !p.builtin) }, null, 2); }
  importProject(text: string): string {
    let d: { format?: string; project?: Project; profiles?: Profile[] }; try { d = JSON.parse(text); } catch { throw new Error('O arquivo não é um projeto do Light Programmer.'); }
    // Projetos de versões anteriores não têm peças do ambiente 3D.
    if (d.project) d.project.props ??= [];
    if (d.format !== 'light-programmer-project/1' || !d.project || COLLECTIONS.some(c => !Array.isArray(d.project![c]))) throw new Error('O arquivo não é um projeto do Light Programmer.');
    const p = d.project; if (this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(p.id)) { p.id = uid('prj'); p.name += ' (cópia)'; }
    for (const pr of d.profiles ?? []) if (!this.profiles().some(x => x.id === pr.id)) this.saveProfile(pr);
    this.save(p); return p.id;
  }
  close() { this.db.close(); }
}

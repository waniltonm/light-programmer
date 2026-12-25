import type { CmdResult, LinkInfo, LinkMode, Profile, Project } from '../shared/types.ts';
import type { Block } from '../shared/ma.ts';
import type { HistoryRow, ProjectRow } from './db.ts';
/** Contrato entre a interface e o processo principal. */
export interface Api {
  boot(): Promise<{ projects: ProjectRow[]; profiles: Profile[]; settings: Record<string, unknown>; link: LinkInfo; version: string; log: CmdResult[]; dataDir: string }>;
  projects(): Promise<ProjectRow[]>; load(id: string): Promise<Project | null>; save(p: Project): Promise<void>; removeProject(id: string): Promise<void>;
  history(id: string): Promise<HistoryRow[]>; historyData(id: number): Promise<{ collection: string; object: { id: string } } | null>;
  saveProfile(p: Profile): Promise<void>; removeProfile(id: string): Promise<void>; setSetting(k: string, v: unknown): Promise<void>;
  exportProject(id: string): Promise<string | null>; importProject(): Promise<string | null>; exportProfile(p: Profile): Promise<string | null>; importProfile(): Promise<Profile | null>;
  backup(): Promise<string>; openBackups(): Promise<void>; pickImage(): Promise<string | null>;
  writePackage(files: Record<string, string>, name: string): Promise<string | null>; findOnpc(): Promise<string[]>; installPackage(files: Record<string, string>, dir: string): Promise<{ copied: string[]; skipped: string[] }>; reveal(p: string): Promise<void>;
  connect(host: string, port: number, user: string, password: string): Promise<LinkInfo>; disconnect(): Promise<void>; trainer(): Promise<LinkInfo>; setMode(m: LinkMode): Promise<void>;
  send(cmds: string[], confirmed?: boolean): Promise<CmdResult[]>; create(b: Block, overwrite?: boolean): Promise<{ status: 'created' | 'exists' | 'failed' | 'simulated'; detail: string }>;
  stream(lines: string[]): void; panic(release: string[]): Promise<CmdResult[]>; release(lines: string[]): Promise<CmdResult[]>; fullscreen(): Promise<void>; openLink(url: string): Promise<void>; openLicenses(): Promise<void>; dirty(d: boolean): void;
  on(ev: 'state' | 'log' | 'streamfail' | 'flush', f: (v: any) => void): () => void; flushed(): void;
}
export const CALLS = ['boot', 'projects', 'load', 'save', 'removeProject', 'history', 'historyData', 'saveProfile', 'removeProfile', 'setSetting', 'exportProject', 'importProject', 'exportProfile', 'importProfile', 'backup', 'openBackups', 'pickImage', 'writePackage', 'findOnpc', 'installPackage', 'reveal', 'connect', 'disconnect', 'trainer', 'setMode', 'send', 'create', 'panic', 'release', 'fullscreen', 'openLink', 'openLicenses'] as const;

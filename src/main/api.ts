import type { FoundDesk } from './discover.ts';
import type { DeskType, PatchPlan } from '../shared/patch.ts';
import type { CmdResult, Fixture, LinkInfo, LinkMode, Profile, Project } from '../shared/types.ts';
import type { Block } from '../shared/ma.ts';
import type { Conversion, OnPc, OnPcRun, Opened } from './shows.ts';
import type { options, Strategy, Validation } from '../shared/gma2/convert.ts';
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
  findDesks(port: number): Promise<FoundDesk[]>; connect(host: string, port: number, user: string, password: string): Promise<LinkInfo>; disconnect(): Promise<void>; trainer(): Promise<LinkInfo>; setMode(m: LinkMode): Promise<void>;
  send(cmds: string[], confirmed?: boolean): Promise<CmdResult[]>; create(b: Block, overwrite?: boolean): Promise<{ status: 'created' | 'exists' | 'failed' | 'simulated'; detail: string }>;
  deskTypes(): Promise<DeskType[]>; deskType(no: number): Promise<{ tag: string; text: string }>; deskPatch(types: PatchPlan['types'], add: Fixture[]): Promise<{ made: number[]; missing: number[] }>;
  mirror(blocks: number[] | null): Promise<string | null>; stream(lines: string[]): void; panic(release: string[]): Promise<CmdResult[]>; release(lines: string[]): Promise<CmdResult[]>; fullscreen(): Promise<void>; openLink(url: string): Promise<void>; openLicenses(): Promise<void>; ready(): void; closing(v: 'asked' | 'ok' | 'force' | 'failed'): void;
  showPick(kind: 'files' | 'folder'): Promise<Opened | null>; showOpen(paths: string[]): Promise<Opened>; showPlan(session: string, ids: string[], target: string, confirmed: string | null): Promise<ReturnType<typeof options>>; showConvert(session: string, ids: string[], target: string, strategy: Strategy, confirmed: string | null): Promise<Conversion>;
  showList(): Promise<Conversion[]>; showCopy(dir: string): Promise<string | null>; showReport(dir: string): Promise<void>; showFolder(dir: string): Promise<void>; showDiscard(dir: string): Promise<void>; showValidate(dir: string, v: Validation): Promise<Conversion>;
  onpcList(): Promise<OnPc[]>; onpcPick(): Promise<OnPc[] | null>; onpcLaunch(dir: string, exe: string): Promise<{ copied: string[]; show: string | null }>; onpcState(): Promise<OnPcRun>; pathOf(f: File): string;
  on(ev: 'state' | 'log' | 'streamfail' | 'flush' | 'askclose' | 'savenow' | 'dmx' | 'mirrorend', f: (v: any) => void): () => void; flushed(): void;
}
export const CALLS = ['boot', 'projects', 'load', 'save', 'removeProject', 'history', 'historyData', 'saveProfile', 'removeProfile', 'setSetting', 'exportProject', 'importProject', 'exportProfile', 'importProfile', 'backup', 'openBackups', 'pickImage', 'writePackage', 'findOnpc', 'installPackage', 'reveal', 'findDesks', 'connect', 'disconnect', 'trainer', 'setMode', 'send', 'create', 'mirror', 'deskTypes', 'deskType', 'deskPatch', 'panic', 'release', 'fullscreen', 'openLink', 'openLicenses', 'showPick', 'showOpen', 'showPlan', 'showConvert', 'showList', 'showCopy', 'showReport', 'showFolder', 'showDiscard', 'showValidate', 'onpcList', 'onpcPick', 'onpcLaunch', 'onpcState'] as const;

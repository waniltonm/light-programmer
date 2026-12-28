/** Tipos centrais. IDs internos (id) nunca são confundidos com IDs da grandMA2 (maId / fid). */
export type AttrKey = string;
export type Capability = 'position' | 'dimmer' | 'shutter' | 'rgb' | 'cmy' | 'colorwheel' | 'gobo' | 'prism' | 'zoom' | 'focus' | 'frost' | 'iris' | 'cto' | 'speed' | 'control';

export interface Slot { name: string; dmxFrom: number; dmxTo: number; value: number; color?: string }
export interface Channel {
  attr: AttrKey; name: string; coarse: number; fine?: number;
  /** Faixa "Natural" do perfil na MA2 (colunas From / To). Pan e Tilt em graus. */
  from: number; to: number; def: number; slots?: Slot[]; note?: string;
}
export interface Profile {
  id: string; maker: string; model: string; mode: string; category: string; description?: string;
  image?: string; /** Desenho 3D usado no ambiente. */ shape?: string; mix?: 'rgb' | 'cmy'; footprint: number; channels: Channel[]; builtin?: boolean;
}
export interface Vec3 { x: number; y: number; z: number }
export interface CalPoint extends Vec3 { pan: number; tilt: number }
export interface Calibration { panOffset: number; tiltOffset: number; panInvert: boolean; tiltInvert: boolean; points: CalPoint[]; error?: number; /** 2: feita com o Pan do piso e da parede no sentido real (1.9.3). */ v?: 2 }
export type Mount = 'hang' | 'floor' | 'wall';
export interface Fixture {
  id: string; fid: number; name: string; profileId: string; universe: number; address: number;
  pos: Vec3; yaw: number; mount: Mount; cal?: Calibration;
  /** Inclinação da base em graus. Zero é a montagem normal; positivo leva o facho para a frente do aparelho. */
  lean?: number;
  /** Inclinação de aparelhos sem Pan/Tilt, em graus a partir do eixo da base. */
  tilt?: number;
}
/** Peça do ambiente 3D: treliça, palco, parede, móvel. Não vai para a mesa. */
export interface Prop { id: string; name: string; type: string; pos: Vec3; yaw: number; params: Record<string, number>; color?: string; text?: string; image?: string }
export interface Group { id: string; maId: number; name: string; color: string; fixtureIds: string[] }

export type PresetCategory = 'dimmer' | 'position' | 'gobo' | 'color' | 'beam' | 'focus' | 'all';
export const PRESET_POOL: Record<PresetCategory, number> = { all: 0, dimmer: 1, position: 2, gobo: 3, color: 4, beam: 5, focus: 6 };
export type Values = Record<AttrKey, number>;
export interface Preset {
  id: string; maId: number; name: string; category: PresetCategory; description?: string; image?: string; color?: string;
  groupId?: string; perFixture: Record<string, Values>; createdAt: string; updatedAt: string;
}

export type FxKind = 'circle' | 'eight' | 'sweep' | 'fan' | 'diagonal' | 'cross' | 'wave' | 'spiral' | 'random' | 'bounce' | 'poschase' | 'dimchase' | 'colorchase' | 'gobochase'
  | 'square' | 'triangle' | 'star' | 'heart' | 'flower' | 'eightv' | 'search' | 'gear' | 'pendulum' | 'zigzag' | 'fountain'
  | 'altern' | 'fill' | 'centerout' | 'dimwave' | 'pulse' | 'comet' | 'twinkle' | 'rainbow' | 'colorfade' | 'zoompulse';
export type FxDistribution = 'sync' | 'offset' | 'sequence' | 'symmetric' | 'inverted';
export interface Effect {
  id: string; maId: number; name: string; kind: FxKind; groupId: string; bpm: number;
  sizePan: number; sizeTilt: number; centerPan: number; centerTilt: number;
  phase: number; distribution: FxDistribution; reverse: boolean; cycles: number; low: number; high: number;
  colors: string[]; gobos: number[];
  /** Número no pool Effects. Sem ele, vale o mesmo número da sequence. */
  fxId?: number; key?: DeskKey;
}
/** Botão ou fader da mesa ligado a um efeito ou movimento. */
export interface DeskKey { kind: 'button' | 'fader'; page: number; no: number; press: 'Toggle' | 'Temp' | 'Flash' | 'Go'; fader: 'Master' | 'Rate' }

export interface MotionPoint { t: number; x: number; y: number; v: Values; color?: string }
export interface Motion {
  id: string; maId: number; name: string; space: 'stage' | 'pantilt'; fixtureIds: string[]; points: MotionPoint[];
  speed: number; smooth: number; interp: 'linear' | 'curve' | 'hold'; loop: boolean; reverse: boolean; attrs: AttrKey[]; targetHeight: number; stepMs: number; key?: DeskKey;
}

export interface MacroStep { id: string; kind: 'group' | 'preset' | 'effect' | 'wait' | 'execGo' | 'execOff' | 'macro' | 'comment' | 'cmd' | 'if'; ref?: string; text?: string; seconds?: number }
export interface MacroObj { id: string; maId: number; name: string; description?: string; steps: MacroStep[] }

export interface SceneItem { id: string; groupId: string; kind: 'preset' | 'effect'; refId: string }
export interface SceneCue { id: string; name: string; fade: number; delay: number; trig: 'go' | 'follow' | 'time'; trigTime: number; macroId?: string; items: SceneItem[] }
export interface Scene { id: string; maId: number; name: string; category: string; executor: string; cues: SceneCue[] }

export interface Target { id: string; name: string; color: string; pos: Vec3; fixtureIds: string[]; smooth: number; delay: number; maxSpeed: number; spread: number; offset: Vec3; dimmer?: number; colorHex?: string; zoom?: number }

export interface Project {
  id: string; name: string; createdAt: string; updatedAt: string;
  stage: { width: number; depth: number; height: number };
  fixtures: Fixture[]; groups: Group[]; presets: Preset[]; effects: Effect[]; motions: Motion[]; macros: MacroObj[]; scenes: Scene[]; targets: Target[]; props: Prop[];
}
export type Collection = 'fixtures' | 'groups' | 'presets' | 'effects' | 'motions' | 'macros' | 'scenes' | 'targets' | 'props';
export const COLLECTIONS: Collection[] = ['fixtures', 'groups', 'presets', 'effects', 'motions', 'macros', 'scenes', 'targets', 'props'];

export type LinkMode = 'sim' | 'test' | 'real';
export type LinkState = 'offline' | 'connecting' | 'online' | 'reconnecting';
export type CmdStatus = 'ok' | 'error' | 'unverified' | 'blocked' | 'simulated';
export interface CmdResult { command: string; status: CmdStatus; reply: string; error?: string; at: string }
export interface LinkInfo { state: LinkState; host: string; port: number; user: string; loginVerified: boolean; mode: LinkMode; streamErrors: number; message?: string }

let n = 0;
export const uid = (p = 'o') => `${p}_${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const now = () => new Date().toISOString();
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const newProject = (name: string): Project => ({ id: uid('prj'), name, createdAt: now(), updatedAt: now(), stage: { width: 12, depth: 8, height: 6 }, fixtures: [], groups: [], presets: [], effects: [], motions: [], macros: [], scenes: [], targets: [], props: [] });

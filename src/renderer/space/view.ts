import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { Fixture, Profile, Project, Prop, Values, Vec3 } from '../../shared/types.ts';
import { baseOf, beamAngles, restTilt, side } from '../../shared/geometry.ts';
import { channelOf, shapeOf } from '../../shared/profiles.ts';
// @ts-ignore: catálogo portado sem tipos
import { CATALOG, cleanParams, defaults, geometryOf } from './catalog.ts';

export type Tool = 'select' | 'view' | 'aim' | 'move' | 'rotate' | 'pull' | 'block' | 'wall' | 'measure';
export type ViewName = '3d' | 'top' | 'front' | 'side';
export interface Size { label: string; def: number; min?: number; max?: number; step?: number; unit?: string; options?: [number, string][] }
export interface Item { hidden?: boolean; id: string; cat: string; name: string; tag?: string; color?: string; params: Record<string, Size>; surface?: boolean; light?: { y: number; angle: number; len: number; moving?: boolean; kind: string; color?: string; tilt?: number }; screen?: (p: Record<string, number>) => { w: number; h: number; y: number; z: number; flat?: boolean; dim?: number } | null; label?: { kind: string; text?: string; w?: number; h?: number; z?: number; bg?: string; fg?: string }; mounts?: (p: Record<string, number>) => [number[], number[]][] }
interface Part { cls: string; geometry: THREE.BufferGeometry }
interface Shapes { body: Part[]; head: Part[] | null; foot?: Part[]; arms?: Part[] }
/** Base e garfo em separado, com o garfo dentro da base. */
const chassis = (g: Shapes, body: THREE.Group) => { const arms = new THREE.Group(); body.add(...meshes(g.foot ?? g.body), arms); if (g.arms) arms.add(...meshes(g.arms)); return arms; };
export const ITEMS: Record<string, Item> = CATALOG;
export const paramsOf = (type: string, p?: Record<string, number>): Record<string, number> => (ITEMS[type] ? cleanParams(type, p ?? defaults(type)) : {});
/** O que a tela faz quando o usuário mexe na cena. begin guarda o ponto de desfazer. */
export interface Host {
  begin(): void; move(m: Map<string, { pos: Vec3; yaw?: number }>): void; resize(id: string, params: Record<string, number>, pos: Vec3): void;
  pick(id: string | null, add: boolean): void; aim(p: Vec3, phase: 'down' | 'move'): void; /** A mira não depende de seleção. */ free?(): boolean; create(type: string, pos: Vec3, yaw: number, params: Record<string, number>): void; hint(text: string): void;
}
export interface Options { snap: number; ambient: number; beams: boolean; ids: boolean }
/** Palco (x, fundo, altura) para three.js (x, altura, -fundo). */
const toT = (p: Vec3) => new THREE.Vector3(p.x, p.z, -p.y);
const r2 = (n: number) => Math.round(n * 1000) / 1000 || 0;
const toP = (v: THREE.Vector3): Vec3 => ({ x: r2(v.x), y: r2(-v.z), z: r2(Math.max(0, v.y)) });
/** Peças que param o facho. Treliças e tendas são vazadas ou translúcidas. */
const SOLID = new Set(['parede', 'divisoria', 'laje', 'bloco', 'coluna', 'lona', 'cortina', 'palco', 'praticavel', 'passarela', 'led', 'telaproj', 'stand']);
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const RAD = Math.PI / 180, AMBER = 0xffb020;

const LOOK: Record<string, THREE.MeshStandardMaterialParameters> = { matte: { roughness: 0.78 }, gloss: { roughness: 0.22, metalness: 0.05 }, metal: { roughness: 0.42, metalness: 0.6 }, mirror: { roughness: 0.08, metalness: 0.9 }, fabric: { roughness: 0.95, side: THREE.DoubleSide } };
const mats = new Map<string, THREE.Material>();
/** Um "*" no fim marca a parte que recebe a cor escolhida pelo usuário. */
function material(cls: string, color?: string): THREE.Material {
  const tint = cls.endsWith('*'), n = tint ? cls.slice(0, -1) : cls, key = n + (tint && color ? color : ''), old = mats.get(key); if (old) return old;
  const base = tint && color ? { color } : { vertexColors: true };
  const m = n === 'glass' ? new THREE.MeshStandardMaterial({ ...base, transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false }) : ['glow', 'flat', 'lens'].includes(n) ? new THREE.MeshBasicMaterial(base) : new THREE.MeshStandardMaterial({ ...base, ...LOOK[n] });
  mats.set(key, m); return m;
}
const meshes = (parts: Part[], color?: string, lens?: THREE.Material) => parts.map(p => { const m = new THREE.Mesh(p.geometry, p.cls === 'lens' && lens ? lens : material(p.cls, color)); m.castShadow = !['glass', 'glow', 'flat', 'flat*', 'lens'].includes(p.cls); m.receiveShadow = true; return m; });

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function textTexture(text: string, fg = '#ffffff', bg?: string) { const g0 = document.createElement('canvas').getContext('2d')!; g0.font = '600 64px "Segoe UI"'; const w = Math.min(1024, Math.ceil(g0.measureText(text).width) + 40); return { ratio: w / 88, map: canvasTexture(w, 88, g => { if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, 88, 14); g.fill(); } g.font = '600 64px "Segoe UI"'; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 47, w - 24); }) }; }
function textSprite(text: string, h: number, bg = '#111315cc', fg = '#ffffff', screen = false) { const { ratio, map } = textTexture(text, fg, bg), s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, sizeAttenuation: !screen })); s.scale.set(h * ratio, h, 1); s.renderOrder = 5; if (screen) s.userData.px = { w: h * ratio, h }; s.raycast = () => {}; return s; }
function screenMesh(s: NonNullable<ReturnType<NonNullable<Item['screen']>>>, image: string | undefined, done: () => void) {
  const px = 256, map = canvasTexture(px, Math.max(16, Math.round((px * s.h) / s.w)), g => { const { width: w, height: h } = g.canvas, k = g.createLinearGradient(0, 0, w, h); k.addColorStop(0, '#12355c'); k.addColorStop(0.5, '#7a2c86'); k.addColorStop(1, '#e0713a'); g.fillStyle = k; g.fillRect(0, 0, w, h); });
  const m = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }), o = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), m); if (s.dim) m.color.setScalar(s.dim); o.position.set(0, s.y, s.z); if (s.flat) o.rotation.x = -Math.PI / 2;
  if (image) { const i = new Image(); i.onload = () => { const t = new THREE.Texture(i); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; m.map = t; m.needsUpdate = true; done(); }; i.src = image; } return o;
}
/** Monta uma peça do catálogo, com telas e textos. */
function buildProp(p: Pick<Prop, 'type' | 'params' | 'color' | 'text' | 'image'>, done: () => void) {
  const g = new THREE.Group(), it = ITEMS[p.type]; if (!it) return g; const q = paramsOf(p.type, p.params), geo = geometryOf(p.type, q) as { body: Part[] }; g.add(...meshes(geo.body, p.color));
  const s = it.screen?.(q); if (s) g.add(screenMesh(s, p.image, done));
  const l = it.label; if (l) {
    const text = p.text || (l.kind === 'cota' ? `${q.len.toFixed(2).replace('.', ',')} m` : l.text ?? '');
    if (l.kind === 'sprite') { const t = textSprite(text, q.s); t.position.y = q.h; g.add(t); } else if (l.kind === 'cota') { const t = textSprite(text, 0.035, '#111315dd', '#ffd27a', true); t.position.y = 0.15; g.add(t); }
    else { const { ratio, map } = textTexture(text, l.fg, l.bg), h = l.kind === 'panel' ? l.h! : Math.min(q.d * 0.5, (q.w * 0.8) / ratio), m = new THREE.Mesh(new THREE.PlaneGeometry(l.kind === 'panel' ? l.w! : h * ratio, h), new THREE.MeshBasicMaterial({ map, transparent: true })); if (l.kind === 'panel') m.position.set(0, (q.h ?? 0) + h / 2, l.z ?? 0); else { m.rotation.x = -Math.PI / 2; m.position.y = 0.015; } g.add(m); }
  }
  return g;
}
const localBox = (o: THREE.Object3D) => { const b = new THREE.Box3(); o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(); o.traverse(m => { if (m instanceof THREE.Mesh && !m.userData.fx) { m.geometry.boundingBox ?? m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld))); } }); return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-0.2, 0, -0.2), new THREE.Vector3(0.2, 0.4, 0.2)) : b; };
function outline(b: THREE.Box3) { const s = b.getSize(new THREE.Vector3()).addScalar(0.05), g = new THREE.EdgesGeometry(new THREE.BoxGeometry(s.x, s.y, s.z)); b.getCenter(new THREE.Vector3()); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: AMBER, depthTest: false, transparent: true })); l.position.copy(b.getCenter(new THREE.Vector3())); l.renderOrder = 4; l.raycast = () => {}; l.visible = false; return l; }

const beamMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { color: { value: new THREE.Color() }, power: { value: 0 } },
  vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = position.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform vec3 color; uniform float power; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.4); gl_FragColor = vec4(color, power * edge * pow(1.0 - vY * 0.88, 1.6)); }' });
const CONE = new THREE.CylinderGeometry(1, 0.05, 1, 28, 1, true).translate(0, 0.5, 0), DISC = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
let glow: THREE.Texture | undefined;
const glowMap = () => (glow ??= canvasTexture(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(0.55, '#777'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));

/** Pan e Tilt mostrados na tela. A cabeça leva um tempo para chegar, como em um aparelho real. O valor enviado à mesa não muda. */
const shown = new Map<string, { pan: number; tilt: number; at: number; busy: boolean }>(); const SPEED = { pan: 420, tilt: 300 };
export function follow(id: string, v: Values) {
  const now = performance.now(), P = v.PAN ?? 0, T = v.TILT ?? 0, o = shown.get(id); if (!o || now - o.at > 400) { const n = { pan: o && now - o.at < 60000 ? o.pan : P, tilt: o && now - o.at < 60000 ? o.tilt : T, at: now, busy: true }; shown.set(id, n); if (!o) n.busy = false; return n; }
  const dt = (now - o.at) / 1000, step = (a: number, b: number, m: number) => (Math.abs(b - a) <= m ? b : a + Math.sign(b - a) * m); o.pan = step(o.pan, P, SPEED.pan * dt); o.tilt = step(o.tilt, T, SPEED.tilt * dt); o.at = now; o.busy = o.pan !== P || o.tilt !== T; return o;
}
const QX = new THREE.Quaternion(), FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
/** Vira o corpo e a cabeça conforme a montagem, o Pan e o Tilt. A origem é o ponto de onde sai a luz. */
function pose(body: THREE.Object3D, arms: THREE.Object3D, head: THREE.Object3D, f: Fixture, moving: boolean, pan: number, tilt: number, y: number) {
  const a = moving ? beamAngles(f, pan, tilt) : { p: 0, t: restTilt(f) * RAD }, hang = f.mount === 'hang', m = baseOf(f), base = new THREE.Quaternion().setFromEuler(new THREE.Euler(m.lean, m.yaw, 0, 'YXZ')), turn = base.clone().multiply(QX.setFromAxisAngle(Y, side(f) * a.p));
  // A base fica presa: só o garfo gira com o Pan.
  body.quaternion.copy(base); arms.quaternion.setFromAxisAngle(Y, -a.p); if (hang) body.quaternion.multiply(FLIP); body.position.set(0, hang ? y : -y, 0).applyQuaternion(base); head.quaternion.copy(turn).multiply(QX.setFromAxisAngle(X, hang ? Math.PI - a.t : a.t)); return base;
}

/** Aparelhos do palco visto de cima: os mesmos modelos do Ambiente 3D, todos em uma só imagem, um por célula. */
interface Actor { type: string; group: THREE.Group; body: THREE.Group; arms: THREE.Group; head: THREE.Group; lens: THREE.MeshBasicMaterial; size: number }
export class Actors {
  private r: THREE.WebGLRenderer; private s = new THREE.Scene(); private c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40); private all = new Map<string, Actor>(); private key = '';
  constructor() {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); const k = new THREE.DirectionalLight(0xffffff, 13), b = new THREE.DirectionalLight(0xbfe0ff, 7); k.position.set(-5, 6, 4); b.position.set(6, 2, -1); this.s.add(new THREE.HemisphereLight(0xdfeaf2, 0x50585e, 4.6), k, b);
    this.c.position.set(0, 7, 14); this.c.lookAt(0, 0, 0); this.c.updateMatrixWorld();
  }
  private actor(id: string, type: string): Actor {
    const old = this.all.get(id); if (old?.type === type) return old; if (old) this.s.remove(old.group); const geo = geometryOf(type, paramsOf(type)) as Shapes, group = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), lens = new THREE.MeshBasicMaterial(); const arms = chassis(geo, body); if (geo.head) head.add(...meshes(geo.head, undefined, lens));
    const y = ITEMS[type].light!.y, far = (o: THREE.Object3D, dy: number) => { const q = localBox(o); let m = 0; for (const x of [q.min.x, q.max.x]) for (const h of [q.min.y, q.max.y]) for (const z of [q.min.z, q.max.z]) m = Math.max(m, Math.hypot(x, h + dy, z)); return m; }; group.add(body, head); this.s.add(group); const a = { type, group, body, arms, head, lens, size: Math.max(far(body, -y * 0.55), far(head, y * 0.45)) * 0.92 }; this.all.set(id, a); return a;
  }
  /** Desenha todos e devolve a imagem com a posição de cada célula, ou null se não houver placa de vídeo. */
  draw(list: { f: Fixture; type: string; moving: boolean; pan: number; tilt: number; color: string | null }[], px: number): { image: HTMLCanvasElement; cell: number; at: (i: number) => [number, number] } {
    const n = Math.max(1, Math.ceil(Math.sqrt(list.length))), rows = Math.max(1, Math.ceil(list.length / n)), cell = Math.min(px, Math.floor(4096 / n)), key = `${cell}|` + list.map(o => `${o.f.id},${o.type},${o.f.mount},${o.f.yaw},${o.f.lean},${o.f.tilt},${o.pan.toFixed(1)},${o.tilt.toFixed(1)},${o.color}`).join('|'), at = (i: number): [number, number] => [(i % n) * cell, Math.floor(i / n) * cell];
    if (key === this.key) return { image: this.r.domElement, cell, at }; this.key = key; const keep = new Set(list.map(o => o.f.id)); for (const [id, a] of this.all) if (!keep.has(id)) { this.s.remove(a.group); a.lens.dispose(); this.all.delete(id); }
    const w = this.r.domElement; if (w.width !== n * cell || w.height !== rows * cell) this.r.setSize(n * cell, rows * cell, false); this.c.left = 0; this.c.right = n; this.c.top = 0; this.c.bottom = -rows; this.c.updateProjectionMatrix(); const e = this.c.matrixWorld.elements, R = new THREE.Vector3(e[0], e[1], e[2]), U = new THREE.Vector3(e[4], e[5], e[6]);
    list.forEach((o, i) => { const a = this.actor(o.f.id, o.type), y = ITEMS[o.type].light!.y, base = pose(a.body, a.arms, a.head, o.f, o.moving, o.pan, o.tilt, y), k = 0.49 / a.size, mid = new THREE.Vector3(0, (o.f.mount === 'hang' ? 1 : -1) * y * 0.45, 0).applyQuaternion(base).multiplyScalar(k); a.lens.color.set(o.color ?? '#8b979e'); a.group.scale.setScalar(k); a.group.position.copy(R).multiplyScalar((i % n) + 0.5).addScaledVector(U, -Math.floor(i / n) - 0.5).sub(mid); });
    this.r.render(this.s, this.c); return { image: w, cell, at };
  }
}

interface Node { id: string; key: string; kind: 'prop' | 'fixture'; group: THREE.Group; box: THREE.Box3; line: THREE.LineSegments; type: string; params: Record<string, number>; lamp?: { body: THREE.Group; arms: THREE.Group; head: THREE.Group; lens: THREE.MeshBasicMaterial; cone: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; tag: THREE.Sprite; fixture: Fixture; profile?: Profile; landKey?: string; land?: { d: number; n: THREE.Vector3 } | null } }
const SPOTS = 6;
/** Eixos que a ferramenta Puxar altera em cada peça. */
const axisParam = (type: string, axis: 'x' | 'y' | 'z', p: Record<string, number>) => { const own: Record<string, Partial<Record<'x' | 'y' | 'z', string>>> = { passarela: { z: 'len', x: 't' }, rampa: { z: 'len' }, caminhao: { z: 'len' } }; const k = own[type]?.[axis] ?? { x: ['w', 'len', 's'], y: ['h'], z: ['d', 't'] }[axis].find(n => n in p); return k && k in p ? k : undefined; };

export class SpaceView {
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private persp = new THREE.PerspectiveCamera(45, 1, 0.1, 400); private ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, -200, 400); private cam: THREE.Camera = this.persp;
  private orbit: OrbitControls; private gizmo: TransformControls; private pivot = new THREE.Object3D(); private nodes = new Map<string, Node>(); private root = new THREE.Group(); private floor = new THREE.Group(); private hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3a342c, 1); private sun = new THREE.DirectionalLight(0xffffff, 1); private spots: THREE.SpotLight[] = [];
  private raf = 0; private dirty = true; private ro: ResizeObserver; private sel: string[] = []; private tool: Tool = 'select'; private opt: Options = { snap: 0.1, ambient: 60, beams: true, ids: true }; private stageKey = ''; private draft: THREE.Group | null = null; private ray = new THREE.Raycaster(); private view: ViewName = '3d'; private project!: Project; private off: (() => void)[] = [];
  private drag: { mode: 'object' | 'pull' | 'draw' | 'aim' | 'tap'; x: number; y: number; id?: string; add?: boolean; moved?: boolean; plane?: THREE.Plane; from?: THREE.Vector3; start?: Map<string, { pos: Vec3; yaw: number }>; rest?: boolean; axis?: THREE.Vector3; param?: string; sign?: number; value?: number; pos?: Vec3; local?: 'x' | 'y' | 'z' } | null = null;
  private turn: { start: Map<string, { pos: Vec3; yaw: number }>; at: THREE.Vector3; yaw: number } | null = null;

  constructor(private el: HTMLElement, private canvas: HTMLCanvasElement, private host: Host, private values: (id: string) => Values, private colorOf: (p: Profile | undefined, v: Values) => string) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.renderer.shadowMap.enabled = true; this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.background = new THREE.Color(0x15191c); this.scene.add(this.root, this.floor, this.hemi, this.sun, this.sun.target, this.pivot);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03; Object.assign(this.sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, far: 90 }); this.sun.position.set(10, 26, 16);
    for (let i = 0; i < SPOTS; i++) { const s = new THREE.SpotLight(0xffffff, 0, 0, 0.2, 0.6, 0); this.spots.push(s); this.scene.add(s, s.target); }
    // O gizmo entra antes da órbita: ao pegar uma seta, ele desliga o giro da câmera a tempo.
    this.gizmo = new TransformControls(this.cam, canvas); this.gizmo.setSize(0.9); this.scene.add(this.gizmo.getHelper());
    this.orbit = new OrbitControls(this.cam, canvas); this.orbit.enableDamping = false; this.orbit.maxPolarAngle = Math.PI * 0.497; this.orbit.minDistance = 1; this.orbit.maxDistance = 120; this.orbit.addEventListener('change', () => this.wake());
    this.gizmo.addEventListener('dragging-changed', e => { this.orbit.enabled = !e.value; if (e.value) { this.host.begin(); this.turn = { start: this.starts(), at: this.pivot.position.clone(), yaw: this.pivot.rotation.y }; } else { this.turn = null; this.host.hint(''); this.place(); } });
    this.gizmo.addEventListener('change', () => this.wake()); this.gizmo.addEventListener('objectChange', () => this.applyGizmo());
    const on = (t: EventTarget, k: string, f: (e: PointerEvent) => void, c = false) => { t.addEventListener(k, f as EventListener, c); this.off.push(() => t.removeEventListener(k, f as EventListener, c)); };
    on(el, 'pointerdown', e => this.down(e), true); on(el, 'pointermove', e => this.moveTo(e)); on(el, 'pointerup', e => this.up(e)); on(el, 'pointercancel', () => this.cancel());
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el); this.resize(); const loop = () => { this.raf = requestAnimationFrame(loop); if (this.dirty) { this.dirty = false; this.lamps(); this.labels(); this.renderer.render(this.scene, this.cam); } }; loop();
  }
  private marks = new THREE.Group();
  /** Alvos: um ponto com haste até o piso. */
  mark(list: { pos: Vec3; color: string; on: boolean }[]) {
    if (!this.marks.parent) this.scene.add(this.marks); for (const o of [...this.marks.children]) { this.marks.remove(o); if (o instanceof THREE.Mesh || o instanceof THREE.Line) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }
    for (const t of list) { const p = toT(t.pos), m = new THREE.Mesh(new THREE.SphereGeometry(t.on ? 0.16 : 0.11, 16, 12), new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: t.on ? 1 : 0.6 })); m.position.copy(p); m.raycast = () => {}; const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, new THREE.Vector3(p.x, 0, p.z)]), new THREE.LineBasicMaterial({ color: t.color, transparent: true, opacity: 0.5 })); l.raycast = () => {}; this.marks.add(m, l); } this.wake();
  }
  wake() { this.dirty = true; }
  dispose() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.off.forEach(f => f()); this.orbit.dispose(); this.gizmo.dispose(); this.renderer.dispose(); }
  private resize() { const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h, false); this.persp.aspect = w / h; this.persp.updateProjectionMatrix(); const H = this.ortho.top; this.ortho.left = (-H * w) / h; this.ortho.right = (H * w) / h; this.ortho.updateProjectionMatrix(); this.wake(); }

  /** Atualiza a cena a partir do projeto, recriando só o que mudou. */
  sync(p: Project, profiles: Profile[], sel: string[], opt: Options) {
    this.project = p; this.sel = sel; this.opt = opt; this.rev++; const seen = new Set<string>();
    const k = JSON.stringify(p.stage); if (k !== this.stageKey) { const first = !this.stageKey; this.stageKey = k; this.drawFloor(); if (first) this.setView('3d'); }
    for (const o of p.props) { seen.add(o.id); const key = JSON.stringify([o.type, o.params, o.color, o.text, o.image?.length, o.image?.slice(-40)]); let n = this.nodes.get(o.id); if (n?.key !== key) { this.drop(o.id); const group = buildProp(o, () => this.wake()); n = this.put(o.id, key, 'prop', group, o.type, paramsOf(o.type, o.params)); } n!.group.position.copy(toT(o.pos)); n!.group.rotation.y = o.yaw * RAD; }
    for (const f of p.fixtures) { seen.add(f.id); const pr = profiles.find(x => x.id === f.profileId), type = shapeOf(pr), key = `${type}|${f.fid}`; let n = this.nodes.get(f.id); if (n?.key !== key) { this.drop(f.id); n = this.lamp(f, type, key); } n!.lamp!.fixture = f; n!.lamp!.profile = pr; n!.group.position.copy(toT(f.pos)); }
    for (const id of [...this.nodes.keys()]) if (!seen.has(id)) this.drop(id);
    const S = new Set(sel); for (const n of this.nodes.values()) n.line.visible = S.has(n.id);
    const a = opt.ambient / 100; this.hemi.intensity = 0.15 + a * 5; this.sun.intensity = a * 3.2; const grid = this.floor.getObjectByName('grid') as THREE.GridHelper | undefined; if (grid) grid.material.opacity = 0.12 + a * 0.88; this.gizmo.setTranslationSnap(opt.snap || null); this.gizmo.setRotationSnap(opt.snap ? 15 * RAD : null); if (!this.gizmo.dragging) this.place(); this.root.updateMatrixWorld(true); this.wake();
  }
  private put(id: string, key: string, kind: Node['kind'], group: THREE.Group, type: string, params: Record<string, number>) { const box = localBox(group), line = outline(box); group.add(line); group.userData.id = id; this.root.add(group); const n: Node = { id, key, kind, group, box, line, type, params }; this.nodes.set(id, n); return n; }
  private drop(id: string) { const n = this.nodes.get(id); if (!n) return; this.root.remove(n.group); n.group.traverse(o => { if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); } }); n.line.geometry.dispose(); this.nodes.delete(id); }
  /** O grupo fica no ponto de onde sai a luz; a base sobe (pendurado) ou desce (piso) a partir dele. */
  private lamp(f: Fixture, type: string, key: string) {
    const it = ITEMS[type] ?? ITEMS.par, geo = geometryOf(it.id, paramsOf(it.id)) as Shapes, group = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), lens = new THREE.MeshBasicMaterial({ color: 0x333638 });
    const arms = chassis(geo, body); if (geo.head) head.add(...meshes(geo.head, undefined, lens));
    const cone = new THREE.Mesh(CONE, beamMat()), disc = new THREE.Mesh(DISC, new THREE.MeshBasicMaterial({ map: glowMap(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), tag = textSprite(String(f.fid), 0.026, '#ffb020', '#1a1200', true); for (const m of [cone, disc]) { m.raycast = () => {}; m.userData.fx = true; } cone.renderOrder = 2; head.add(cone); tag.position.y = f.mount === 'hang' ? -0.45 : 0.75;
    group.add(body, head, tag); this.scene.add(disc); const n = this.put(f.id, key, 'fixture', group, it.id, {}); const r = it.light?.y ?? 0.3; n.box = new THREE.Box3(new THREE.Vector3(-0.24, -r, -0.24), new THREE.Vector3(0.24, r, 0.24)); group.remove(n.line); n.line = outline(n.box); group.add(n.line); n.lamp = { body, arms, head, lens, cone, disc, tag, fixture: f }; group.addEventListener('removed', () => this.scene.remove(disc)); return n;
  }
  /** Onde o facho bate: piso, parede, forro ou outra peça sólida. Só recalcula quando algo muda. */
  private landing(n: Node, pos: THREE.Vector3, dir: THREE.Vector3): { d: number; n: THREE.Vector3 } | null {
    const l = n.lamp!, key = `${this.rev}|${[...pos.toArray(), ...dir.toArray()].map(v => v.toFixed(3))}`; if (l.landKey === key) return l.land ?? null; let best: { d: number; n: THREE.Vector3 } | null = dir.y < -0.02 ? { d: pos.y / -dir.y, n: Y.clone() } : null;
    const h = new THREE.Raycaster(pos, dir, 0.05, 60).intersectObjects([...this.nodes.values()].filter(o => o.kind === 'prop' && SOLID.has(o.type)).map(o => o.group), true).find(q => q.object instanceof THREE.Mesh && q.face);
    if (h && (!best || h.distance < best.d)) { const w = h.face!.normal.clone().transformDirection(h.object.matrixWorld); if (w.dot(dir) > 0) w.negate(); best = { d: h.distance, n: w }; } l.landKey = key; l.land = best; return best;
  }
  private rev = 0;
  private lamps() {
    const lit: { n: Node; pos: THREE.Vector3; dir: THREE.Vector3; color: THREE.Color; dim: number; half: number }[] = [];
    for (const n of this.nodes.values()) {
      if (!n.lamp) continue; const { body, arms, head, lens, cone, disc, tag, fixture: f, profile: pr } = n.lamp, L = ITEMS[n.type].light!, v = this.values(f.id), hang = f.mount === 'hang', q = follow(f.id, v), base = pose(body, arms, head, f, !!channelOf(pr, 'PAN'), q.pan, q.tilt, L.y); if (q.busy) this.dirty = true; n.line.quaternion.copy(base); tag.position.set(0, hang ? -0.45 : 0.75, 0); tag.visible = this.opt.ids;
      const dim = v.DIM ?? (this.opt.beams ? 55 : v.PAN === undefined ? 0 : 35), color = new THREE.Color(this.colorOf(pr, v)); if (L.color && color.getHex() === 0xffffff) color.set(L.color); const on = dim > 0.5; lens.color.copy(on ? color : new THREE.Color(0x333638)); cone.visible = disc.visible = on; if (!on) continue;
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(head.quaternion), pos = n.group.position, half = L.angle * (v.ZOOM === undefined ? 1 : 0.4 + (v.ZOOM / 100) * 1.2) * RAD, hit = this.landing(n, pos, dir), reach = hit?.d ?? Infinity, len = Math.max(0.2, Math.min(reach, L.len)), r = Math.tan(half) * len;
      cone.scale.set(r, len, r); cone.material.uniforms.color.value.copy(color); cone.material.uniforms.power.value = (dim / 100) * (L.kind === 'beam' ? 0.75 : L.kind === 'laser' ? 0.5 : 0.32);
      disc.visible = reach <= L.len * 1.4; if (disc.visible && hit) { const q = Math.tan(half) * reach * 1.25, k = Math.max(0.25, -dir.dot(hit.n)), z = dir.clone().addScaledVector(hit.n, -dir.dot(hit.n)); if (z.lengthSq() < 1e-6) z.set(1, 0, 0).cross(hit.n).lengthSq() > 1e-3 ? z.set(1, 0, 0).cross(hit.n) : z.set(0, 0, 1); z.normalize(); disc.position.copy(pos).addScaledVector(dir, reach).addScaledVector(hit.n, 0.02); disc.scale.set(q, 1, q / k); disc.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hit.n.clone().cross(z), hit.n, z)); disc.material.color.copy(color).multiplyScalar(dim / 130); }
      lit.push({ n, pos, dir, color, dim, half });
    }
    lit.sort((a, b) => b.dim - a.dim); this.spots.forEach((s, i) => { const l = lit[Math.floor((i * lit.length) / SPOTS)]; if (!l || (lit.length < SPOTS && i >= lit.length)) { s.intensity = 0; return; } const q = lit.length < SPOTS ? lit[i] : l; s.position.copy(q.pos); s.target.position.copy(q.pos).add(q.dir); s.color.copy(q.color); s.angle = Math.min(1.2, q.half * 1.3); s.intensity = (q.dim / 100) * 2.4; });
  }
  /** Rótulos com o mesmo tamanho na tela em qualquer vista. */
  private labels() { const k = this.cam === this.ortho ? (2.4 * this.ortho.top) / this.ortho.zoom : 1; this.root.traverse(o => { const q = o.userData.px; if (q) o.scale.set(q.w * k, q.h * k, 1); }); }
  private drawFloor() {
    this.floor.clear(); const { width: w, depth: d } = this.project.stage, ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a5257, roughness: 0.95 })); ground.position.y = -0.012; ground.receiveShadow = true; ground.raycast = () => {};
    const grid = new THREE.GridHelper(60, 60, 0x77848c, 0x59646b); grid.name = 'grid'; grid.material.transparent = true; grid.position.y = -0.004; grid.raycast = () => {}; const pts = [[-w / 2, 0], [w / 2, 0], [w / 2, -d], [-w / 2, -d]].map(([x, z]) => new THREE.Vector3(x, 0.01, z)), area = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x38c6d9 })); area.raycast = () => {};
    const { ratio, map } = textTexture('Plateia', '#8fdce8'), t = new THREE.Mesh(new THREE.PlaneGeometry(0.6 * ratio, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true })); t.position.set(0, 0.012, 0.6); t.raycast = () => {}; this.floor.add(ground, grid, area, t);
  }
  /** Troca a vista. Planta, frente e lado são ortogonais, sem perspectiva. */
  setView(v: ViewName) {
    this.view = v; const { width: w, depth: d, height: h } = this.project.stage, ortho = v !== '3d'; this.cam = ortho ? this.ortho : this.persp; this.orbit.object = this.cam as THREE.PerspectiveCamera; this.gizmo.camera = this.cam; this.orbit.enableRotate = !ortho; this.orbit.minPolarAngle = 0; const c = new THREE.Vector3(0, v === 'top' ? 0 : h * 0.4, v === 'top' ? 1.5 - d / 2 : -d / 2);
    if (!ortho) { const far = Math.max(1, 1.4 / (this.el.clientWidth / Math.max(1, this.el.clientHeight))); this.persp.position.set(w * 0.45 * far, h * 1.05 * far, Math.max(w, d) * 1.05 * far); } else { const asp = this.el.clientWidth / Math.max(1, this.el.clientHeight), H = Math.max(v === 'top' ? d * 0.85 : h * 0.85, ((v === 'side' ? d : w) * 0.62) / asp); this.ortho.top = H; this.ortho.bottom = -H; this.ortho.zoom = 1; this.ortho.position.copy(c).add(v === 'top' ? new THREE.Vector3(0, 60, 0.001) : v === 'front' ? new THREE.Vector3(0, 0, 60) : new THREE.Vector3(60, 0, 0)); }
    this.orbit.mouseButtons.LEFT = ortho ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE; this.orbit.touches.ONE = ortho ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE; this.orbit.target.copy(c); this.resize(); this.orbit.update(); this.wake();
  }
  /** Enquadra a seleção ou tudo. */
  fit() {
    const b = new THREE.Box3(); for (const n of this.nodes.values()) if (!this.sel.length || this.sel.includes(n.id)) { n.group.updateMatrixWorld(true); b.union(n.box.clone().applyMatrix4(n.group.matrixWorld)); } if (b.isEmpty()) return this.setView(this.view); const c = b.getCenter(new THREE.Vector3()), r = Math.max(1.6, b.getSize(new THREE.Vector3()).length() / 2);
    if (this.view === '3d') { const dir = this.persp.position.clone().sub(this.orbit.target).normalize(); this.persp.position.copy(c).addScaledVector(dir, r * 3.2); } else { const o = this.ortho.position.clone().sub(this.orbit.target); this.ortho.zoom = this.ortho.top / (r * 1.15); this.ortho.position.copy(c).add(o); this.ortho.updateProjectionMatrix(); } this.orbit.target.copy(c); this.orbit.update(); this.wake();
  }
  setTool(t: Tool) { this.cancel(); this.tool = t; this.place(); this.canvas.style.cursor = { select: 'default', view: 'grab', aim: 'crosshair', move: 'move', rotate: 'default', pull: 'ns-resize', block: 'crosshair', wall: 'crosshair', measure: 'crosshair' }[t]; }
  /** Ponto do chão no centro da vista, onde entram as peças novas. */
  center(): Vec3 { const t = this.orbit.target; return { x: this.grid(t.x), y: this.grid(-t.z), z: 0 }; }
  /** Pontos de fixação da peça, em metros do palco. */
  mounts(id: string): [Vec3, Vec3][] { const n = this.nodes.get(id), m = n?.kind === 'prop' ? ITEMS[n.type]?.mounts?.(n.params) : undefined; if (!n || !m) return []; n.group.updateMatrixWorld(true); return m.map(([a, b]) => [a, b].map(q => toP(new THREE.Vector3(...(q as [number, number, number])).applyMatrix4(n.group.matrixWorld))) as [Vec3, Vec3]); }
  /** Posição na tela, para testes e rótulos. */
  screenOf(id: string) { const n = this.nodes.get(id); if (!n) return null; n.group.updateMatrixWorld(true); const v = n.box.getCenter(new THREE.Vector3()).applyMatrix4(n.group.matrixWorld).project(this.cam), b = this.canvas.getBoundingClientRect(); return { x: b.left + ((v.x + 1) / 2) * b.width, y: b.top + ((1 - v.y) / 2) * b.height }; }
  groundAt(p: Vec3) { const v = toT(p).project(this.cam), b = this.canvas.getBoundingClientRect(); return { x: b.left + ((v.x + 1) / 2) * b.width, y: b.top + ((1 - v.y) / 2) * b.height }; }

  private grid(v: number) { const s = this.opt.snap; return s ? r2(Math.round(v / s) * s) : r2(v); }
  private starts() { const m = new Map<string, { pos: Vec3; yaw: number }>(), S = new Set(this.sel); for (const o of [...this.project.props, ...this.project.fixtures]) if (S.has(o.id)) m.set(o.id, { pos: o.pos, yaw: o.yaw }); return m; }
  private place() { if (!this.project) return; const s = this.starts(), on = s.size && (this.tool === 'move' || this.tool === 'rotate'); if (!on) { this.gizmo.detach(); this.wake(); return; } const c = new THREE.Vector3(); for (const v of s.values()) c.add(toT(v.pos)); this.pivot.position.copy(c.divideScalar(s.size)); this.pivot.rotation.set(0, s.size === 1 ? [...s.values()][0].yaw * RAD : 0, 0); const rot = this.tool === 'rotate'; this.gizmo.setMode(rot ? 'rotate' : 'translate'); this.gizmo.showX = this.gizmo.showZ = !rot; this.gizmo.showY = true; this.gizmo.attach(this.pivot); this.wake(); }
  private applyGizmo() {
    const t = this.turn; if (!t) return; const d = this.pivot.position.clone().sub(t.at), yaw = this.pivot.rotation.y - t.yaw, out = new Map<string, { pos: Vec3; yaw?: number }>();
    for (const [id, s] of t.start) { const v = toT(s.pos); if (this.tool === 'rotate') { v.sub(t.at).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(t.at); let y = s.yaw + yaw / RAD; y = ((y + 540) % 360) - 180; out.set(id, { pos: toP(v), yaw: r2(y) }); } else out.set(id, { pos: toP(v.add(d)) }); }
    this.host.hint(this.tool === 'rotate' ? `${Math.round(yaw / RAD)}°` : `X ${d.x.toFixed(2)}  Y ${(-d.z).toFixed(2)}  Altura ${d.y.toFixed(2)} m`); this.host.move(out);
  }
  private aimRay(e: PointerEvent) { const b = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.cam); return this.ray; }
  private hit(e: PointerEvent) { for (const h of this.aimRay(e).intersectObjects(this.root.children, true)) { let o: THREE.Object3D | null = h.object; if (!(o instanceof THREE.Mesh)) continue; while (o && !o.userData.id) o = o.parent; if (o) return { ...h, id: o.userData.id as string }; } return null; }
  private onPlane(e: PointerEvent, p: THREE.Plane) { return this.aimRay(e).ray.intersectPlane(p, new THREE.Vector3()); }
  /** Altura do piso, palco ou mesa sob o ponto, ignorando as peças que estão sendo movidas. */
  private levelAt(x: number, y: number, skip: Set<string>) { const r = new THREE.Raycaster(new THREE.Vector3(x, 80, -y), new THREE.Vector3(0, -1, 0)), g = [...this.nodes.values()].filter(n => n.kind === 'prop' && ITEMS[n.type]?.surface && !skip.has(n.id)).map(n => n.group); const h = r.intersectObjects(g, true).find(q => q.object instanceof THREE.Mesh); return h ? r2(h.point.y) : 0; }
  private baseOf(id: string) { const n = this.nodes.get(id); return n?.lamp && n.lamp.fixture.mount === 'floor' ? ITEMS[n.type].light!.y : 0; }

  private down(e: PointerEvent) {
    if (e.button !== 0 || e.target !== this.canvas || this.drag) return; const at = { x: e.clientX, y: e.clientY };
    if (this.tool === 'move' || this.tool === 'rotate' || this.tool === 'view') { this.drag = { mode: 'tap', ...at, add: e.ctrlKey || e.shiftKey }; return; }
    if (this.tool === 'aim') { const h = this.hit(e); if (h && this.nodes.get(h.id)?.lamp) { this.host.pick(h.id, e.ctrlKey || e.shiftKey); return; } if (!this.host.free?.() && !this.sel.some(i => this.nodes.get(i)?.lamp)) { this.host.hint('Toque primeiro nos aparelhos que vão mirar.'); return; } this.hold(e); this.drag = { mode: 'aim', ...at }; this.aimAt(e, 'down'); return; }
    if (['block', 'wall', 'measure'].includes(this.tool)) { const f = this.onPlane(e, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)); if (!f || (this.view !== '3d' && this.view !== 'top')) { this.host.hint('Desenhe na vista 3D ou na Planta.'); return; } this.hold(e); f.set(this.grid(f.x), 0, this.grid(f.z)); this.drag = { mode: 'draw', ...at, from: f }; return; }
    const h = this.hit(e); if (!h) { this.drag = { mode: 'tap', ...at, add: e.ctrlKey || e.shiftKey }; return; }
    if (this.tool === 'pull') { this.startPull(e, h, at); return; }
    this.hold(e); const add = e.ctrlKey || e.shiftKey, was = this.sel.includes(h.id); if (!was || add) this.host.pick(h.id, add);
    const n = this.view === 'front' ? new THREE.Vector3(0, 0, 1) : this.view === 'side' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); this.drag = { mode: 'object', ...at, id: h.id, add, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, h.point), from: h.point.clone() };
  }
  /** Ponto do piso ou da peça sólida sob o ponteiro. */
  private aimAt(e: PointerEvent, phase: 'down' | 'move') {
    const r = this.aimRay(e), h = r.intersectObjects([...this.nodes.values()].filter(o => o.kind === 'prop' && SOLID.has(o.type)).map(o => o.group), true).find(q => q.object instanceof THREE.Mesh), f = r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()), t = h && (!f || h.distance < f.distanceTo(r.ray.origin)) ? h.point : f;
    if (!t || t.length() > 80) { this.host.hint('Aponte para o piso, uma parede ou outra peça.'); return; } const p = toP(t); this.host.hint(`Mira  X ${p.x.toFixed(2)}  Y ${p.y.toFixed(2)}  Altura ${p.z.toFixed(2)} m`); this.host.aim(p, phase);
  }
  private hold(e: PointerEvent) { this.orbit.enabled = false; this.el.setPointerCapture(e.pointerId); }
  private startPull(e: PointerEvent, h: { id: string; face?: THREE.Face | null; object: THREE.Object3D; point: THREE.Vector3 }, at: { x: number; y: number }) {
    const n = this.nodes.get(h.id)!; this.host.pick(h.id, false); this.drag = { mode: 'tap', ...at, id: h.id }; if (n.kind !== 'prop') { this.host.hint('Aparelhos têm tamanho fixo. Puxe peças do ambiente.'); return; }
    // A face mais próxima do ponto tocado decide a direção, mesmo em peças vazadas como treliças.
    const p = n.group.worldToLocal(h.point.clone()), b = n.box, face = h.face?.normal.clone().transformDirection(h.object.matrixWorld).transformDirection(n.group.matrixWorld.clone().invert()), c = (['x', 'y', 'z'] as const).flatMap(k => [{ k, s: 1, d: b.max[k] - p[k] }, { k, s: -1, d: p[k] - b.min[k] }]).filter(q => !(q.k === 'y' && q.s < 0) && axisParam(n.type, q.k, n.params)).map(q => ({ ...q, d: q.d - (face ? Math.max(0, face[q.k] * q.s) * 0.4 : 0) })).sort((q, w) => q.d - w.d)[0];
    if (!c) { this.host.hint('Esta peça tem tamanho fixo.'); return; } this.hold(e); this.host.begin(); const param = axisParam(n.type, c.k, n.params)!, axis = new THREE.Vector3(c.k === 'x' ? c.s : 0, c.k === 'y' ? 1 : 0, c.k === 'z' ? c.s : 0).transformDirection(n.group.matrixWorld), o = this.project.props.find(q => q.id === h.id)!; this.drag = { mode: 'pull', ...at, id: h.id, axis, from: h.point.clone(), param, value: n.params[param], pos: o.pos, local: c.k };
  }
  /** Quanto o ponteiro andou ao longo de um eixo no espaço. */
  private along(e: PointerEvent, from: THREE.Vector3, axis: THREE.Vector3) { const r = this.aimRay(e).ray, w = from.clone().sub(r.origin), b = axis.dot(r.direction), k = 1 - b * b; return k < 1e-4 ? 0 : (b * r.direction.dot(w) - axis.dot(w)) / k; }
  private moveTo(e: PointerEvent) {
    const d = this.drag; if (!d) return; if (d.mode === 'aim') { this.aimAt(e, 'move'); return; } if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return; const first = !d.moved; d.moved = true; if (d.mode === 'tap') return;
    if (d.mode === 'pull') { const it = ITEMS[this.nodes.get(d.id!)!.type].params[d.param!], step = it.step && it.step < 0.5 ? it.step : this.opt.snap || 0.01, raw = d.value! + this.along(e, d.from!, d.axis!), v = r2(Math.min(it.max ?? 100, Math.max(it.min ?? 0.05, Math.round(raw / step) * step))), o = this.project.props.find(q => q.id === d.id)!; const pos = d.local === 'y' ? o.pos : toP(toT(d.pos!).addScaledVector(d.axis!, (v - d.value!) / 2)); this.host.hint(`${it.label}: ${v.toFixed(2).replace('.', ',')} m`); this.host.resize(d.id!, { ...o.params, [d.param!]: v }, pos); return; }
    if (d.mode === 'draw') { const q = this.onPlane(e, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)); if (!q) return; q.set(this.grid(q.x), 0, this.grid(q.z)); this.sketch(d.from!, q); return; }
    if (first) { if (!this.sel.includes(d.id!)) { this.cancel(); return; } this.host.begin(); d.start = this.starts(); const s = d.start.get(d.id!)!; d.rest = Math.abs(s.pos.z - this.baseOf(d.id!) - this.levelAt(s.pos.x, s.pos.y, new Set(d.start.keys()))) < 0.06; }
    const q = this.onPlane(e, d.plane!), s = d.start!.get(d.id!)!; if (!q) return; const g = q.sub(d.from!), out = new Map<string, { pos: Vec3 }>(), flat = this.view === '3d' || this.view === 'top', main: Vec3 = { x: this.view === 'side' ? s.pos.x : this.grid(s.pos.x + g.x), y: this.view === 'front' ? s.pos.y : this.grid(s.pos.y - g.z), z: flat ? s.pos.z : Math.max(0, this.grid(s.pos.z + g.y)) }; let note = '';
    const node = this.nodes.get(d.id!)!; if (flat && d.start!.size === 1) { if (node.lamp?.fixture.mount === 'hang') { const m = this.nearMount(main); if (m) { main.x = r2(m.x); main.y = r2(m.y); main.z = r2(m.z - ITEMS[node.type].light!.y); note = '  Preso na estrutura'; } } else if (d.rest && node.lamp?.fixture.mount !== 'wall') main.z = r2(this.levelAt(main.x, main.y, new Set([d.id!])) + this.baseOf(d.id!)); }
    for (const [id, o] of d.start!) out.set(id, { pos: { x: r2(o.pos.x + main.x - s.pos.x), y: r2(o.pos.y + main.y - s.pos.y), z: r2(Math.max(0, o.pos.z + main.z - s.pos.z)) } }); this.host.hint(`X ${main.x.toFixed(2)}  Y ${main.y.toFixed(2)}  Altura ${main.z.toFixed(2)} m${note}`); this.host.move(out);
  }
  private nearMount(p: Vec3): Vec3 | null { let best: Vec3 | null = null, dist = 0.6; for (const n of this.nodes.values()) for (const [a, b] of this.mounts(n.id)) { if (Math.max(a.z, b.z) < 1) continue; const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0, q = { x: a.x + dx * t, y: a.y + dy * t, z: a.z + (b.z - a.z) * t }, k = Math.hypot(q.x - p.x, q.y - p.y); if (k < dist) { dist = k; best = q; } } return best; }
  private shapeFrom(a: THREE.Vector3, b: THREE.Vector3): { type: string; pos: Vec3; yaw: number; params: Record<string, number> } | null {
    const c = a.clone().add(b).multiplyScalar(0.5), dx = b.x - a.x, dz = b.z - a.z, len = r2(Math.hypot(dx, dz)); if (this.tool === 'block') { const w = r2(Math.abs(dx)), dd = r2(Math.abs(dz)); return w < 0.05 || dd < 0.05 ? null : { type: 'bloco', pos: toP(c), yaw: 0, params: paramsOf('bloco', { ...paramsOf('bloco'), w, d: dd, h: 0.1 }) }; }
    if (len < 0.1) return null; const yaw = r2(-Math.atan2(dz, dx) / RAD); return this.tool === 'wall' ? { type: 'parede', pos: toP(c), yaw, params: paramsOf('parede', { ...paramsOf('parede'), w: len }) } : { type: 'cota', pos: toP(c), yaw, params: { len } };
  }
  private sketch(a: THREE.Vector3, b: THREE.Vector3) { this.clearDraft(); const s = this.shapeFrom(a, b); if (!s) return; this.draft = buildProp({ ...s, color: s.type === 'cota' ? undefined : '#ffb020' }, () => this.wake()); this.draft.position.copy(toT(s.pos)); this.draft.rotation.y = s.yaw * RAD; this.scene.add(this.draft); const f = (n: number) => n.toFixed(2).replace('.', ','); this.host.hint(s.type === 'bloco' ? `${f(s.params.w)} x ${f(s.params.d)} m` : `${f(s.params.w ?? s.params.len)} m`); this.wake(); }
  private clearDraft() { if (this.draft) { this.scene.remove(this.draft); this.draft = null; this.wake(); } }
  private up(e: PointerEvent) {
    const d = this.drag; if (!d) return; this.drag = null; this.orbit.enabled = true; const moved = d.moved;
    if (d.mode === 'tap') { if (!moved && !this.gizmo.dragging && d.id === undefined) { const h = this.hit(e); if (h || !d.add) this.host.pick(h?.id ?? null, !!d.add); } return; }
    if (d.mode === 'draw') { const q = this.onPlane(e, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)); this.clearDraft(); this.host.hint(''); if (q && moved) { q.set(this.grid(q.x), 0, this.grid(q.z)); const s = this.shapeFrom(d.from!, q); if (s) this.host.create(s.type, s.pos, s.yaw, s.params); } return; }
    this.host.hint('');
  }
  cancel() { this.drag = null; this.orbit.enabled = true; this.clearDraft(); this.host.hint(''); }
}

/** Miniaturas da biblioteca, desenhadas uma vez a partir do próprio modelo 3D. */
const thumbs = new Map<string, string>(); let studio: { r: THREE.WebGLRenderer; s: THREE.Scene; c: THREE.PerspectiveCamera } | undefined;
export function thumb(type: string, k = 1): string {
  const key = `${type}|${k}`, old = thumbs.get(key); if (old !== undefined) return old; if (!ITEMS[type]) return '';
  try {
    if (!studio) { const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), s = new THREE.Scene(), k = new THREE.DirectionalLight(0xffffff, 3); r.setSize(132, 104, false); k.position.set(2, 3, 4); s.add(new THREE.HemisphereLight(0xffffff, 0xaab4be, 5), k); studio = { r, s, c: new THREE.PerspectiveCamera(30, 132 / 104, 0.01, 500) }; }
    const it = ITEMS[type], g = buildProp({ type, params: paramsOf(type) }, () => {}); if (it.light) { const h = new THREE.Group(), geo = geometryOf(type, paramsOf(type)) as { head: Part[] | null }; if (geo.head) h.add(...meshes(geo.head)); h.position.y = it.light.y; h.rotation.x = 1; g.add(h); }
    studio.r.setSize(132 * k, 104 * k, false); studio.s.add(g); const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2; studio.c.position.copy(c).add(new THREE.Vector3(0.62, 0.42, 1).normalize().multiplyScalar(r * 3.6)); studio.c.lookAt(c); studio.r.render(studio.s, studio.c); studio.s.remove(g); const u = studio.r.domElement.toDataURL('image/png'); thumbs.set(key, u); return u;
  } catch { thumbs.set(key, ''); return ''; }
}

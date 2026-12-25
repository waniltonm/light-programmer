// @ts-nocheck
/** Catálogo 3D portado do PalcoLab (projeto próprio). Peças em metros, com a frente em +Z e a base em Y = 0.
 * Cada peça: params (medidas), build (corpo), head (cabeça que mira), light (dados do facho), mounts (onde pendurar), surface (dá para pôr coisas em cima). */
/* As variáveis abaixo são preenchidas neste mesmo arquivo. */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mat = (i, e) => ({ cls: i, color: e }),
  UP = new Vector3(0, 1, 0),
  Builder = class {
    constructor() {
      ((this.parts = new Map()), (this.stack = [new Matrix4()]), (this.head = null));
    }
    add(e, t) {
      let n = t.index ? t.toNonIndexed() : t;
      for (let o of Object.keys(n.attributes)) ['position', 'normal', 'uv'].includes(o) || n.deleteAttribute(o);
      let s = n.attributes.position.count;
      (n.attributes.uv || n.setAttribute('uv', new BufferAttribute(new Float32Array(s * 2), 2)), n.applyMatrix4(this.stack[this.stack.length - 1]));
      let r = new Color(e.color),
        a = new Float32Array(s * 3);
      for (let o = 0; o < s; o++) ((a[o * 3] = r.r), (a[o * 3 + 1] = r.g), (a[o * 3 + 2] = r.b));
      return (
        n.setAttribute('color', new BufferAttribute(a, 3)),
        this.parts.has(e.cls) || this.parts.set(e.cls, []),
        this.parts.get(e.cls).push(n),
        this
      );
    }
    at(e, t, n, s, r, a = 0, o = 0, l = 1) {
      let c = new Matrix4().compose(new Vector3(e, t, n), new Quaternion().setFromEuler(new Euler(a, s, o)), new Vector3(l, l, l));
      return (this.stack.push(this.stack[this.stack.length - 1].clone().multiply(c)), r(this), this.stack.pop(), this);
    }
    _place(e, t, n, s, r) {
      return (r && e.applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(r[0] || 0, r[1] || 0, r[2] || 0))), e.translate(t, n, s), e);
    }
    box(e, t, n, s, r = 0, a = 0, o = 0, l) {
      return this.add(e, this._place(new BoxGeometry(t, n, s), r, a + n / 2, o, l));
    }
    cyl(e, t, n, s, r = 0, a = 0, o = 0, l, c = 16) {
      return this.add(e, this._place(new CylinderGeometry(t, n, s, c), r, a + s / 2, o, l));
    }
    sph(e, t, n = 0, s = 0, r = 0, a = 1, o = 1, l = 1, c = 12) {
      let h = new SphereGeometry(t, c, Math.max(6, (c * 0.7) | 0));
      return (h.scale(a, o, l), this.add(e, this._place(h, n, s, r)));
    }
    torus(e, t, n, s, r, a, o, l = Math.PI * 2, c = 24) {
      return this.add(e, this._place(new TorusGeometry(t, n, 6, c, l), s, r, a, o));
    }
    bar(e, t, n, s = 0.02, r = 6, a = !0) {
      let o = new Vector3(...t),
        l = new Vector3(...n).sub(o),
        c = l.length();
      if (c < 1e-5) return this;
      let h = new CylinderGeometry(s, s, c, r, 1, a);
      h.applyQuaternion(new Quaternion().setFromUnitVectors(UP, l.clone().normalize()));
      let u = o.addScaledVector(l, 0.5);
      return (h.translate(u.x, u.y, u.z), this.add(e, h));
    }
    quad(e, t, n, s, r) {
      return this.tris(e, [t, n, s, t, s, r], [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
    }
    tris(e, t, n) {
      let s = new BufferGeometry();
      return (
        s.setAttribute('position', new BufferAttribute(new Float32Array(t.flat()), 3)),
        n && s.setAttribute('uv', new BufferAttribute(new Float32Array(n), 2)),
        s.computeVertexNormals(),
        this.add(e, s)
      );
    }
    lathe(e, t, n = 0, s = 0, r = 0, a = 20) {
      let o = new LatheGeometry(
        t.map((l) => new Vector2(l[0], l[1])),
        a,
      );
      return (o.translate(n, s, r), this.add(e, o));
    }
    extrude(e, t, n, s = 0, r = 0, a = 0, o) {
      let l = new ExtrudeGeometry(new Shape(t.map((c) => new Vector2(c[0], c[1]))), { depth: n, bevelEnabled: !1 });
      return (l.translate(0, 0, -n / 2), this.add(e, this._place(l, s, r, a, o)));
    }
    truss(e, t, n = 0.3, s = mat('metal*', 12830925)) {
      let r = new Vector3(...e),
        a = new Vector3(...t).sub(r),
        o = a.length();
      a.normalize();
      let l = Math.abs(a.y) > 0.95 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(UP, a).normalize(),
        c = new Vector3().crossVectors(a, l).normalize(),
        h = n / 2 - 0.02,
        u = Math.max(0.012, n * 0.075),
        d = (p, x) => {
          let [m, g] = [
            [1, 1],
            [-1, 1],
            [-1, -1],
            [1, -1],
          ][x % 4];
          return r
            .clone()
            .addScaledVector(a, p)
            .addScaledVector(l, m * h)
            .addScaledVector(c, g * h)
            .toArray();
        };
      for (let p = 0; p < 4; p++) this.bar(s, d(0, p), d(o, p), u, 6);
      let f = Math.max(1, Math.round(o / (n * 1.25)));
      for (let p = 0; p < f; p++)
        for (let x = 0; x < 4; x++) {
          let m = (o * p) / f,
            g = (o * (p + 1)) / f,
            y = (p + x) % 2;
          this.bar(s, d(m, x + y), d(g, x + 1 - y), u * 0.5, 4);
        }
      for (let p of [0, o]) for (let x = 0; x < 4; x++) this.bar(s, d(p, x), d(p, x + 1), u * 0.7, 5);
      return this;
    }
    finish() {
      let e = [];
      for (let [t, n] of this.parts) {
        let s = n.length > 1 ? mergeGeometries(n, !1) : n[0];
        (s.computeBoundingBox(), s.computeBoundingSphere(), e.push({ cls: t, geometry: s }));
      }
      return e;
    }
  };
function person(i, e = {}) {
  let t = mat('matte', e.skin ?? 12946534),
    n = mat(e.tint ? 'matte*' : 'matte', e.shirt ?? 4157343),
    s = mat('matte', e.pants ?? 2764603),
    r = mat('matte', e.hair ?? 2825236),
    a = e.pose === 'sit',
    o = a ? 0.5 : 0.9;
  for (let l of [-1, 1]) {
    a
      ? (i.bar(s, [l * 0.1, o, 0], [l * 0.11, o, 0.42], 0.075, 7, !1),
        i.bar(s, [l * 0.11, o, 0.42], [l * 0.11, 0.08, 0.44], 0.06, 7, !1),
        i.box(BLACK, 0.1, 0.08, 0.25, l * 0.11, 0, 0.5))
      : e.dress
        ? i.bar(t, [l * 0.07, 0.5, 0], [l * 0.07, 0.03, 0], 0.045, 7, !1)
        : (i.bar(s, [l * 0.09, o, 0], [l * 0.11, 0.07, 0], 0.075, 7, !1), i.box(BLACK, 0.1, 0.08, 0.26, l * 0.11, 0, 0.04));
    let c = e.pose === 'cheer',
      h = e.pose === 'mic' && l === 1,
      u = e.pose === 'play',
      d = c ? [l * 0.33, o + 0.68, 0.05] : h || u ? [l * 0.3, o + 0.25, 0.08] : [l * 0.28, o + 0.22, -0.02],
      f = c
        ? [l * 0.26, o + 0.98, 0.1]
        : h
          ? [0.06, o + 0.58, 0.2]
          : u
            ? [l * 0.12, o + 0.18, 0.28]
            : a
              ? [l * 0.14, o + 0.1, 0.25]
              : [l * 0.29, o - 0.03, 0.05];
    (i.bar(n, [l * 0.2, o + 0.5, 0], d, 0.05, 7, !1),
      i.bar(t, d, f, 0.04, 7, !1),
      i.sph(t, 0.05, ...f, 1, 1, 1, 7),
      h && (i.bar(BLACK, [0.06, o + 0.5, 0.21], [0.03, o + 0.68, 0.17], 0.018, 6, !1), i.sph(STEEL, 0.03, 0.03, o + 0.69, 0.17, 1, 1, 1, 8)));
  }
  (e.dress && i.cyl(n, 0.15, 0.3, 0.55, 0, o - 0.45, 0, null, 12),
    i.cyl(n, 0.21, 0.155, 0.56, 0, o - 0.02, 0, null, 10),
    i.sph(n, 0.2, 0, o + 0.52, 0, 1.05, 0.35, 0.7, 10),
    i.cyl(t, 0.05, 0.055, 0.12, 0, o + 0.54, 0, null, 8),
    i.sph(t, 0.112, 0, o + 0.74, 0.01, 0.92, 1.15, 1, 10),
    i.sph(r, 0.12, 0, o + 0.785, -0.022, 0.97, 1, 1, 10),
    e.long && i.box(r, 0.19, 0.28, 0.07, 0, o + 0.5, -0.09));
}
function chair(i, e = mat('matte*', 15262420), t = mat('fabric', 16052454)) {
  for (let [n, s] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    i.bar(e, [n * 0.18, 0.45, s * 0.18], [n * 0.2, 0, s * 0.2], 0.014, 6);
  (i.box(e, 0.4, 0.025, 0.4, 0, 0.43, 0), i.box(t, 0.38, 0.04, 0.38, 0, 0.455, 0));
  for (let n of [-0.18, 0.18]) i.bar(e, [n, 0.45, -0.18], [n, 0.92, -0.23], 0.014, 6);
  for (let n of [0.62, 0.9]) i.bar(e, [-0.18, n, -0.18 - (n - 0.45) * 0.1], [0.18, n, -0.18 - (n - 0.45) * 0.1], 0.013, 6);
  for (let n = -2; n <= 2; n++) i.bar(e, [n * 0.06, 0.62, -0.2], [n * 0.06, 0.9, -0.226], 0.008, 5);
}
function deck(i, e, t, n, s = {}) {
  let r = s.top || mat('matte*', 3487547),
    a = Math.max(1, Math.round(e / 2)),
    o = Math.max(1, Math.round(t / 1));
  if ((i.box(r, e, 0.05, t, 0, n - 0.05, 0), a * o < 400)) {
    let d = e / a,
      f = t / o;
    for (let p = 1; p < a; p++) i.box(BLACK, 0.008, 0.002, t, -e / 2 + p * d, n, 0);
    for (let p = 1; p < o; p++) i.box(BLACK, e, 0.002, 0.008, 0, n, -t / 2 + p * f);
  }
  let l = Math.max(0, n - 0.15),
    c = Math.min(0.1, n - 0.05);
  for (let d of [-1, 1]) (i.box(STEEL, e, c, 0.04, 0, l, d * (t / 2 - 0.02)), i.box(STEEL, 0.04, c, t, d * (e / 2 - 0.02), l, 0));
  let h = Math.max(1, Math.ceil(e / 2)),
    u = Math.max(1, Math.ceil(t / 2));
  for (let d = 0; d <= h; d++)
    for (let f = 0; f <= u; f++)
      i.box(STEEL, 0.05, Math.max(0.02, n - 0.05), 0.05, -e / 2 + 0.03 + (d * (e - 0.06)) / h, 0, -t / 2 + 0.03 + (f * (t - 0.06)) / u);
  if (s.skirt) {
    i.box(s.skirt, e, n - 0.06, 0.015, 0, 0, t / 2 + 0.005);
    for (let d of [-1, 1]) i.box(s.skirt, 0.015, n - 0.06, t, d * (e / 2 + 0.005), 0, 0);
    i.box(s.skirt, e, n - 0.06, 0.015, 0, 0, -t / 2 - 0.005);
  }
}
function stairs(i, e, t, n = DARK, s = !1) {
  let r = Math.max(1, Math.round(t / 0.18)),
    a = t / r,
    o = 0.28;
  for (let l = 0; l < r; l++) i.box(n, e, 0.04, o + 0.02, 0, (l + 1) * a - 0.04, (r - l - 0.5) * o);
  for (let l of [-1, 1])
    (i.bar(STEEL, [(l * e) / 2, 0.02, r * o], [(l * e) / 2, t - 0.05, 0], 0.03, 6, !1),
      i.bar(STEEL, [(l * e) / 2, 0, 0.05], [(l * e) / 2, t - 0.05, 0.05], 0.025, 6, !1),
      s &&
        (i.bar(ALU, [(l * e) / 2, 0.95, r * o], [(l * e) / 2, t + 0.95, 0], 0.022, 7, !1),
        i.bar(ALU, [(l * e) / 2, 0, r * o], [(l * e) / 2, 0.95, r * o], 0.022, 7, !1),
        i.bar(ALU, [(l * e) / 2, t, 0], [(l * e) / 2, t + 0.95, 0], 0.022, 7, !1)));
}
function railing(i, e, t = 1, n = ALU) {
  let s = Math.max(1, Math.round(e / 1.5));
  for (let r = 0; r <= s; r++) i.bar(n, [-e / 2 + (r * e) / s, 0, 0], [-e / 2 + (r * e) / s, t, 0], 0.022, 7, !1);
  for (let r of [t, t * 0.66, t * 0.33]) i.bar(n, [-e / 2, r, 0], [e / 2, r, 0], r === t ? 0.024 : 0.014, 7, !1);
}
function trussBase(i, e, t, n) {
  i.box(STEEL, n * 2.6, 0.04, n * 2.6, e, 0, t);
  for (let [s, r] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ])
    i.bar(STEEL, [e + s * n * 1.25, 0.04, t + r * n * 1.25], [e + s * n * 0.4, n * 1.4, t + r * n * 0.4], 0.018, 5);
}
function curtain(i, e, t, n, s = 0, r = 0) {
  let a = Math.max(8, Math.round(t * 10)),
    o = (l) => [-t / 2 + (t * l) / a, r + Math.sin(l * 1.45) * 0.05];
  for (let l = 0; l < a; l++) {
    let [c, h] = o(l),
      [u, d] = o(l + 1);
    i.quad(e, [c, s, h * 1.2], [u, s, d * 1.2], [u, s + n, d], [c, s + n, h]);
  }
}
function foliage(i, e, t, n, s, r = 3, a = LEAF, o = LEAF_LIGHT) {
  let l = seeded(r);
  for (let c = 0; c < 9; c++)
    i.sph(c % 3 ? a : o, s * (0.42 + l() * 0.25), e + (l() - 0.5) * s * 1.2, t + (l() - 0.4) * s * 1.1, n + (l() - 0.5) * s * 1.2, 1, 0.9, 1, 7);
}
/** part: 'foot' desenha só a base, que fica presa; 'arms' só o garfo, que gira com o Pan. */
function yokeBase(i, e, t, n = [0.34, 0.12, 0.28], part = '') {
  if (part !== 'arms') (i.box(BLACK, ...n), i.cyl(DARK, 0.1, 0.12, 0.04, 0, n[1], 0));
  if (part === 'foot') return;
  for (let s of [-1, 1]) i.box(BLACK, 0.045, t, 0.13, (s * e) / 2, n[1] + 0.03, 0);
  i.box(BLACK, e, 0.05, 0.13, 0, n[1] + 0.03, 0);
}
function bracket(i, e, t) {
  i.box(BLACK, 0.1, 0.04, 0.1);
  for (let n of [-1, 1]) i.box(BLACK, 0.012, t, 0.04, (n * e) / 2, 0.03, 0);
  i.box(BLACK, e, 0.012, 0.04, 0, 0.03, 0);
}
function defaults(i) {
  let e = {};
  for (let [t, n] of Object.entries(ITEMS[i].params)) e[t] = n.def;
  return e;
}
function cleanParams(i, e = {}) {
  let t = {};
  for (let [n, s] of Object.entries(ITEMS[i].params)) {
    let r = Number(e[n]);
    (Number.isFinite(r) || (r = s.def),
      s.options
        ? (r = s.options.some((a) => a[0] === r) ? r : s.def)
        : ((r = Math.min(s.max, Math.max(s.min, r))), s.step === 1 && s.unit === '' && (r = Math.round(r))),
      (t[n] = r));
  }
  return t;
}
function geometryOf(i, e) {
  let t = i + JSON.stringify(e),
    n = cache.get(t);
  if (!n) {
    let s = ITEMS[i],
      r = new Builder();
    if ((s.build(r, e), (n = { body: r.finish(), head: null }), s.head)) {
      let a = new Builder();
      (s.head(a, e), (n.head = a.finish()));
    }
    for (let k of ['foot', 'arms'])
      if (s[k]) {
        let a = new Builder();
        (s[k](a, e), (n[k] = a.finish()));
      }
    (cache.size > 400 && cache.delete(cache.keys().next().value), cache.set(t, n));
  }
  return n;
}
function summary(i) {
  let e = i.params,
    t = ITEMS[i.type];
  if (!t) return '';
  let n = (a) => String(Math.round(a * 100) / 100).replace('.', ',');
  if (i.type === 'plateia') return `${e.cols * e.rows} cadeiras`;
  if (i.type === 'publico') return `${e.n} pessoas`;
  let s = ['w', 's', 'len', 'd', 'h'].filter((a) => t.params[a]).map((a) => n(e[a]));
  return (
    (e.sec ? { 0.15: 'Q15', 0.2: 'Q20', 0.25: 'Q25', 0.3: 'Q30', 0.5: 'Q50' }[e.sec] + ' ' : '') +
    (s.length ? s.join(' × ') + ' m' : t.params.n ? `${e.n} un.` : e.pol ? `${e.pol}"` : e.kva ? `${e.kva} kVA` : '')
  );
}
let PI,
  BLACK,
  DARK,
  GREY,
  WHITE,
  STEEL,
  ALU,
  CHROME,
  WOOD,
  WOOD_DARK,
  LEAF,
  LEAF_LIGHT,
  TRUNK,
  GLASS,
  RUBBER,
  LENS,
  GLOW,
  size,
  count,
  choice,
  TRUSS_SECTION,
  MOUNTING,
  seeded,
  CATEGORIES: any,
  ITEMS,
  item,
  SKINS,
  SHIRTS,
  randomPerson,
  wheel,
  speaker,
  deckParams,
  light,
  machine,
  CLOTH,
  WALL,
  CATALOG: any,
  CATALOG_LIST,
  valueOrFn,
  watts,
  kilos,
  cache;
((PI = Math.PI),
  (BLACK = mat('matte', 1776671)),
  (DARK = mat('matte', 2829617)),
  (GREY = mat('matte', 8225159)),
  (WHITE = mat('matte*', 15855852)),
  (STEEL = mat('metal', 11449530)),
  (ALU = mat('metal*', 12830925)),
  (CHROME = mat('metal', 14869992)),
  (WOOD = mat('matte*', 10120002)),
  (WOOD_DARK = mat('matte', 6242087)),
  (LEAF = mat('matte', 4160059)),
  (LEAF_LIGHT = mat('matte', 6003272)),
  (TRUNK = mat('matte', 7229237)),
  (GLASS = mat('glass', 12572898)),
  (RUBBER = mat('matte', 1447446)),
  (LENS = mat('lens', 16777215)),
  (GLOW = mat('glow', 16767392)),
  (size = (i, e, t, n, s = 0.5, r = 'm') => ({ label: i, def: e, min: t, max: n, step: s, unit: r })),
  (count = (i, e, t, n) => ({ label: i, def: e, min: t, max: n, step: 1, unit: '' })),
  (choice = (i, e, t) => ({ label: i, def: e, options: t })),
  (TRUSS_SECTION = choice('Perfil', 0.3, [
    [0.15, 'Q15'],
    [0.2, 'Q20'],
    [0.25, 'Q25'],
    [0.3, 'Q30'],
    [0.5, 'Q50'],
  ])),
  (MOUNTING = choice('Montagem', 0, [
    [0, 'No chão'],
    [1, 'Pendurado'],
  ])),
  (seeded = (i) => {
    let e = i * 9301 + 49297;
    return () => (e = (e * 16807) % 2147483647) / 2147483647;
  }),
  (CATEGORIES = [
    ['estruturas', 'Estruturas', 'frame'],
    ['palco', 'Palco', 'layers'],
    ['luzes', 'Luzes', 'lightbulb'],
    ['video', 'Vídeo', 'monitor'],
    ['som', 'Som', 'speaker'],
    ['banda', 'Banda e DJ', 'music'],
    ['efeitos', 'Efeitos', 'sparkles'],
    ['mobilia', 'Mobília', 'armchair'],
    ['decoracao', 'Decoração', 'flower-2'],
    ['construcao', 'Construção', 'brick-wall'],
    ['pessoas', 'Pessoas', 'users'],
    ['seguranca', 'Segurança', 'shield'],
    ['veiculos', 'Veículos', 'truck'],
    ['anotacoes', 'Anotações', 'tag'],
  ]),
  (ITEMS = {}),
  (item = (i, e, t, n) => {
    ITEMS[i] = { id: i, cat: e, name: t, params: {}, w: 0, kg: 0, ...n };
  }));
((SKINS = [14921868, 12946534, 10117696, 7029033, 14262394]),
  (SHIRTS = [12142399, 4157343, 14999766, 2764083, 14262332, 5212770, 9067156, 6003632, 13923468]),
  (randomPerson = (i, e) => ({
    pose: e,
    skin: SKINS[(i() * 5) | 0],
    shirt: SHIRTS[(i() * 9) | 0],
    pants: [2501432, 3951203, 4931640, 1842206][(i() * 4) | 0],
    hair: [1905680, 3876118, 8016432, 1315860][(i() * 4) | 0],
    long: i() > 0.55,
  })));
((wheel = (i, e, t, n = 0.32, s = 0.22) => {
  (i.cyl(RUBBER, n, n, s, e, n - s / 2, t, [0, 0, PI / 2], 18),
    i.cyl(CHROME, n * 0.55, n * 0.55, s + 0.02, e, n - s / 2 - 0.01, t, [0, 0, PI / 2], 12));
}),
  (speaker = (i, e, t, n, s = 0, r = 0, a = 0) => {
    (i.box(mat('matte*', 2303015), e, t, n, s, r, a), i.box(mat('metal', 3487547), e * 0.94, t * 0.94, 0.012, s, r + t * 0.03, a + n / 2 + 0.004));
  }));
/* Box truss reto. O lado é a medida nominal do perfil: Q20 tem 20 cm, Q30 tem 30 cm, Q50 tem 50 cm.
 * "trelica" é o nome antigo: continua abrindo projetos salvos, mas saiu da biblioteca. */
for (let [id, name, sec] of [
  ['q20', 'Box truss Q20', 0.2],
  ['q30', 'Box truss Q30', 0.3],
  ['q50', 'Box truss Q50', 0.5],
  ['trelica', 'Treliça', 0.3],
])
  item(id, 'estruturas', name, {
    params: { sec: { ...TRUSS_SECTION, def: sec }, len: size('Comprimento', 3, 0.5, 30, 0.1), ang: size('Subida', 0, 0, 90, 5, '°') },
    kg: (i) => i.len * i.sec * 22,
    tag: 'truss boxtruss treliça q15 q20 q25 q30 q50 trave',
    hidden: id === 'trelica',
    build: (i, e) => {
      let a = (e.ang * PI) / 180,
        x = (Math.cos(a) * e.len) / 2,
        y = e.sec / 2;
      i.truss([-x, e.ang > 85 ? 0 : y, 0], [x, (e.ang > 85 ? 0 : y) + Math.sin(a) * e.len, 0], e.sec);
    },
    mounts: (i) => {
      let a = (i.ang * PI) / 180,
        x = (Math.cos(a) * i.len) / 2;
      return i.ang > 60
        ? []
        : [
            [
              [-x, 0, 0],
              [x, Math.sin(a) * i.len, 0],
            ],
          ];
    },
  });
item('torre', 'estruturas', 'Torre de box truss', {
  params: { sec: TRUSS_SECTION, h: size('Altura', 4, 0.5, 15, 0.1) },
  kg: (i) => 15 + i.h * i.sec * 22,
  tag: 'boxtruss treliça coluna q20 q30 q50',
  build: (i, e) => {
    (trussBase(i, 0, 0, e.sec), i.truss([0, 0.04, 0], [0, e.h, 0], e.sec));
  },
});
item('trave', 'estruturas', 'Trave (portal)', {
  params: { sec: TRUSS_SECTION, w: size('Largura', 6, 1, 30, 0.1), h: size('Altura', 4, 1, 15, 0.1) },
  kg: (i) => 30 + (i.w + 2 * i.h) * i.sec * 22,
  tag: 'boxtruss treliça gol portico q20 q30 q50',
  build: (i, e) => {
    let t = e.w / 2 - e.sec / 2;
    for (let n of [-1, 1]) (trussBase(i, n * t, 0, e.sec), i.truss([n * t, 0.04, 0], [n * t, e.h, 0], e.sec));
    i.truss([-t + e.sec / 2, e.h - e.sec / 2, 0], [t - e.sec / 2, e.h - e.sec / 2, 0], e.sec);
  },
  mounts: (i) => [
    [
      [-i.w / 2 + i.sec * 1.5, i.h - i.sec, 0],
      [i.w / 2 - i.sec * 1.5, i.h - i.sec, 0],
    ],
  ],
});
item('grid', 'estruturas', 'Grid de box truss', {
  params: {
    sec: TRUSS_SECTION,
    w: size('Largura', 8, 2, 40, 0.1),
    d: size('Profundidade', 6, 2, 30, 0.1),
    h: size('Altura', 5, 2, 15, 0.1),
    mid: count('Vigas internas', 1, 0, 6),
  },
  kg: (i) => 60 + (i.w * (2 + i.mid) + i.d * 2 + i.h * 4) * i.sec * 22,
  tag: 'boxtruss treliça ground support q20 q30 q50',
  build: (i, e) => {
    let t = e.w / 2 - e.sec / 2,
      n = e.d / 2 - e.sec / 2,
      s = e.h - e.sec / 2;
    for (let r of [-1, 1]) {
      for (let a of [-1, 1]) (trussBase(i, r * t, a * n, e.sec), i.truss([r * t, 0.04, a * n], [r * t, e.h, a * n], e.sec));
      i.truss([r * t, s, -n + e.sec / 2], [r * t, s, n - e.sec / 2], e.sec);
    }
    for (let r = 0; r < e.mid + 2; r++) {
      let a = -n + (2 * n * r) / (e.mid + 1);
      i.truss([-t + e.sec / 2, s, a], [t - e.sec / 2, s, a], e.sec);
    }
  },
  mounts: (i) =>
    Array.from({ length: i.mid + 2 }, (e, t) => {
      let n = i.d / 2 - i.sec / 2,
        s = n - (2 * n * t) / (i.mid + 1),
        r = i.w / 2 - i.sec * 1.5;
      return [
        [-r, i.h - i.sec, s],
        [r, i.h - i.sec, s],
      ];
    }),
});
item('cobertura', 'estruturas', 'Cobertura duas águas', {
  params: {
    sec: TRUSS_SECTION,
    w: size('Largura', 10, 4, 30),
    d: size('Profundidade', 8, 3, 24),
    h: size('Altura', 6, 3, 14),
    sides: choice('Fechamento', 1, [
      [0, 'Aberto'],
      [1, 'Fundo'],
      [2, 'Fundo e laterais'],
    ]),
  },
  kg: (i) => 220 + (i.w * 3 + i.d * 3 + i.h * 4) * i.sec * 24,
  tag: 'palco telhado roof lona',
  color: 'Lona',
  build: (i, e) => {
    let t = e.w / 2 - e.sec / 2,
      n = e.d / 2 - e.sec / 2,
      s = e.h - e.sec / 2,
      r = (e.w / 2) * Math.tan(PI / 12),
      a = mat('metal', 12830925),
      o = mat('fabric*', 15329508);
    for (let d of [-1, 1]) {
      for (let f of [-1, 1])
        (trussBase(i, d * t, f * n, e.sec),
          i.truss([d * t, 0.04, f * n], [d * t, e.h + 0.3, f * n], e.sec, a),
          i.box(DARK, e.sec * 1.35, 0.45, e.sec * 1.35, d * t, e.h - 0.42, f * n));
      i.truss([d * t, s, -n], [d * t, s, n], e.sec, a);
    }
    let l = Math.max(2, Math.round(e.d / 4) + 1);
    for (let d = 0; d < l; d++) {
      let f = -n + (2 * n * d) / (l - 1);
      i.truss([-t, s, f], [t, s, f], e.sec, a);
      for (let p of [-1, 1]) i.truss([p * t, s + e.sec, f], [0, s + e.sec + r, f], e.sec * 0.8, a);
      i.bar(a, [0, s, f], [0, s + r + e.sec, f], 0.04);
    }
    let c = 0.4,
      h = s + e.sec * 1.6;
    for (let d of [-1, 1])
      i.quad(
        o,
        [d * (e.w / 2 + c), h - 0.12, -e.d / 2 - c],
        [d * (e.w / 2 + c), h - 0.12, e.d / 2 + c],
        [0, h + r, e.d / 2 + c],
        [0, h + r, -e.d / 2 - c],
      );
    let u = mat('fabric', 2105894);
    if ((e.sides > 0 && i.quad(u, [-t, 0.05, -e.d / 2], [t, 0.05, -e.d / 2], [t, s, -e.d / 2], [-t, s, -e.d / 2]), e.sides > 1))
      for (let d of [-1, 1]) i.quad(u, [(d * e.w) / 2, 0.05, -n], [(d * e.w) / 2, 0.05, n], [(d * e.w) / 2, s, n], [(d * e.w) / 2, s, -n]);
  },
  mounts: (i) => {
    let e = Math.max(2, Math.round(i.d / 4) + 1),
      t = i.d / 2 - i.sec / 2,
      n = i.w / 2 - i.sec * 1.6;
    return Array.from({ length: e }, (s, r) => [
      [-n, i.h - i.sec, t - (2 * t * r) / (e - 1)],
      [n, i.h - i.sec, t - (2 * t * r) / (e - 1)],
    ]);
  },
});
item('cubo', 'estruturas', 'Cubo de box truss', {
  params: { sec: TRUSS_SECTION },
  kg: 7,
  build: (i, e) => {
    let t = e.sec / 2 - 0.02;
    for (let n of [-t, t])
      for (let s of [-t, t])
        (i.bar(ALU, [n, 0.02, s], [n, e.sec - 0.02, s], 0.022),
          i.bar(ALU, [-t, t + s + 0.02, n], [t, t + s + 0.02, n], 0.022),
          i.bar(ALU, [n, t + s + 0.02, -t], [n, t + s + 0.02, t], 0.022));
  },
});
item('arco', 'estruturas', 'Arco de box truss', {
  params: { w: size('Diâmetro', 5, 2, 14) },
  kg: (i) => i.w * 11,
  tag: 'portal circular',
  build: (i, e) => {
    let n = e.w / 2,
      s = (r) => [Math.cos((PI * r) / 14) * n, Math.sin((PI * r) / 14) * n + 0.05, 0];
    for (let r = 0; r < 14; r++) i.truss(s(r), s(r + 1), 0.25);
    for (let r of [-1, 1]) i.box(STEEL, 0.6, 0.05, 0.6, r * n, 0, 0);
  },
});
item('circular', 'estruturas', 'Treliça circular', {
  params: { w: size('Diâmetro', 4, 2, 12) },
  kg: (i) => i.w * 16,
  build: (i, e) => {
    let n = e.w / 2,
      s = (r) => [Math.cos((2 * PI * r) / 20) * n, 0.15, Math.sin((2 * PI * r) / 20) * n];
    for (let r = 0; r < 20; r++) i.truss(s(r), s(r + 1), 0.3);
  },
});
item('tendabruxa', 'estruturas', 'Tenda chapéu de bruxa', {
  params: { s: size('Lado', 5, 3, 10, 1), h: size('Pé-direito', 2.5, 2, 4) },
  kg: (i) => i.s * i.s * 5,
  tag: 'barraca toldo',
  color: 'Lona',
  build: (i, e) => {
    let t = e.s / 2,
      n = mat('fabric*', 15987438),
      s = e.s * 0.45,
      r = 9,
      a = (l) => e.h + s * Math.pow(1 - l, 2.1),
      o = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
    for (let [l, c] of o) (i.bar(STEEL, [l * t, 0, c * t], [l * t, e.h, c * t], 0.04, 8), i.box(STEEL, 0.25, 0.02, 0.25, l * t, 0, c * t));
    for (let l = 0; l < 4; l++) {
      let [c, h] = [o[l], o[(l + 1) % 4]];
      for (let u = 0; u < r; u++) {
        let d = 1 - u / r,
          f = 1 - (u + 1) / r;
        i.quad(
          n,
          [c[0] * t * d, a(d), c[1] * t * d],
          [h[0] * t * d, a(d), h[1] * t * d],
          [h[0] * t * f, a(f), h[1] * t * f],
          [c[0] * t * f, a(f), c[1] * t * f],
        );
      }
      (i.quad(n, [c[0] * t, e.h - 0.25, c[1] * t], [h[0] * t, e.h - 0.25, h[1] * t], [h[0] * t, e.h, h[1] * t], [c[0] * t, e.h, c[1] * t]),
        i.bar(STEEL, [c[0] * t, e.h, c[1] * t], [h[0] * t, e.h, h[1] * t], 0.03));
    }
    i.bar(STEEL, [0, e.h + s * 0.6, 0], [0, e.h + s + 0.15, 0], 0.03);
  },
});
item('tendapir', 'estruturas', 'Tenda piramidal', {
  params: { s: size('Lado', 6, 3, 12, 1), h: size('Pé-direito', 2.7, 2, 4) },
  kg: (i) => i.s * i.s * 5,
  tag: 'barraca',
  color: 'Lona',
  build: (i, e) => {
    let t = e.s / 2,
      n = mat('fabric*', 15987438),
      s = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ],
      r = [0, e.h + e.s * 0.28, 0];
    for (let a = 0; a < 4; a++) {
      let o = s[a],
        l = s[(a + 1) % 4],
        c = [o[0] * t, e.h, o[1] * t],
        h = [l[0] * t, e.h, l[1] * t];
      (i.bar(STEEL, [c[0], 0, c[2]], c, 0.045, 8),
        i.bar(STEEL, c, h, 0.035),
        i.bar(STEEL, c, [0, r[1] - 0.04, 0], 0.03),
        i.tris(n, [c, h, r], [0, 0, 1, 0, 0.5, 1]),
        i.quad(n, [c[0], e.h - 0.3, c[2]], [h[0], e.h - 0.3, h[2]], h, c));
    }
  },
});
item('galpao', 'estruturas', 'Tenda galpão', {
  params: {
    w: size('Largura', 10, 4, 40, 1),
    d: size('Comprimento', 15, 5, 80, 1),
    h: size('Pé-direito', 3.5, 2.5, 7),
    sides: choice('Fechamento', 0, [
      [0, 'Aberta'],
      [1, 'Lateral'],
    ]),
  },
  kg: (i) => i.w * i.d * 9,
  tag: 'pavilhao',
  color: 'Lona',
  build: (i, e) => {
    let t = e.w / 2,
      n = e.d / 2,
      s = e.w * 0.19,
      r = mat('fabric*', 15790058),
      a = Math.max(1, Math.round(e.d / 5));
    for (let o = 0; o <= a; o++) {
      let l = -n + (e.d * o) / a;
      for (let c of [-1, 1]) (i.box(ALU, 0.12, e.h, 0.2, c * t, 0, l), i.bar(mat('metal', 12830925), [c * t, e.h, l], [0, e.h + s, l], 0.07, 4));
    }
    for (let o of [-1, 1])
      (i.quad(r, [o * (t + 0.1), e.h + 0.05, -n], [o * (t + 0.1), e.h + 0.05, n], [0, e.h + s + 0.09, n], [0, e.h + s + 0.09, -n]),
        e.sides && i.quad(r, [o * t, 0, -n], [o * t, 0, n], [o * t, e.h, n], [o * t, e.h, -n]),
        i.tris(r, [
          [-t, e.h, o * n],
          [t, e.h, o * n],
          [0, e.h + s, o * n],
        ]));
  },
});
item('elevador', 'estruturas', 'Elevador de carga', {
  params: { h: size('Altura', 4, 2, 7) },
  kg: 180,
  tag: 'genie superlift lyra',
  build: (i, e) => {
    i.box(mat('matte*', 3105448), 0.7, 0.14, 0.5, 0, 0.1, 0);
    for (let t of [-1, 1])
      (i.box(DARK, 0.08, 0.08, 1.5, t * 0.35, 0.06, 0.45),
        i.cyl(RUBBER, 0.07, 0.07, 0.05, t * 0.35, 0, 1.15, [0, 0, PI / 2]),
        i.box(DARK, 0.06, 0.05, 0.7, t * 0.2, e.h - 0.4, 0.4));
    (i.box(ALU, 0.22, e.h * 0.5, 0.14, 0, 0.2, 0), i.box(mat('metal', 12830925), 0.16, e.h - 0.3, 0.1, 0, 0.2, 0.03));
  },
});
deckParams = (i, e, t) => ({ w: size('Largura', i, 1, 40, 0.1), d: size('Profundidade', e, 0.5, 30, 0.1), h: size('Altura', t, 0.1, 4, 0.1) });
item('palco', 'palco', 'Palco modular', {
  params: {
    ...deckParams(8, 6, 1),
    skirt: choice('Saia', 1, [
      [0, 'Sem saia'],
      [1, 'Com saia'],
    ]),
  },
  kg: (i) => i.w * i.d * 32,
  surface: !0,
  build: (i, e) => deck(i, e.w, e.d, e.h, { skirt: e.skirt ? mat('fabric', 1513498) : null }),
});
item('praticavel', 'palco', 'Praticável', {
  params: deckParams(2, 1, 0.4),
  kg: (i) => i.w * i.d * 26,
  surface: !0,
  tag: 'tablado',
  build: (i, e) => deck(i, e.w, e.d, e.h, { top: WOOD }),
});
item('passarela', 'palco', 'Passarela em T', {
  params: {
    len: size('Comprimento', 6, 2, 20),
    w: size('Largura', 2, 1, 4),
    t: size('Largura da ponta', 4, 1, 10),
    h: size('Altura', 1, 0.2, 2, 0.1),
  },
  kg: (i) => i.len * i.w * 32 + i.t * 60,
  surface: !0,
  tag: 'desfile',
  build: (i, e) => {
    let t = { skirt: mat('fabric', 1513498) };
    (i.at(0, 0, 0, 0, () => deck(i, e.w, e.len, e.h, t)), i.at(0, 0, e.len / 2 + 1, 0, () => deck(i, e.t, 2, e.h, t)));
  },
});
item('escada', 'palco', 'Escada', {
  params: {
    w: size('Largura', 1, 0.6, 6),
    h: size('Altura', 1, 0.2, 4, 0.1),
    rail: choice('Corrimão', 1, [
      [0, 'Não'],
      [1, 'Sim'],
    ]),
  },
  kg: (i) => i.w * i.h * 40,
  build: (i, e) => stairs(i, e.w, e.h, mat('matte*', 2829617), !!e.rail),
});
item('rampa', 'palco', 'Rampa', {
  params: { w: size('Largura', 1.2, 0.8, 6), h: size('Altura', 0.4, 0.1, 2, 0.1), len: size('Comprimento', 4, 1, 14) },
  kg: (i) => i.w * i.len * 24,
  tag: 'acessibilidade',
  build: (i, e) => {
    i.extrude(
      mat('matte*', 4869458),
      [
        [-e.len / 2, 0],
        [e.len / 2, 0],
        [-e.len / 2, e.h],
      ],
      e.w,
      0,
      0,
      0,
      [0, -PI / 2, 0],
    );
  },
});
item('pistaxadrez', 'palco', 'Pista xadrez', {
  params: { w: size('Largura', 5, 1, 20, 1), d: size('Profundidade', 5, 1, 20, 1) },
  kg: (i) => i.w * i.d * 14,
  surface: !0,
  tag: 'danca paris',
  build: (i, e) => {
    i.box(DARK, e.w + 0.08, 0.05, e.d + 0.08);
    for (let t = 0; t < e.w; t++)
      for (let n = 0; n < e.d; n++)
        i.box((t + n) % 2 ? mat('gloss', 1315862) : mat('gloss*', 16053231), 0.99, 0.012, 0.99, -e.w / 2 + 0.5 + t, 0.05, -e.d / 2 + 0.5 + n);
  },
});
item('camarote', 'palco', 'Camarote', {
  params: deckParams(6, 3, 1.2),
  kg: (i) => i.w * i.d * 38,
  surface: !0,
  tag: 'vip area',
  build: (i, e) => {
    (deck(i, e.w, e.d, e.h, { skirt: mat('fabric', 1513498) }), i.at(0, e.h, e.d / 2 - 0.06, 0, () => railing(i, e.w - 0.1)));
    for (let t of [-1, 1]) i.at(t * (e.w / 2 - 0.06), e.h, 0, PI / 2, () => railing(i, e.d - 0.1));
    i.at(-e.w / 2 + 0.7, 0, -e.d / 2, PI, () => stairs(i, 1, e.h, DARK, !0));
  },
});
item('housemix', 'palco', 'House mix', {
  params: { w: size('Largura', 4, 2, 8), d: size('Profundidade', 3, 2, 6) },
  kg: 420,
  surface: !0,
  tag: 'tecnica foh',
  build: (i, e) => {
    let t = e.w / 2 - 0.15,
      n = e.d / 2 - 0.15;
    deck(i, e.w, e.d, 0.3);
    for (let s of [-1, 1]) for (let r of [-1, 1]) i.truss([s * t, 0.3, r * n], [s * t, 3, r * n], 0.25, mat('metal', 12830925));
    for (let s of [-1, 1])
      (i.truss([-t, 3, s * n], [t, 3, s * n], 0.25, mat('metal', 12830925)), i.truss([s * t, 3, -n], [s * t, 3, n], 0.25, mat('metal', 12830925)));
    (i.quad(mat('fabric', 2500652), [-t - 0.3, 3.15, -n - 0.3], [t + 0.3, 3.15, -n - 0.3], [t + 0.3, 3.3, n + 0.3], [-t - 0.3, 3.3, n + 0.3]),
      i.box(BLACK, e.w - 0.8, 0.05, 0.8, 0, 1.05, n - 0.5));
    for (let s of [-1, 1]) i.box(BLACK, 0.05, 0.75, 0.7, s * (e.w / 2 - 0.5), 0.3, n - 0.5);
  },
});
item('guarda', 'palco', 'Guarda-corpo', {
  params: { w: size('Comprimento', 3, 0.5, 20), h: size('Altura', 1.1, 0.6, 1.4, 0.1) },
  kg: (i) => i.w * 9,
  tag: 'parapeito',
  build: (i, e) => railing(i, e.w, e.h),
});
item('carpete', 'palco', 'Carpete / passadeira', {
  params: { w: size('Largura', 2, 0.5, 40), d: size('Comprimento', 10, 0.5, 60) },
  kg: (i) => i.w * i.d * 0.6,
  surface: !0,
  tag: 'tapete vermelho',
  build: (i, e) => i.box(mat('fabric*', 10363952), e.w, 0.012, e.d),
});
light = (i, e, t, n, s) => item(i, 'luzes', e, { params: { hang: MOUNTING }, w: t, kg: n, hangable: !0, ...s });
light('movbeam', 'Moving beam', 350, 17, {
  tag: 'cabeca movel sharpy',
  light: { y: 0.45, angle: 3, len: 22, moving: !0, kind: 'beam' },
  build: (i) => yokeBase(i, 0.3, 0.36),
  foot: (i) => yokeBase(i, 0.3, 0.36, undefined, 'foot'),
  arms: (i) => yokeBase(i, 0.3, 0.36, undefined, 'arms'),
  head: (i) => {
    (i.box(mat('matte', 2303016), 0.22, 0.2, 0.2, 0, -0.16, 0),
      i.cyl(mat('matte', 2303016), 0.105, 0.12, 0.26, 0, 0, 0),
      i.cyl(LENS, 0.09, 0.09, 0.01, 0, 0.255, 0));
  },
});
light('movwash', 'Moving wash LED', 420, 14, {
  tag: 'cabeca movel',
  light: { y: 0.42, angle: 14, len: 12, moving: !0, kind: 'wash' },
  build: (i) => yokeBase(i, 0.4, 0.33),
  foot: (i) => yokeBase(i, 0.4, 0.33, undefined, 'foot'),
  arms: (i) => yokeBase(i, 0.4, 0.33, undefined, 'arms'),
  head: (i) => {
    (i.cyl(mat('matte', 2303016), 0.17, 0.12, 0.18, 0, -0.1, 0),
      i.cyl(BLACK, 0.175, 0.175, 0.03, 0, 0.08, 0),
      i.cyl(LENS, 0.155, 0.155, 0.01, 0, 0.105, 0));
  },
});
light('movspot', 'Moving spot', 700, 27, {
  tag: 'cabeca movel perfil',
  light: { y: 0.55, angle: 8, len: 18, moving: !0, kind: 'beam' },
  build: (i) => yokeBase(i, 0.42, 0.45, [0.44, 0.16, 0.36]),
  foot: (i) => yokeBase(i, 0.42, 0.45, [0.44, 0.16, 0.36], 'foot'),
  arms: (i) => yokeBase(i, 0.42, 0.45, [0.44, 0.16, 0.36], 'arms'),
  head: (i) => {
    (i.box(mat('matte', 2303016), 0.32, 0.34, 0.27, 0, -0.26, 0),
      i.cyl(mat('matte', 2303016), 0.12, 0.15, 0.3, 0, 0.06, 0),
      i.cyl(LENS, 0.1, 0.1, 0.01, 0, 0.355, 0));
  },
});
light('par', 'PAR LED', 180, 4, {
  tag: 'refletor canhao',
  light: { y: 0.24, angle: 12, len: 9, kind: 'wash' },
  build: (i) => bracket(i, 0.27, 0.23),
  head: (i) => {
    (i.cyl(BLACK, 0.12, 0.1, 0.2, 0, -0.08, 0), i.cyl(LENS, 0.105, 0.105, 0.01, 0, 0.115, 0));
  },
});
light('uplight', 'Uplight de parede', 90, 3, {
  tag: 'decorativa bateria',
  light: { y: 0.12, angle: 18, len: 5, kind: 'wash' },
  build: (i) => i.box(WHITE, 0.2, 0.1, 0.2),
  head: (i) => {
    (i.cyl(BLACK, 0.085, 0.085, 0.03, 0, -0.02, 0), i.cyl(LENS, 0.075, 0.075, 0.01, 0, 0.012, 0));
  },
});
light('elipso', 'Elipsoidal', 750, 9, {
  tag: 'leko perfil teatro',
  light: { y: 0.32, angle: 13, len: 12, kind: 'beam' },
  build: (i) => bracket(i, 0.26, 0.31),
  head: (i) => {
    (i.cyl(BLACK, 0.11, 0.12, 0.25, 0, -0.24, 0),
      i.cyl(BLACK, 0.09, 0.09, 0.35, 0, 0, 0),
      i.cyl(BLACK, 0.12, 0.12, 0.02, 0, 0.34, 0),
      i.cyl(LENS, 0.08, 0.08, 0.01, 0, 0.355, 0));
  },
});
light('fresnel', 'Fresnel', 1e3, 8, {
  tag: 'teatro',
  light: { y: 0.3, angle: 24, len: 8, kind: 'wash' },
  build: (i) => bracket(i, 0.34, 0.29),
  head: (i) => {
    i.box(BLACK, 0.3, 0.28, 0.28, 0, -0.16, 0);
    for (let e of [-1, 1])
      (i.box(BLACK, 0.28, 0.2, 0.01, 0, 0.13, e * 0.17, [e * 0.35, 0, 0]), i.box(BLACK, 0.01, 0.2, 0.26, e * 0.18, 0.13, 0, [0, 0, -e * 0.35]));
    i.cyl(LENS, 0.11, 0.11, 0.01, 0, 0.125, 0);
  },
});
light('blinder', 'Blinder 4 lâmpadas', 2600, 12, {
  tag: 'minibrut dwe',
  light: { y: 0.36, angle: 32, len: 6, kind: 'wash', color: '#ffd29a' },
  build: (i) => bracket(i, 0.56, 0.35),
  head: (i) => {
    i.box(BLACK, 0.5, 0.12, 0.5, 0, -0.06, 0);
    for (let e of [-0.12, 0.12])
      for (let t of [-0.12, 0.12]) (i.cyl(CHROME, 0.105, 0.1, 0.02, e, 0.055, t), i.cyl(LENS, 0.085, 0.085, 0.01, e, 0.072, t));
  },
});
light('strobo', 'Strobo LED', 800, 7, {
  light: { y: 0.24, angle: 40, len: 4, kind: 'wash' },
  build: (i) => bracket(i, 0.5, 0.23),
  head: (i) => {
    (i.box(BLACK, 0.44, 0.1, 0.24, 0, -0.05, 0), i.box(LENS, 0.4, 0.01, 0.2, 0, 0.05, 0));
  },
});
light('ribalta', 'Ribalta LED 1 m', 240, 6, {
  tag: 'barra bar',
  light: { y: 0.16, angle: 16, len: 6, kind: 'wash' },
  build: (i) => {
    for (let e of [-0.35, 0.35]) i.at(e, 0, 0, 0, () => bracket(i, 0.1, 0.12));
  },
  head: (i) => {
    i.box(BLACK, 1, 0.09, 0.1, 0, -0.05, 0);
    for (let e = 0; e < 12; e++) i.cyl(LENS, 0.032, 0.032, 0.01, -0.46 + e * 0.0836, 0.04, 0, null, 10);
  },
});
light('laser', 'Laser RGB', 60, 6, {
  light: { y: 0.16, angle: 35, len: 24, moving: !0, kind: 'laser', color: '#3dff6e' },
  build: (i) => bracket(i, 0.3, 0.15),
  head: (i) => {
    (i.box(BLACK, 0.27, 0.22, 0.17, 0, -0.12, 0), i.cyl(LENS, 0.03, 0.03, 0.01, 0, 0.1, 0));
  },
});
light('canhao', 'Canhão seguidor', 1500, 35, {
  params: {},
  hangable: !1,
  tag: 'follow spot',
  light: { y: 1.45, angle: 4, len: 25, kind: 'beam', tilt: 80 },
  build: (i) => {
    for (let e = 0; e < 3; e++) {
      let t = (e * 2 * PI) / 3;
      i.bar(BLACK, [0, 1, 0], [Math.cos(t) * 0.55, 0, Math.sin(t) * 0.55], 0.025, 7, !1);
    }
    i.bar(BLACK, [0, 0.9, 0], [0, 1.2, 0], 0.03, 7, !1);
    for (let e of [-1, 1]) i.box(BLACK, 0.02, 0.3, 0.05, e * 0.17, 1.2, 0);
    i.box(BLACK, 0.36, 0.02, 0.05, 0, 1.2, 0);
  },
  head: (i) => {
    (i.cyl(DARK, 0.13, 0.15, 0.9, 0, -0.45, 0), i.cyl(LENS, 0.11, 0.11, 0.01, 0, 0.45, 0));
  },
});
item('globo', 'luzes', 'Globo espelhado', {
  params: { s: size('Diâmetro', 0.6, 0.2, 2, 0.1) },
  kg: 8,
  tag: 'disco bola',
  build: (i, e) => {
    let t = new Builder(),
      n = e.s / 2,
      s = 18;
    for (let r = 1; r < s; r++) {
      let a = (PI * r) / s,
        o = Math.sin(a) * n,
        l = Math.max(4, Math.round((o * 2 * PI) / ((PI * n) / s)));
      for (let c = 0; c < l; c++) {
        let h = (2 * PI * c) / l;
        i.at(Math.cos(h) * o, n + Math.cos(a) * n, Math.sin(h) * o, -h + PI / 2, () =>
          i.box(mat('mirror', (r + c) % 3 ? 15265008 : 12174543), ((PI * n) / s) * 0.92, ((PI * n) / s) * 0.92, 0.008, 0, (-PI * n) / s / 2, 0, [
            a - PI / 2,
            0,
            0,
          ]),
        );
      }
    }
    (i.sph(DARK, n * 0.97, 0, n, 0, 1, 1, 1, 14), i.bar(STEEL, [0, e.s, 0], [0, e.s + 0.3, 0], 0.01));
  },
});
item('varal', 'luzes', 'Varal de lâmpadas', {
  params: { len: size('Comprimento', 8, 2, 30), h: size('Altura', 3, 2, 8) },
  w: (i) => i.len * 10,
  kg: 6,
  tag: 'gambiarra cordao festao',
  build: (i, e) => {
    let t = Math.round(e.len * 2),
      n = (s) => [-e.len / 2 + e.len * s, e.h - Math.sin(PI * s) * e.len * 0.07, 0];
    for (let s of [-1, 1]) i.bar(DARK, [(s * e.len) / 2, 0, 0], [(s * e.len) / 2, e.h, 0], 0.03, 7);
    for (let s = 0; s < t; s++)
      if ((i.bar(BLACK, n(s / t), n((s + 1) / t), 0.007, 4), s)) {
        let r = n(s / t);
        (i.cyl(BLACK, 0.018, 0.018, 0.05, r[0], r[1] - 0.05, 0, null, 6), i.sph(GLOW, 0.045, r[0], r[1] - 0.09, 0, 1, 1.15, 1, 8));
      }
  },
});
item('led', 'video', 'Painel de LED', {
  params: { w: size('Largura', 4, 0.5, 30), h: size('Altura', 2.5, 0.5, 14), y: size('Altura do chão', 0.3, 0, 12, 0.1) },
  w: (i) => i.w * i.h * 350,
  kg: (i) => i.w * i.h * 32,
  tag: 'telao tela screen',
  screen: (i) => ({ w: i.w, h: i.h, y: i.y + i.h / 2, z: 0.06 }),
  build: (i, e) => {
    if ((i.box(BLACK, e.w + 0.02, e.h + 0.02, 0.1, 0, e.y - 0.01, 0), e.y > 0.05 && e.y < 2.5)) {
      let t = Math.max(2, Math.round(e.w / 1.5));
      for (let n = 0; n < t; n++) {
        let s = -e.w / 2 + 0.25 + (n * (e.w - 0.5)) / (t - 1);
        (i.bar(STEEL, [s, 0, -0.06], [s, e.y + e.h * 0.85, -0.08], 0.025),
          i.bar(STEEL, [s, 0.03, -0.06], [s, 0.03, -0.9], 0.025),
          i.bar(STEEL, [s, 0.03, -0.9], [s, e.y + e.h * 0.5, -0.08], 0.02));
      }
    }
  },
});
item('totem', 'video', 'Totem de LED', {
  params: { w: size('Largura', 0.64, 0.4, 2, 0.1), h: size('Altura', 1.92, 1, 6) },
  w: (i) => i.w * i.h * 350,
  kg: (i) => 15 + i.w * i.h * 30,
  screen: (i) => ({ w: i.w, h: i.h, y: 0.1 + i.h / 2, z: 0.06 }),
  build: (i, e) => {
    (i.box(BLACK, e.w + 0.04, e.h + 0.04, 0.1, 0, 0.08, 0), i.box(BLACK, e.w + 0.1, 0.06, 0.55));
  },
});
item('pisoled', 'video', 'Pista de LED', {
  params: { w: size('Largura', 4, 1, 16), d: size('Profundidade', 4, 1, 16) },
  w: (i) => i.w * i.d * 250,
  kg: (i) => i.w * i.d * 40,
  surface: !0,
  tag: 'chao danca',
  screen: (i) => ({ w: i.w, h: i.d, y: 0.122, z: 0, flat: !0 }),
  build: (i, e) => i.box(BLACK, e.w + 0.06, 0.12, e.d + 0.06),
});
item('tv', 'video', 'TV com pedestal', {
  params: { pol: count('Polegadas', 55, 32, 98) },
  w: 140,
  kg: 32,
  tag: 'monitor',
  screen: (i) => ({ w: i.pol * 0.02214, h: i.pol * 0.01245, y: 1.5, z: 0.03 }),
  build: (i, e) => {
    let t = e.pol * 0.02214,
      n = e.pol * 0.01245;
    (i.box(BLACK, t + 0.03, n + 0.03, 0.05, 0, 1.5 - n / 2 - 0.015, 0),
      i.box(DARK, 0.08, 1.5, 0.05, 0, 0.02, -0.06),
      i.box(DARK, 0.9, 0.03, 0.55, 0, 0, -0.05));
  },
});
item('telaproj', 'video', 'Tela de projeção', {
  params: { w: size('Largura', 4, 1.5, 10), h: size('Altura', 2.25, 1, 6, 0.25) },
  kg: 24,
  screen: (i) => ({ w: i.w, h: i.h, y: 1 + i.h / 2, z: 0.03, dim: 0.75 }),
  build: (i, e) => {
    i.box(BLACK, e.w + 0.12, e.h + 0.12, 0.05, 0, 0.94, 0);
    for (let t of [-1, 1]) (i.box(STEEL, 0.05, 1, 0.05, (t * e.w) / 2, 0, 0), i.box(STEEL, 0.05, 0.04, 1.1, (t * e.w) / 2, 0, 0));
  },
});
item('projetor', 'video', 'Projetor', {
  w: 900,
  kg: 16,
  build: (i) => {
    (i.box(WHITE, 0.5, 0.18, 0.4, 0, 0.03, 0), i.cyl(BLACK, 0.06, 0.07, 0.12, 0.1, 0.06, 0.22, [PI / 2, 0, 0]));
    for (let e of [-0.2, 0.2]) i.cyl(BLACK, 0.015, 0.015, 0.03, e, 0, 0.12);
  },
});
item('linearray', 'som', 'Line array', {
  params: { n: count('Caixas', 6, 2, 16) },
  w: (i) => i.n * 700,
  kg: (i) => i.n * 34,
  tag: 'pa fly',
  build: (i, e) => {
    let t = e.n * 0.3 + 0.1,
      n = 0,
      s = 0;
    i.box(STEEL, 0.9, 0.08, 0.5, 0, t, 0);
    for (let r = 0; r < e.n; r++)
      ((s += 0.012 * r),
        i.at(
          0,
          t,
          n,
          0,
          () => {
            (speaker(i, 0.95, 0.27, 0.45, 0, -0.28, 0), i.box(DARK, 0.18, 0.22, 0.02, 0, -0.255, 0.235));
          },
          s,
        ),
        (t -= 0.29 * Math.cos(s)),
        (n -= 0.29 * Math.sin(s)));
  },
});
item('pastack', 'som', 'PA empilhado', {
  params: { n: count('Subs', 2, 1, 4) },
  w: (i) => 1400 + i.n * 1800,
  kg: (i) => 80 + i.n * 75,
  tag: 'caixa',
  build: (i, e) => {
    for (let t = 0; t < e.n; t++) speaker(i, 1.1, 0.55, 0.75, 0, t * 0.57, 0);
    for (let t = 0; t < 2; t++) speaker(i, 0.6, 0.75, 0.5, 0, e.n * 0.57 + t * 0.77, 0);
  },
});
item('sub', 'som', 'Subwoofer 2×18"', {
  w: 2400,
  kg: 92,
  tag: 'grave caixa',
  build: (i) => {
    (i.box(mat('matte*', 2303015), 1.2, 0.6, 0.8, 0, 0.03, 0), i.box(mat('metal', 3487547), 1.12, 0.53, 0.012, 0, 0.065, 0.405));
    for (let e of [-0.29, 0.29]) i.torus(DARK, 0.22, 0.015, e, 0.33, 0.415);
  },
});
item('caixatripe', 'som', 'Caixa em tripé', {
  params: { h: size('Altura', 1.7, 1, 2.5, 0.1) },
  w: 500,
  kg: 26,
  build: (i, e) => {
    for (let t = 0; t < 3; t++) {
      let n = (t * 2 * PI) / 3;
      i.bar(BLACK, [0, 0.55, 0], [Math.cos(n) * 0.5, 0.02, Math.sin(n) * 0.5], 0.015);
    }
    (i.bar(BLACK, [0, 0.35, 0], [0, e.h, 0], 0.018), speaker(i, 0.38, 0.62, 0.36, 0, e.h, 0));
  },
});
item('monitor', 'som', 'Monitor de chão', {
  w: 450,
  kg: 18,
  tag: 'retorno',
  build: (i) => {
    (i.extrude(
      mat('matte*', 2303015),
      [
        [-0.2, 0],
        [0.24, 0],
        [0.24, 0.08],
        [0.03, 0.36],
        [-0.2, 0.36],
      ],
      0.6,
      0,
      0,
      0,
      [0, -PI / 2, 0],
    ),
      i.box(mat('metal', 3882306), 0.54, 0.34, 0.012, 0, 0.05, 0.142, [-0.643, 0, 0]));
  },
});
item('mesasom', 'som', 'Mesa de som digital', {
  w: 300,
  kg: 32,
  tag: 'console foh',
  build: (i) => {
    i.box(BLACK, 1.3, 0.05, 0.75, 0, 0.8, 0);
    for (let e of [-1, 1]) i.box(BLACK, 0.05, 0.8, 0.7, e * 0.6, 0, 0);
    i.box(mat('matte*', 3158584), 1.1, 0.1, 0.55, 0, 0.87, 0, [0.12, 0, 0]);
    for (let e = 0; e < 24; e++) i.box(mat('matte', 15132390), 0.018, 0.02, 0.035, -0.5 + e * 0.0435, 0.955, -0.12 + ((e * 7) % 5) * 0.018);
    i.box(mat('glow', 5086176), 0.42, 0.2, 0.012, 0.2, 1, -0.24 + 0.5, [-0.3, 0, 0]);
  },
});
item('rack', 'som', 'Rack de equipamento', {
  params: { u: count('Altura em U', 16, 6, 42) },
  w: 1800,
  kg: (i) => i.u * 5,
  build: (i, e) => {
    let t = e.u * 0.0445;
    i.box(mat('matte*', 2105894), 0.6, t + 0.12, 0.7, 0, 0.1, 0);
    for (let n = 0; n < e.u / 2; n++)
      (i.box(n % 2 ? GREY : DARK, 0.48, 0.078, 0.01, 0, 0.17 + n * 0.089, 0.352),
        i.box(mat('glow', n % 3 ? 4446586 : 4892912), 0.012, 0.012, 0.006, 0.18, 0.2 + n * 0.089, 0.36));
    for (let n of [-0.25, 0.25]) for (let s of [-0.28, 0.28]) i.cyl(RUBBER, 0.05, 0.05, 0.04, n, 0.03, s, [0, 0, PI / 2], 10);
  },
});
item('microfone', 'som', 'Microfone com pedestal', {
  kg: 4,
  build: (i) => {
    (i.cyl(BLACK, 0.14, 0.15, 0.03),
      i.bar(BLACK, [0, 0, 0], [0, 1.45, 0], 0.012),
      i.bar(BLACK, [0, 1.42, -0.05], [0, 1.55, 0.12], 0.017, 7, !1),
      i.sph(STEEL, 0.03, 0, 1.57, 0.14));
  },
});
item('bateria', 'banda', 'Bateria', {
  kg: 48,
  tag: 'drum',
  color: 'Cascos',
  build: (i) => {
    let e = mat('gloss*', 10693419),
      t = mat('matte', 15921126),
      n = mat('metal', 13806414),
      s = (r, a, o, l, c, h) => {
        i.at(
          o,
          l,
          c,
          0,
          () => {
            (i.cyl(e, r, r, a, 0, 0, 0, null, 22),
              i.cyl(t, r * 0.97, r * 0.97, 0.012, 0, a - 0.002, 0, null, 22),
              i.torus(CHROME, r, 0.01, 0, a, 0, [PI / 2, 0, 0]));
          },
          h || 0,
        );
      };
    (i.at(
      0,
      0.29,
      0.05,
      0,
      () => {
        (i.cyl(e, 0.28, 0.28, 0.42, 0, 0, 0, null, 26),
          i.cyl(t, 0.27, 0.27, 0.01, 0, 0.42, 0, null, 26),
          i.torus(CHROME, 0.28, 0.012, 0, 0.42, 0, [PI / 2, 0, 0]));
      },
      PI / 2,
    ),
      s(0.15, 0.2, -0.17, 0.66, 0.22, -0.25),
      s(0.165, 0.22, 0.2, 0.66, 0.22, -0.25),
      s(0.2, 0.38, 0.5, 0.18, -0.15),
      s(0.175, 0.14, -0.42, 0.52, -0.2));
    for (let [r, a, o, l] of [
      [-0.75, 0, 0.85, 0.18],
      [-0.55, 0.5, 1.2, 0.23],
      [0.65, 0.5, 1.25, 0.26],
    ]) {
      i.bar(CHROME, [r, 0, a], [r, o, a], 0.012);
      for (let c = 0; c < 3; c++) {
        let h = (c * 2 * PI) / 3;
        i.bar(CHROME, [r, 0.25, a], [r + Math.cos(h) * 0.22, 0, a + Math.sin(h) * 0.22], 0.009);
      }
      i.lathe(
        n,
        [
          [0, -0.005],
          [l, 0],
          [0.04, 0.02],
          [0, 0.03],
        ],
        r,
        o,
        a,
      );
    }
    (i.cyl(BLACK, 0.17, 0.17, 0.08, 0, 0.46, -0.6), i.bar(CHROME, [0, 0, -0.6], [0, 0.46, -0.6], 0.02), i.cyl(CHROME, 0.05, 0.2, 0.05, 0, 0, -0.6));
  },
});
item('teclado', 'banda', 'Teclado', {
  w: 40,
  kg: 18,
  tag: 'piano synth',
  build: (i) => {
    (i.box(mat('matte*', 2500652), 1.3, 0.1, 0.36, 0, 0.86, 0), i.box(mat('matte', 16052972), 1.18, 0.012, 0.15, 0, 0.96, -0.09));
    for (let e = 0; e < 48; e++) [2, 6].includes(e % 7) || i.box(BLACK, 0.012, 0.014, 0.09, -0.57 + e * 0.0243, 0.966, -0.06);
    (i.bar(BLACK, [-0.5, 0, 0.15], [0.5, 0.86, 0.15], 0.018), i.bar(BLACK, [0.5, 0, -0.1], [-0.5, 0.86, -0.1], 0.018));
  },
});
item('piano', 'banda', 'Piano de cauda', {
  kg: 320,
  build: (i) => {
    let e = mat('gloss*', 1118483),
      t = [
        [-0.75, 0],
        [0.75, 0],
        [0.75, 0.7],
        [0.45, 1.05],
        [0.2, 1.6],
        [-0.35, 1.8],
        [-0.75, 1.55],
      ];
    (i.extrude(e, t, 0.3, 0, 0.82, 0.7, [-PI / 2, 0, 0]),
      i.at(
        -0.75,
        1,
        0.7,
        0,
        () =>
          i.extrude(
            e,
            t.map((n) => [n[0] + 0.75, n[1]]),
            0.02,
            0,
            0,
            0,
            [-PI / 2, 0, 0],
          ),
        0,
        0.62,
      ),
      i.box(e, 1.5, 0.12, 0.3, 0, 0.67, 0.82),
      i.box(mat('matte', 16052972), 1.24, 0.012, 0.15, 0, 0.79, 0.86));
    for (let [n, s] of [
      [-0.6, 0.5],
      [0.6, 0.5],
      [-0.3, -0.8],
    ])
      i.cyl(e, 0.05, 0.035, 0.68, n, 0, s);
    i.box(BLACK, 0.75, 0.08, 0.34, 0, 0.44, 1.35);
    for (let n of [-0.32, 0.32]) for (let s of [1.22, 1.48]) i.box(BLACK, 0.04, 0.44, 0.04, n, 0, s);
  },
});
item('guitarra', 'banda', 'Guitarra no suporte', {
  kg: 5,
  tag: 'baixo violao',
  build: (i) => {
    i.at(
      0,
      0.3,
      0,
      0,
      () => {
        (i.extrude(
          mat('gloss*', 11883306),
          [
            [-0.16, 0],
            [-0.08, -0.05],
            [0.08, -0.05],
            [0.17, 0.02],
            [0.12, 0.17],
            [0.17, 0.32],
            [0.09, 0.3],
            [0, 0.26],
            [-0.09, 0.34],
            [-0.17, 0.33],
            [-0.12, 0.17],
          ],
          0.045,
        ),
          i.box(WOOD_DARK, 0.05, 0.52, 0.03, 0, 0.27, 0.02),
          i.box(BLACK, 0.08, 0.16, 0.02, 0, 0.78, 0.01),
          i.box(BLACK, 0.1, 0.16, 0.008, 0, 0.06, 0.026));
      },
      -0.2,
    );
    for (let e of [-0.18, 0.18]) i.bar(BLACK, [0, 0.55, -0.15], [e, 0, 0.12], 0.012);
    i.bar(BLACK, [0, 0.7, -0.14], [0, 0, -0.32], 0.012);
  },
});
item('ampli', 'banda', 'Amplificador', {
  w: 200,
  kg: 38,
  tag: 'guitarra cubo cabeçote',
  build: (i) => {
    (speaker(i, 0.76, 0.75, 0.36, 0, 0.02, 0),
      i.box(mat('matte*', 2303015), 0.74, 0.25, 0.26, 0, 0.78, 0),
      i.box(mat('metal', 13217898), 0.68, 0.07, 0.01, 0, 0.81, 0.133));
  },
});
item('mesadj', 'banda', 'Cabine de DJ', {
  params: { w: size('Largura', 2, 1.2, 6) },
  w: 250,
  kg: 65,
  tag: 'booth cdj mixer',
  screen: (i) => ({ w: i.w - 0.06, h: 0.96, y: 0.52, z: 0.41 }),
  build: (i, e) => {
    (i.box(BLACK, e.w, 1.02, 0.06, 0, 0, 0.37), i.box(BLACK, e.w, 0.05, 0.75, 0, 0.95, 0.02));
    for (let t of [-1, 1]) i.box(BLACK, 0.05, 0.95, 0.7, t * (e.w / 2 - 0.025), 0, 0.02);
    for (let t of [-1, 1])
      (i.box(DARK, 0.32, 0.09, 0.4, t * 0.38, 1, 0),
        i.cyl(STEEL, 0.105, 0.11, 0.02, t * 0.38, 1.09, -0.06, null, 24),
        i.box(mat('glow', 5086176), 0.17, 0.008, 0.09, t * 0.38, 1.09, 0.13));
    i.box(DARK, 0.32, 0.09, 0.4, 0, 1, 0);
    for (let t = 0; t < 4; t++) for (let n = 0; n < 4; n++) i.cyl(GREY, 0.012, 0.014, 0.02, -0.105 + t * 0.07, 1.09, -0.02 + n * 0.05, null, 7);
  },
});
item('pulpito', 'banda', 'Púlpito', {
  kg: 28,
  tag: 'podio palestra igreja',
  build: (i) => {
    (i.box(WOOD, 0.6, 0.05, 0.45),
      i.box(WOOD, 0.42, 1, 0.28, 0, 0.05, 0),
      i.box(WOOD, 0.66, 0.04, 0.48, 0, 1.08, 0, [-0.22, 0, 0]),
      i.bar(BLACK, [0.15, 1.1, 0.1], [0.05, 1.38, -0.04], 0.007),
      i.sph(BLACK, 0.018, 0.05, 1.39, -0.05));
  },
});
machine = (i, e, t, n, s, r = {}) => item(i, 'efeitos', e, { w: t, kg: n, fx: { kind: s, y: r.y ?? 0.4 }, tag: r.tag, build: r.build });
machine('fumaca', 'Máquina de fumaça', 1500, 9, 0, {
  y: 0.2,
  tag: 'haze neblina',
  build: (i) => {
    (i.box(mat('matte*', 2500652), 0.3, 0.22, 0.5, 0, 0.04, 0), i.cyl(STEEL, 0.03, 0.05, 0.08, 0, 0.1, 0.27, [PI / 2, 0, 0]));
    for (let e of [-1, 1]) i.box(STEEL, 0.015, 0.35, 0.03, e * 0.17, 0, 0);
    i.box(STEEL, 0.35, 0.015, 0.03, 0, 0.35, 0);
  },
});
machine('co2', 'Jato de CO₂', 60, 11, 1, {
  build: (i) => {
    (i.box(BLACK, 0.28, 0.06, 0.28), i.box(mat('metal*', 9212311), 0.16, 0.18, 0.16, 0, 0.06, 0), i.cyl(STEEL, 0.05, 0.03, 0.18, 0, 0.24, 0));
  },
});
machine('confete', 'Canhão de confete', 100, 12, 2, {
  y: 0.8,
  tag: 'papel picado',
  build: (i) => {
    (i.box(BLACK, 0.35, 0.06, 0.35), i.box(DARK, 0.2, 0.25, 0.2, 0, 0.06, 0), i.cyl(mat('metal*', 12142399), 0.06, 0.06, 0.55, 0, 0.3, 0));
  },
});
machine('faisca', 'Faísca fria', 600, 6, 3, {
  y: 0.26,
  tag: 'sparkular gerb',
  build: (i) => {
    (i.box(mat('matte*', 2040101), 0.22, 0.24, 0.24), i.cyl(STEEL, 0.04, 0.05, 0.03, 0, 0.24, 0));
  },
});
machine('chama', 'Lança-chamas', 350, 14, 4, {
  y: 0.3,
  tag: 'fogo flame',
  build: (i) => {
    (i.box(mat('matte*', 2500652), 0.35, 0.2, 0.35),
      i.cyl(STEEL, 0.05, 0.07, 0.1, 0, 0.2, 0),
      i.box(mat('matte', 14262332), 0.34, 0.03, 0.355, 0, 0.04, 0));
  },
});
item('cadeira', 'mobilia', 'Cadeira Tiffany', { kg: 3.5, build: (i) => chair(i) });
item('cadeiraplast', 'mobilia', 'Cadeira de plástico', {
  kg: 2.3,
  build: (i) => {
    let e = mat('matte*', 15987697);
    for (let [t, n] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      i.bar(e, [t * 0.19, 0.42, n * 0.19], [t * 0.23, 0, n * 0.23], 0.022, 6, !1);
    (i.box(e, 0.44, 0.03, 0.43, 0, 0.41, 0), i.box(e, 0.44, 0.42, 0.025, 0, 0.43, -0.23, [-0.15, 0, 0]));
    for (let t of [-1, 1]) i.box(e, 0.04, 0.025, 0.4, t * 0.24, 0.64, -0.02);
  },
});
item('plateia', 'mobilia', 'Plateia de cadeiras', {
  params: {
    cols: count('Cadeiras por fila', 10, 1, 40),
    rows: count('Filas', 6, 1, 30),
    aisle: size('Corredor central', 1.2, 0, 4, 0.1),
    gap: size('Entre filas', 0.95, 0.7, 2, 0.05),
  },
  kg: (i) => i.cols * i.rows * 3.5,
  tag: 'auditorio audiencia',
  count: (i) => i.cols * i.rows,
  build: (i, e) => {
    let t = mat('matte*', 3093048),
      n = (e.cols - 1) * 0.52 + e.aisle;
    for (let s = 0; s < e.rows; s++)
      for (let r = 0; r < e.cols; r++) {
        let a = -n / 2 + r * 0.52 + (r >= e.cols / 2 ? e.aisle : 0),
          o = (s - (e.rows - 1) / 2) * e.gap;
        i.at(a, 0, o, PI, () => {
          (i.box(t, 0.42, 0.05, 0.42, 0, 0.42, 0), i.box(t, 0.42, 0.42, 0.04, 0, 0.5, -0.21));
          for (let l of [-1, 1]) for (let c of [-0.18, 0.18]) i.box(STEEL, 0.025, 0.42, 0.025, l * 0.19, 0, c);
        });
      }
  },
});
CLOTH = mat('fabric*', 16184300);
item('mesaredonda', 'mobilia', 'Mesa redonda posta', {
  params: { r: size('Diâmetro', 1.6, 0.8, 2.4, 0.1), n: count('Cadeiras', 8, 0, 14) },
  kg: (i) => 24 + i.n * 3.5,
  tag: 'convidados casamento banquete',
  color: 'Toalha',
  build: (i, e) => {
    let t = e.r / 2;
    (i.lathe(CLOTH, [
      [0, 0.77],
      [t, 0.77],
      [t + 0.02, 0.73],
      [t + 0.06, 0.3],
      [t + 0.1, 0.02],
    ]),
      i.cyl(mat('metal', 13806414), 0.05, 0.08, 0.22, 0, 0.77, 0),
      foliage(i, 0, 1.08, 0, 0.17, 5, mat('matte', 15247024), mat('matte', 16180192)));
    for (let n = 0; n < e.n; n++) {
      let s = (2 * PI * n) / e.n;
      (i.at(Math.sin(s) * (t + 0.35), 0, Math.cos(s) * (t + 0.35), s + PI, () => chair(i, mat('metal', 13806414))),
        i.cyl(mat('gloss', 16777215), 0.13, 0.1, 0.012, Math.sin(s) * (t - 0.2), 0.772, Math.cos(s) * (t - 0.2), null, 14));
    }
  },
});
item('mesaret', 'mobilia', 'Mesa retangular', {
  params: {
    w: size('Largura', 2, 0.8, 8),
    d: size('Profundidade', 0.8, 0.5, 2, 0.1),
    cloth: choice('Toalha', 1, [
      [0, 'Sem toalha'],
      [1, 'Com toalha'],
    ]),
  },
  kg: (i) => i.w * 14,
  tag: 'buffet bolo',
  surface: !0,
  build: (i, e) => {
    if (e.cloth) i.box(CLOTH, e.w, 0.75, e.d);
    else {
      i.box(WOOD, e.w, 0.04, e.d, 0, 0.72, 0);
      for (let t of [-1, 1]) for (let n of [-1, 1]) i.box(DARK, 0.05, 0.72, 0.05, t * (e.w / 2 - 0.08), 0, n * (e.d / 2 - 0.08));
    }
  },
});
item('bistro', 'mobilia', 'Mesa bistrô com banquetas', {
  params: { n: count('Banquetas', 2, 0, 4) },
  kg: 22,
  build: (i, e) => {
    (i.cyl(WHITE, 0.33, 0.33, 0.03, 0, 1.05, 0, null, 24), i.cyl(CHROME, 0.03, 0.03, 1.05), i.cyl(CHROME, 0.2, 0.23, 0.02));
    for (let t = 0; t < e.n; t++) {
      let n = (2 * PI * t) / Math.max(e.n, 1) + PI / 2,
        s = Math.sin(n) * 0.62,
        r = Math.cos(n) * 0.62;
      (i.cyl(mat('fabric', 2500652), 0.18, 0.18, 0.07, s, 0.72, r),
        i.cyl(CHROME, 0.025, 0.025, 0.72, s, 0, r),
        i.cyl(CHROME, 0.17, 0.2, 0.02, s, 0, r));
    }
  },
});
item('sofa', 'mobilia', 'Sofá', {
  params: { n: count('Lugares', 2, 1, 6) },
  kg: (i) => 22 + i.n * 16,
  tag: 'lounge poltrona',
  build: (i, e) => {
    let t = mat('fabric*', 14275268),
      n = e.n * 0.68;
    (i.box(t, n + 0.3, 0.26, 0.82, 0, 0.12, 0), i.box(t, n + 0.3, 0.55, 0.2, 0, 0.3, -0.34));
    for (let s of [-1, 1]) i.box(t, 0.16, 0.5, 0.82, s * (n / 2 + 0.1), 0.12, 0);
    for (let s = 0; s < e.n; s++)
      (i.box(t, 0.65, 0.13, 0.6, -n / 2 + 0.34 + s * 0.68, 0.38, 0.08),
        i.box(t, 0.62, 0.36, 0.12, -n / 2 + 0.34 + s * 0.68, 0.5, -0.2, [-0.15, 0, 0]));
    for (let s of [-1, 1]) for (let r of [-0.33, 0.33]) i.cyl(WOOD_DARK, 0.025, 0.02, 0.12, (s * n) / 2, 0, r);
  },
});
item('puff', 'mobilia', 'Puff', {
  kg: 5,
  build: (i) =>
    i.lathe(mat('fabric*', 5212800), [
      [0, 0],
      [0.26, 0],
      [0.29, 0.05],
      [0.29, 0.36],
      [0.25, 0.42],
      [0, 0.43],
    ]),
});
item('mesacentro', 'mobilia', 'Mesa de centro', {
  kg: 14,
  build: (i) => {
    i.box(WOOD, 1, 0.04, 0.55, 0, 0.36, 0);
    for (let e of [-1, 1]) for (let t of [-1, 1]) i.bar(BLACK, [e * 0.44, 0, t * 0.22], [e * 0.4, 0.36, t * 0.2], 0.014);
  },
});
item('bar', 'mobilia', 'Balcão de bar', {
  params: { w: size('Largura', 3, 1, 12) },
  kg: (i) => i.w * 38,
  tag: 'drinks',
  build: (i, e) => {
    (i.box(mat('matte*', 3813673), e.w, 1.02, 0.5, 0, 0, 0.05),
      i.box(mat('gloss', 15262938), e.w + 0.12, 0.05, 0.66, 0, 1.02, 0.04),
      i.box(GLOW, e.w, 0.02, 0.01, 0, 0.98, 0.31));
    let t = Math.floor(e.w / 0.18),
      n = seeded(4);
    for (let s = 0; s < t; s++)
      if (n() > 0.45) {
        let r = -e.w / 2 + 0.12 + s * 0.18,
          a = mat('gloss', [3107647, 8010524, 13218410, 3825546][(n() * 4) | 0]);
        (i.cyl(a, 0.035, 0.035, 0.19, r, 1.07, -0.12, null, 9), i.cyl(a, 0.012, 0.018, 0.09, r, 1.26, -0.12, null, 8));
      }
  },
});
item('balcao', 'mobilia', 'Balcão de recepção', {
  params: { w: size('Largura', 1.6, 0.8, 5) },
  kg: 45,
  tag: 'credenciamento',
  screen: (i) => ({ w: i.w - 0.1, h: 0.85, y: 0.55, z: 0.257, print: !0 }),
  build: (i, e) => {
    (i.box(WHITE, e.w, 1.02, 0.5), i.box(WOOD, e.w + 0.08, 0.04, 0.6, 0, 1.02, 0));
  },
});
item('lona', 'decoracao', 'Backdrop de lona', {
  params: { w: size('Largura', 4, 1, 20), h: size('Altura', 3, 1, 10) },
  kg: (i) => 12 + i.w * i.h * 1.2,
  tag: 'painel fundo banner foto',
  screen: (i) => ({ w: i.w, h: i.h, y: i.h / 2 + 0.05, z: 0.04, print: !0 }),
  build: (i, e) => {
    i.box(WHITE, e.w, e.h, 0.03, 0, 0.05, 0);
    for (let t of [-1, 1])
      (i.bar(STEEL, [t * (e.w / 2 - 0.05), 0, -0.05], [t * (e.w / 2 - 0.05), e.h, -0.05], 0.025),
        i.bar(STEEL, [t * (e.w / 2 - 0.05), 0.02, -0.05], [t * (e.w / 2 - 0.05), 0.02, -0.9], 0.025),
        i.bar(STEEL, [t * (e.w / 2 - 0.05), 0.02, -0.9], [t * (e.w / 2 - 0.05), e.h * 0.6, -0.05], 0.02));
  },
});
item('cortina', 'decoracao', 'Cortina', {
  params: { w: size('Largura', 5, 1, 24), h: size('Altura', 3.5, 1, 10) },
  kg: (i) => i.w * i.h * 0.7,
  tag: 'tecido rotunda',
  build: (i, e) => {
    (curtain(i, mat('fabric*', 8003371), e.w, e.h, 0.02), i.bar(STEEL, [-e.w / 2, e.h + 0.02, 0], [e.w / 2, e.h + 0.02, 0], 0.025));
    for (let t of [-1, 1]) (i.bar(STEEL, [(t * e.w) / 2, 0, 0], [(t * e.w) / 2, e.h, 0], 0.025), i.box(STEEL, 0.45, 0.02, 0.45, (t * e.w) / 2, 0, 0));
  },
});
item('baloes', 'decoracao', 'Arco de balões', {
  params: { w: size('Largura', 3, 1.5, 10), h: size('Altura', 2.6, 1.5, 6) },
  kg: 6,
  tag: 'festa aniversario',
  build: (i, e) => {
    let t = seeded(8),
      n = Math.round((e.w + e.h * 2) * 7),
      s = [15247024, 16181726, 13806414, 13201535];
    for (let r = 0; r <= n; r++) {
      let a = (PI * r) / n;
      for (let o = 0; o < 3; o++) {
        let l = s[(r + o) % 4];
        i.sph(
          o ? mat('gloss', l) : mat('gloss*', 15247024),
          0.1 + t() * 0.08,
          (Math.cos(a) * e.w) / 2 + (t() - 0.5) * 0.2,
          Math.max(0.12, Math.sin(a) * e.h) + (t() - 0.5) * 0.12,
          (t() - 0.5) * 0.3,
          1,
          1.12,
          1,
          10,
        );
      }
    }
  },
});
item('arcoflor', 'decoracao', 'Arco de flores', {
  params: { w: size('Largura', 2.4, 1.5, 6), h: size('Altura', 2.5, 2, 5) },
  kg: 30,
  tag: 'casamento cerimonia altar',
  build: (i, e) => {
    let t = seeded(3),
      n = mat('metal', 13806414),
      s = e.w / 2;
    for (let a of [-1, 1]) i.bar(n, [a * s, 0, 0], [a * s, e.h, 0], 0.025);
    i.bar(n, [-s, e.h, 0], [s, e.h, 0], 0.025);
    let r = (a, o) => {
      i.sph(
        [mat('matte*', 16049890), mat('matte', 15247024), LEAF, LEAF_LIGHT][(t() * 4) | 0],
        0.06 + t() * 0.06,
        a + (t() - 0.5) * 0.22,
        o + (t() - 0.5) * 0.2,
        (t() - 0.5) * 0.26,
        1,
        1,
        1,
        7,
      );
    };
    for (let a = 0; a < e.w * 42; a++) r(-s + e.w * t(), e.h);
    for (let a = 0; a < e.h * 26; a++) r(-s, e.h * (1 - t() * t() * 0.95));
    for (let a = 0; a < e.h * 14; a++) r(s, e.h * (1 - t() * 0.5));
  },
});
item('vaso', 'decoracao', 'Vaso com planta', {
  params: { h: size('Altura', 1.4, 0.4, 3, 0.1) },
  kg: 14,
  build: (i, e) => {
    let t = e.h / 1.4;
    i.lathe(mat('matte*', 15328732), [
      [0, 0],
      [0.15 * t, 0],
      [0.2 * t, 0.4 * t],
      [0.17 * t, 0.4 * t],
      [0, 0.36 * t],
    ]);
    let n = seeded(6);
    for (let s = 0; s < 16; s++) {
      let r = n() * 6.28,
        a = (0.55 + n() * 0.45) * t,
        o = 0.15 + n() * 0.4,
        l = [0, 0.36 * t, 0],
        c = [Math.cos(r) * a * o, 0.36 * t + a, Math.sin(r) * a * o],
        h = [-Math.sin(r) * 0.07 * t, 0, Math.cos(r) * 0.07 * t],
        u = [c[0] * 0.5, 0.36 * t + a * 0.6, c[2] * 0.5];
      i.tris(mat('fabric', s % 2 ? 4160059 : 6003272), [l, [u[0] + h[0], u[1], u[2] + h[2]], c, l, c, [u[0] - h[0], u[1], u[2] - h[2]]]);
    }
  },
});
item('palmeira', 'decoracao', 'Palmeira', {
  params: { h: size('Altura', 5, 2, 12) },
  kg: 120,
  build: (i, e) => {
    let t = [0, 0, 0];
    for (let n = 1; n <= 6; n++) {
      let s = [Math.sin(n / 6) * e.h * 0.07, (e.h * 0.8 * n) / 6, 0];
      (i.bar(TRUNK, t, s, 0.13 - n * 0.01, 8), (t = s));
    }
    for (let n = 0; n < 11; n++) {
      let s = (n * 2 * PI) / 11,
        r = e.h * 0.36,
        a = 5,
        o = t;
      for (let l = 1; l <= a; l++) {
        let c = l / a,
          h = [t[0] + Math.cos(s) * r * c, t[1] + e.h * 0.1 * Math.sin(c * 2.6) - c * c * e.h * 0.08 * ((n % 2) + 1), t[2] + Math.sin(s) * r * c],
          u = Math.sin(((l - 1) / a) * PI * 0.9 + 0.25) * 0.22,
          d = Math.sin(c * PI * 0.9 + 0.2) * 0.2,
          f = [-Math.sin(s), Math.cos(s)];
        (i.quad(
          mat('fabric', n % 2 ? 4160059 : 6003272),
          [o[0] + f[0] * u, o[1], o[2] + f[1] * u],
          [h[0] + f[0] * d, h[1], h[2] + f[1] * d],
          [h[0] - f[0] * d, h[1], h[2] - f[1] * d],
          [o[0] - f[0] * u, o[1], o[2] - f[1] * u],
        ),
          (o = h));
      }
    }
  },
});
item('arvore', 'decoracao', 'Árvore', {
  params: { h: size('Altura', 4.5, 2, 12) },
  build: (i, e) => {
    (i.cyl(TRUNK, e.h * 0.025, e.h * 0.04, e.h * 0.5, 0, 0, 0, null, 9), foliage(i, 0, e.h * 0.68, 0, e.h * 0.32, 7));
  },
});
item('cerca', 'decoracao', 'Cerca viva', {
  params: { w: size('Comprimento', 2, 0.5, 20), h: size('Altura', 1, 0.4, 3, 0.1) },
  kg: (i) => i.w * 20,
  tag: 'muro ingles jardim',
  build: (i, e) => {
    let t = seeded(9);
    i.box(LEAF, e.w, e.h * 0.95, 0.3);
    let n = Math.round(e.w * e.h * 42);
    for (let s = 0; s < n; s++)
      i.sph(t() > 0.5 ? LEAF : LEAF_LIGHT, 0.09, (t() - 0.5) * e.w, 0.05 + t() * (e.h - 0.08), (t() > 0.5 ? 1 : -1) * 0.13, 1, 0.8, 0.8, 5);
  },
});
item('bandeirinhas', 'decoracao', 'Bandeirinhas', {
  params: { len: size('Comprimento', 8, 2, 30), h: size('Altura', 3.5, 2, 8) },
  kg: 3,
  tag: 'junina festa',
  build: (i, e) => {
    let t = Math.round(e.len * 3),
      n = (r) => [-e.len / 2 + e.len * r, e.h - Math.sin(PI * r) * e.len * 0.06, 0],
      s = [14239803, 15774761, 4165466, 4158645, 14711456];
    for (let r = 0; r < t; r++) {
      let a = n(r / t),
        o = n((r + 1) / t);
      i.bar(GREY, a, o, 0.006, 4);
      let l = a[0] + 0.04,
        c = o[0] - 0.04,
        h = (a[1] + o[1]) / 2,
        u = mat('fabric', s[r % 5]);
      i.tris(u, [
        [l, h, 0],
        [l, h - 0.32, 0],
        [(l + c) / 2, h - 0.22, 0],
        [l, h, 0],
        [(l + c) / 2, h - 0.22, 0],
        [c, h, 0],
        [c, h, 0],
        [(l + c) / 2, h - 0.22, 0],
        [c, h - 0.32, 0],
      ]);
    }
    for (let r of [-1, 1]) i.bar(WOOD_DARK, [(r * e.len) / 2, 0, 0], [(r * e.len) / 2, e.h, 0], 0.035, 7);
  },
});
item('arvorenatal', 'decoracao', 'Árvore de Natal', {
  params: { h: size('Altura', 3, 1, 12) },
  w: 80,
  kg: 40,
  build: (i, e) => {
    let t = seeded(2),
      n = e.h;
    i.cyl(TRUNK, n * 0.03, n * 0.03, n * 0.12);
    for (let s = 0; s < 6; s++) {
      let r = s / 6;
      i.cyl(s % 2 ? LEAF : mat('matte', 3105841), n * 0.05 * (1 - r), n * 0.3 * (1 - r * 0.85), n * 0.26, 0, n * (0.1 + r * 0.7), 0, null, 14);
    }
    for (let s = 0; s < 70; s++) {
      let r = t(),
        a = t() * 6.28,
        o = n * 0.27 * (1 - r * 0.93);
      i.sph(
        [mat('gloss*', 12137007), mat('metal', 13806414), GLOW][s % 3],
        n * (s % 3 === 2 ? 0.007 : 0.016),
        Math.cos(a) * o,
        n * (0.15 + r * 0.76),
        Math.sin(a) * o,
        1,
        1,
        1,
        7,
      );
    }
    i.sph(GLOW, n * 0.03, 0, n * 1.01, 0, 1, 1.4, 1, 6);
  },
});
item('presente', 'decoracao', 'Presente', {
  params: { s: size('Tamanho', 0.4, 0.15, 2, 0.05) },
  kg: 1,
  tag: 'natal caixa',
  build: (i, e) => {
    let t = e.s;
    (i.box(mat('matte*', 12137007), t, t * 0.8, t),
      i.box(mat('gloss', 13806414), t * 1.01, t * 0.81, t * 0.14),
      i.box(mat('gloss', 13806414), t * 0.14, t * 0.81, t * 1.01));
    for (let n of [-1, 1]) i.torus(mat('gloss', 13806414), t * 0.13, t * 0.03, n * t * 0.12, t * 0.88, 0, [0, 0, 0]);
  },
});
WALL = mat('matte*', 14999767);
item('parede', 'construcao', 'Parede', {
  params: {
    w: size('Comprimento', 4, 0.2, 60, 0.1),
    h: size('Altura', 3, 0.3, 12, 0.1),
    t: size('Espessura', 0.12, 0.05, 0.6, 0.01),
    op: choice('Abertura', 0, [
      [0, 'Nenhuma'],
      [1, 'Porta'],
      [2, 'Porta dupla'],
      [3, 'Janela'],
      [4, 'Vão livre'],
    ]),
    pos: size('Posição da abertura', 50, 0, 100, 5, '%'),
  },
  tag: 'muro porta janela sala',
  build: (i, e) => {
    if (!e.op) return i.box(WALL, e.w, e.h, e.t);
    let t = Math.min([0, 0.9, 1.8, 1.5, 2][e.op], e.w * 0.9),
      n = e.op === 3 ? Math.min(1, e.h * 0.35) : 0,
      s = Math.min(e.h * 0.95, e.op === 3 ? n + 1.1 : 2.1),
      r = -e.w / 2 + t / 2 + ((e.w - t) * e.pos) / 100,
      a = r - t / 2 + e.w / 2,
      o = e.w / 2 - r - t / 2;
    if (
      (a > 0.001 && i.box(WALL, a, e.h, e.t, -e.w / 2 + a / 2, 0, 0),
      o > 0.001 && i.box(WALL, o, e.h, e.t, e.w / 2 - o / 2, 0, 0),
      i.box(WALL, t, e.h - s, e.t, r, s, 0),
      n && i.box(WALL, t, n, e.t, r, 0, 0),
      e.op === 4)
    )
      return;
    let l = e.op === 3 ? mat('metal', 13948890) : WOOD_DARK,
      c = e.t + 0.04;
    for (let h of [-1, 1]) i.box(l, 0.05, s - n, c, r + h * (t / 2 - 0.025), n, 0);
    if ((i.box(l, t, 0.05, c, r, s - 0.05, 0), e.op === 3))
      (i.box(l, t, 0.05, c, r, n, 0), i.box(l, 0.04, s - n, c * 0.6, r, n, 0), i.box(GLASS, t - 0.1, s - n - 0.1, 0.01, r, n + 0.05, 0));
    else {
      let h = e.op;
      for (let u = 0; u < h; u++) {
        let d = (t - 0.1) / h,
          f = r - t / 2 + 0.05 + d * (u + 0.5);
        (i.box(mat('matte', 9068347), d - 0.01, s - 0.06, 0.04, f, 0.005, 0),
          i.sph(CHROME, 0.03, f + (h === 1 ? 1 : u ? -1 : 1) * (d / 2 - 0.08), 1.02, 0.045));
      }
    }
  },
});
item('divisoria', 'construcao', 'Divisória de stand', {
  params: { w: size('Largura', 3, 1, 12), h: size('Altura', 2.2, 1, 3, 0.1) },
  kg: (i) => i.w * 9,
  tag: 'octanorm feira',
  build: (i, e) => {
    let t = Math.max(1, Math.round(e.w));
    for (let n = 0; n <= t; n++) i.box(ALU, 0.04, e.h, 0.04, -e.w / 2 + (n * e.w) / t, 0, 0);
    for (let n of [0, e.h - 0.04]) i.box(mat('metal', 12830925), e.w, 0.04, 0.03, 0, n, 0);
    i.box(WHITE, e.w, e.h - 0.08, 0.008, 0, 0.04, 0);
  },
});
item('stand', 'construcao', 'Stand de feira', {
  params: { w: size('Largura', 3, 2, 12), d: size('Profundidade', 3, 2, 10), h: size('Altura', 2.2, 2, 4, 0.1) },
  kg: (i) => (i.w + 2 * i.d) * 10,
  w: 300,
  tag: 'octanorm expositor',
  screen: (i) => ({ w: i.w, h: 0.35, y: i.h + 0.02, z: i.d / 2 + 0.03, print: !0 }),
  build: (i, e) => {
    let t = e.w / 2,
      n = e.d / 2;
    (i.box(mat('fabric*', 5857384), e.w, 0.02, e.d), i.box(mat('matte', 15855852), e.w, e.h, 0.03, 0, 0, -n));
    for (let s of [-1, 1]) {
      i.box(mat('matte', 15855852), 0.03, e.h, e.d * 0.6, s * t, 0, -n + e.d * 0.3);
      for (let r of [-1, 1]) i.box(ALU, 0.05, e.h, 0.05, s * t, 0, r * n);
      i.box(STEEL, 0.04, 0.04, e.d, s * t, e.h - 0.04, 0);
    }
    i.box(WHITE, e.w + 0.05, 0.38, 0.04, 0, e.h - 0.17, n);
  },
});
item('coluna', 'construcao', 'Coluna', {
  params: {
    s: size('Largura', 0.4, 0.1, 2, 0.05),
    h: size('Altura', 4, 0.5, 14),
    f: choice('Forma', 0, [
      [0, 'Redonda'],
      [1, 'Quadrada'],
    ]),
  },
  tag: 'pilar',
  build: (i, e) => (e.f ? i.box(WALL, e.s, e.h, e.s) : i.cyl(WALL, e.s / 2, e.s / 2, e.h, 0, 0, 0, null, 28)),
});
item('laje', 'construcao', 'Laje / forro', {
  params: { w: size('Largura', 6, 1, 60), d: size('Profundidade', 6, 1, 60), y: size('Altura do chão', 3, 0, 14, 0.1) },
  tag: 'teto telhado',
  build: (i, e) => i.box(WALL, e.w, 0.12, e.d, 0, e.y, 0),
});
item('bloco', 'construcao', 'Bloco livre', {
  params: { w: size('Largura', 1, 0.05, 40, 0.05), h: size('Altura', 1, 0.05, 20, 0.05), d: size('Profundidade', 1, 0.05, 40, 0.05) },
  surface: !0,
  tag: 'cubo caixa',
  build: (i, e) => i.box(mat('matte*', 12172480), e.w, e.h, e.d),
});
item('homem', 'pessoas', 'Homem em pé', { tag: 'pessoa', color: 'Camisa', build: (i) => person(i, { tint: 1 }) });
item('mulher', 'pessoas', 'Mulher em pé', {
  tag: 'pessoa',
  color: 'Vestido',
  build: (i) => i.at(0, 0, 0, 0, () => person(i, { tint: 1, shirt: 12077666, dress: 1, long: 1, skin: 10117696 }), 0, 0, 0.95),
});
item('cantor', 'pessoas', 'Cantor(a)', {
  tag: 'artista vocal',
  color: 'Camisa',
  build: (i) => person(i, { tint: 1, pose: 'mic', shirt: 2303016, long: 1 }),
});
item('dj', 'pessoas', 'DJ / músico', {
  tag: 'artista',
  color: 'Camisa',
  build: (i) => {
    (person(i, { tint: 1, pose: 'play', shirt: 3421756 }), i.torus(BLACK, 0.125, 0.015, 0, 1.66, 0, [0, 0, 0], PI));
  },
});
item('sentado', 'pessoas', 'Pessoa sentada', { color: 'Camisa', build: (i) => person(i, { tint: 1, pose: 'sit', shirt: 5212770 }) });
item('publico', 'pessoas', 'Público', {
  params: {
    n: count('Pessoas', 60, 5, 400),
    w: size('Largura', 8, 2, 40),
    d: size('Profundidade', 5, 1, 40),
    cheer: choice('Animação', 1, [
      [0, 'Calmo'],
      [1, 'Braços erguidos'],
    ]),
  },
  tag: 'multidao plateia galera',
  build: (i, e) => {
    let t = seeded(12),
      n = Math.max(1, Math.round(Math.sqrt((e.n * e.w) / e.d))),
      s = Math.ceil(e.n / n);
    for (let r = 0; r < e.n; r++) {
      let a = (((r % n) + 0.5 + (t() - 0.5) * 0.55) / n) * e.w - e.w / 2,
        o = ((((r / n) | 0) + 0.5 + (t() - 0.5) * 0.55) / s) * e.d - e.d / 2;
      i.at(a, 0, o, PI + (t() - 0.5) * 0.7, () => person(i, randomPerson(t, e.cheer && t() > 0.6 ? 'cheer' : '')), 0, 0, 0.92 + t() * 0.14);
    }
  },
});
item('grade', 'seguranca', 'Grade de contenção', {
  params: { w: size('Comprimento', 2, 1, 30) },
  kg: (i) => i.w * 8,
  tag: 'disciplinador',
  build: (i, e) => {
    let t = Math.max(1, Math.round(e.w / 2)),
      n = e.w / t;
    for (let s = 0; s < t; s++)
      i.at(-e.w / 2 + (s + 0.5) * n, 0, 0, 0, () => {
        for (let a of [0.2, 1.1]) i.bar(ALU, [-n / 2 + 0.03, a, 0], [n / 2 - 0.03, a, 0], 0.019, 6);
        for (let a of [-1, 1])
          (i.bar(ALU, [a * (n / 2 - 0.03), 0.05, 0], [a * (n / 2 - 0.03), 1.1, 0], 0.019, 6),
            i.bar(ALU, [a * (n / 2 - 0.25), 0.02, -0.28], [a * (n / 2 - 0.25), 0.02, 0.28], 0.018, 6),
            i.bar(ALU, [a * (n / 2 - 0.25), 0.02, 0], [a * (n / 2 - 0.25), 0.2, 0], 0.018, 6));
        let r = Math.round(n / 0.14);
        for (let a = 1; a < r; a++) i.bar(ALU, [-n / 2 + (a * n) / r, 0.2, 0], [-n / 2 + (a * n) / r, 1.1, 0], 0.008, 4);
      });
  },
});
item('barricada', 'seguranca', 'Barricada de palco', {
  params: { w: size('Comprimento', 6, 1, 40, 1) },
  kg: (i) => i.w * 45,
  tag: 'mojo',
  build: (i, e) => {
    for (let t = 0; t < e.w; t++)
      i.at(-e.w / 2 + 0.5 + t, 0, 0, 0, () => {
        (i.box(ALU, 0.98, 1.1, 0.04, 0, 0.03, 0.05), i.box(ALU, 0.98, 0.03, 1.1, 0, 0, -0.45));
        for (let n of [-0.45, 0.45]) i.bar(STEEL, [n, 0.03, -0.95], [n, 1.05, 0.02], 0.02);
        i.box(STEEL, 0.98, 0.04, 0.12, 0, 1.13, 0.04);
      });
  },
});
item('tapume', 'seguranca', 'Fechamento metálico', {
  params: { w: size('Comprimento', 6, 2, 60), h: size('Altura', 2.2, 1.5, 3, 0.1) },
  kg: (i) => i.w * 14,
  tag: 'placa',
  build: (i, e) => {
    let t = Math.round(e.w * 5);
    i.box(ALU, e.w, e.h, 0.015);
    for (let n = 0; n <= t; n++) i.box(mat('metal', 10396842), 0.05, e.h, 0.04, -e.w / 2 + (n * e.w) / t, 0, 0);
  },
});
item('unifila', 'seguranca', 'Unifila', {
  params: { w: size('Comprimento', 4, 1, 20) },
  kg: (i) => i.w * 6,
  tag: 'fila organizador',
  color: 'Fita',
  build: (i, e) => {
    let t = Math.max(1, Math.round(e.w / 2));
    for (let n = 0; n <= t; n++) {
      let s = -e.w / 2 + (n * e.w) / t;
      (i.cyl(CHROME, 0.16, 0.17, 0.03, s), i.cyl(CHROME, 0.03, 0.03, 0.95, s));
    }
    i.box(mat('fabric*', 10363952), e.w, 0.05, 0.006, 0, 0.86, 0);
  },
});
item('banheiro', 'seguranca', 'Banheiro químico', {
  kg: 90,
  tag: 'sanitario wc',
  build: (i) => {
    (i.box(DARK, 1.15, 0.12, 1.15),
      i.box(mat('matte*', 3110056), 1.1, 2.05, 1.1, 0, 0.12, 0),
      i.box(mat('matte', 15133678), 0.8, 1.85, 0.02, 0, 0.17, 0.555),
      i.box(mat('matte', 15133678), 1.14, 0.12, 1.14, 0, 2.15, 0),
      i.box(DARK, 0.05, 0.12, 0.03, 0.32, 1.05, 0.575));
  },
});
item('extintor', 'seguranca', 'Extintor', {
  kg: 9,
  build: (i) => {
    (i.cyl(mat('gloss*', 12724772), 0.085, 0.085, 0.45, 0, 0.02, 0),
      i.sph(mat('gloss*', 12724772), 0.085, 0, 0.47, 0, 1, 0.6, 1),
      i.cyl(BLACK, 0.02, 0.025, 0.08, 0, 0.51, 0),
      i.box(BLACK, 0.03, 0.02, 0.14, 0, 0.58, 0.03),
      i.bar(BLACK, [0.03, 0.55, 0.02], [0.1, 0.2, 0.05], 0.012));
  },
});
item('cone', 'seguranca', 'Cone', {
  kg: 3,
  build: (i) => {
    (i.box(mat('matte*', 15230762), 0.38, 0.03, 0.38),
      i.cyl(mat('matte*', 15230762), 0.03, 0.14, 0.7, 0, 0.03, 0),
      i.cyl(mat('matte', 16777215), 0.075, 0.1, 0.14, 0, 0.32, 0));
  },
});
item('portal', 'seguranca', 'Detector de metais', {
  w: 40,
  kg: 60,
  tag: 'portico acesso',
  build: (i) => {
    for (let e of [-1, 1]) i.box(mat('matte*', 12172996), 0.12, 2.2, 0.55, e * 0.46, 0, 0);
    (i.box(mat('matte*', 12172996), 1.04, 0.22, 0.55, 0, 2.05, 0), i.box(mat('glow', 4446586), 0.25, 0.05, 0.01, 0, 2.13, 0.28));
  },
});
item('saida', 'seguranca', 'Placa de saída', {
  params: { h: size('Altura', 2.4, 1, 5, 0.1) },
  w: 6,
  kg: 2,
  tag: 'emergencia',
  color: !1,
  label: { kind: 'panel', w: 0.7, h: 0.28, y: (i) => i.h, z: 0.03, bg: '#0f8a4b', fg: '#ffffff', text: 'SAÍDA' },
  build: (i, e) => {
    (i.box(mat('matte', 1018443), 0.74, 0.32, 0.05, 0, e.h - 0.16, 0),
      i.bar(STEEL, [0, 0, -0.02], [0, e.h - 0.16, -0.02], 0.02),
      i.cyl(STEEL, 0.18, 0.2, 0.03));
  },
});
item('carro', 'veiculos', 'Carro', {
  kg: 1200,
  build: (i) => {
    let e = mat('gloss*', 10463409);
    (i.extrude(
      e,
      [
        [-2, 0.3],
        [2, 0.3],
        [2.05, 0.62],
        [1.9, 0.82],
        [0.95, 0.92],
        [-1.75, 0.95],
        [-2.05, 0.85],
      ],
      1.72,
      0,
      0,
      0,
      [0, -PI / 2, 0],
    ),
      i.extrude(
        mat('gloss', 1909545),
        [
          [1, 0.9],
          [0.3, 1.4],
          [-1.05, 1.42],
          [-1.75, 0.94],
        ],
        1.48,
        0,
        0,
        0,
        [0, -PI / 2, 0],
      ),
      i.extrude(
        e,
        [
          [0.28, 1.4],
          [0.15, 1.46],
          [-0.95, 1.47],
          [-1.08, 1.41],
        ],
        1.44,
        0,
        0,
        0,
        [0, -PI / 2, 0],
      ));
    for (let t of [-0.8, 0.8]) for (let n of [-1.25, 1.3]) wheel(i, t, n);
    for (let t of [-1, 1])
      (i.box(mat('matte', 16777215), 0.35, 0.12, 0.05, t * 0.62, 0.62, 2), i.box(mat('matte', 11018272), 0.3, 0.12, 0.05, t * 0.65, 0.68, -2.03));
  },
});
item('van', 'veiculos', 'Van', {
  kg: 2100,
  tag: 'furgao',
  build: (i) => {
    let e = mat('gloss*', 15527663);
    (i.extrude(
      e,
      [
        [-2.6, 0.35],
        [2.6, 0.35],
        [2.65, 0.95],
        [2.1, 1.25],
        [1.45, 2.15],
        [1.1, 2.35],
        [-2.6, 2.4],
      ],
      1.95,
      0,
      0,
      0,
      [0, -PI / 2, 0],
    ),
      i.box(mat('gloss', 1909545), 1.7, 0.06, 1.05, 0, 1.68, 1.82, [0.95, 0, 0]));
    for (let t of [-1, 1]) i.box(mat('gloss', 1909545), 0.02, 0.55, 0.8, t * 0.98, 1.4, 1.1);
    for (let t of [-0.88, 0.88]) for (let n of [-1.7, 1.7]) wheel(i, t, n, 0.36);
  },
});
item('caminhao', 'veiculos', 'Caminhão baú', {
  params: { len: size('Baú', 7, 4, 14) },
  kg: 9e3,
  tag: 'carga truck',
  build: (i, e) => {
    let t = e.len / 2;
    (i.box(mat('matte*', 15527663), 2.5, 2.6, e.len, 0, 1.1, -1),
      i.box(DARK, 0.9, 0.25, e.len + 2.2, 0, 0.75, 0),
      i.extrude(
        mat('gloss', 3105448),
        [
          [-0.95, 0.5],
          [0.95, 0.5],
          [1, 1.5],
          [0.7, 2.7],
          [-0.95, 2.8],
        ],
        2.4,
        0,
        0,
        t + 0.1,
        [0, -PI / 2, 0],
      ),
      i.box(mat('gloss', 1909545), 2.1, 0.85, 0.04, 0, 1.68, t + 0.98, [-0.25, 0, 0]));
    for (let n of [-1.05, 1.05]) (wheel(i, n, t + 0.2, 0.5, 0.3), wheel(i, n, -t + 0.4, 0.5, 0.3), e.len > 6 && wheel(i, n, -t + 1.55, 0.5, 0.3));
  },
});
item('gerador', 'veiculos', 'Gerador', {
  params: { kva: count('Potência (kVA)', 180, 20, 1e3) },
  kg: (i) => 700 + i.kva * 9,
  tag: 'energia',
  build: (i, e) => {
    (i.box(DARK, 1.2, 0.2, 3.2), i.box(mat('matte*', 14725690), 1.15, 1.5, 3.1, 0, 0.2, 0));
    for (let t = 0; t < 6; t++) i.box(DARK, 0.8, 0.05, 0.02, 0, 0.6 + t * 0.14, 1.555);
    (i.box(DARK, 0.02, 0.5, 0.6, 0.58, 0.9, -0.8), i.cyl(STEEL, 0.06, 0.06, 0.35, 0.25, 1.7, -1.1));
  },
});
item('foodtruck', 'veiculos', 'Food truck', {
  kg: 2800,
  w: 5e3,
  tag: 'comida lanche',
  build: (i) => {
    let e = mat('gloss*', 14243647);
    (i.box(e, 2.1, 1.9, 3.8, 0, 0.5, -0.5),
      i.extrude(
        e,
        [
          [-0.6, 0.5],
          [0.9, 0.5],
          [0.95, 1.1],
          [0.45, 1.3],
          [0.1, 2.1],
          [-0.6, 2.2],
        ],
        2.05,
        0,
        0,
        1.8,
        [0, -PI / 2, 0],
      ),
      i.box(mat('glow', 16769712), 0.02, 0.8, 2.2, 1.05, 1.2, -0.6),
      i.box(CHROME, 0.4, 0.04, 2.3, 1.22, 1.15, -0.6),
      i.quad(mat('fabric', 16052196), [1.05, 2.2, -1.8], [1.05, 2.2, 0.6], [2, 2, 0.6], [2, 2, -1.8]),
      i.box(mat('gloss', 1909545), 1.8, 0.75, 0.03, 0, 1.34, 2.08, [-0.42, 0, 0]));
    for (let t of [-0.92, 0.92]) for (let n of [-1.5, 1.8]) wheel(i, t, n, 0.36);
  },
});
item('demarcacao', 'anotacoes', 'Área demarcada', {
  params: { w: size('Largura', 3, 0.5, 40), d: size('Profundidade', 3, 0.5, 40) },
  note: !0,
  tag: 'stand feira box numero',
  color: 'Linha',
  label: { kind: 'floor', text: '1' },
  build: (i, e) => {
    let t = mat('flat*', 16777215),
      n = 0.05;
    for (let s of [-1, 1]) (i.box(t, e.w, 0.006, n, 0, 0, s * (e.d / 2 - n / 2)), i.box(t, n, 0.006, e.d, s * (e.w / 2 - n / 2), 0, 0));
  },
});
item('etiqueta', 'anotacoes', 'Etiqueta de texto', {
  params: { h: size('Altura', 2.2, 0.2, 12, 0.1), s: size('Tamanho', 0.4, 0.1, 2, 0.1) },
  note: !0,
  color: 'Haste',
  label: { kind: 'sprite', text: 'Texto' },
  build: (i, e) => {
    (i.bar(mat('flat*', 6021285), [0, 0, 0], [0, e.h - e.s / 2, 0], 0.012, 5), i.cyl(mat('flat*', 6021285), 0.06, 0.06, 0.01));
  },
});
item('cota', 'anotacoes', 'Cota', {
  params: { len: size('Medida', 2, 0.05, 100, 0.01) },
  note: !0,
  tag: 'medida regua',
  color: 'Linha',
  label: { kind: 'cota' },
  build: (i, e) => {
    let t = mat('flat*', 16765514);
    i.bar(t, [-e.len / 2, 0.02, 0], [e.len / 2, 0.02, 0], 0.012, 5);
    for (let n of [-1, 1]) i.bar(t, [(n * e.len) / 2, 0.02, -0.12], [(n * e.len) / 2, 0.02, 0.12], 0.012, 5);
  },
});
((CATALOG = ITEMS), (CATALOG_LIST = Object.values(ITEMS)));
((valueOrFn = (i, e) => (typeof i == 'function' ? i(e) : i || 0)),
  (watts = (i) => i.watts ?? Math.round(valueOrFn(ITEMS[i.type]?.w, i.params))),
  (kilos = (i) => i.kg ?? Math.round(valueOrFn(ITEMS[i.type]?.kg, i.params) * 10) / 10),
  (cache = new Map()));

export { CATALOG, CATALOG_LIST, CATEGORIES, cleanParams, defaults, geometryOf, summary, watts, kilos };

import * as THREE from 'three';

/**
 * Pièces d'architecture des immeubles, aux cotes réelles (mètres).
 *
 * Tout ce qu'on voit d'une façade est ici en volume : tableaux en retrait,
 * moulures, appuis, menuiseries à petits bois, volets à lames, portes à
 * panneaux, devantures, corniches profilées, faîtières, souches. Les pièces
 * répétées (fenêtres, volets, portes…) sont instanciées par `houses.ts`.
 *
 * Repère d'une pièce : le nu du mur est en z = 0, la rue en +z, y vers le haut.
 */

/** Accumulateur de faces : positions, normales et UV en mètres, sans index. */
export class Geo {
  p: number[] = []; n: number[] = []; u: number[] = [];
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3();

  /** Quadrilatère a, b, c, d (sens direct vu de l'extérieur) ; UV en mètres le long de ab et ad. */
  quad(a: number[], b: number[], c: number[], d: number[], uv?: [number, number][]) {
    this.a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); this.b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const w = this.a.length(), h = this.b.length();
    this.c.crossVectors(this.a, this.b);
    if (this.c.lengthSq() < 1e-14) this.c.set(c[0] - b[0], c[1] - b[1], c[2] - b[2]).cross(this.b).negate();
    this.c.normalize();
    const t = uv ?? [[0, 0], [w, 0], [w, h], [0, h]];
    for (const [v, k] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]] as [number[], number][]) {
      this.p.push(v[0], v[1], v[2]); this.n.push(this.c.x, this.c.y, this.c.z); this.u.push(t[k][0], t[k][1]);
    }
    return this;
  }
  tri(a: number[], b: number[], c: number[], uv: [number, number][]) {
    this.a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); this.b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    this.c.crossVectors(this.a, this.b).normalize();
    [a, b, c].forEach((v, k) => { this.p.push(v[0], v[1], v[2]); this.n.push(this.c.x, this.c.y, this.c.z); this.u.push(uv[k][0], uv[k][1]); });
    return this;
  }
  /** Pavé [x0, x1] × [y0, y1] × [z0, z1] ; `skip` : faces cachées à ne pas dessiner. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = '') {
    const o = (x: number, y: number): [number, number] => [x, y];
    if (!skip.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [o(x0, y0), o(x1, y0), o(x1, y1), o(x0, y1)]);
    if (!skip.includes('b')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [o(-x1, y0), o(-x0, y0), o(-x0, y1), o(-x1, y1)]);
    if (!skip.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [o(z0, y0), o(z1, y0), o(z1, y1), o(z0, y1)]);
    if (!skip.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [o(-z1, y0), o(-z0, y0), o(-z0, y1), o(-z1, y1)]);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [o(x0, -z1), o(x1, -z1), o(x1, -z0), o(x0, -z0)]);
    if (!skip.includes('d')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [o(x0, z0), o(x1, z0), o(x1, z1), o(x0, z1)]);
    return this;
  }
  /** Moulure : profil [saillie, hauteur] de bas en haut, tendu de x0 à x1 ; retours d'about compris. */
  bar(profile: [number, number][], x0: number, x1: number, z = 0, y = 0) {
    let v = 0;
    for (let i = 0; i < profile.length - 1; i++) {
      const [d0, h0] = profile[i], [d1, h1] = profile[i + 1], l = Math.hypot(d1 - d0, h1 - h0);
      this.quad([x0 - d0, y + h0, z + d0], [x1 + d0, y + h0, z + d0], [x1 + d1, y + h1, z + d1], [x0 - d1, y + h1, z + d1], [[x0, v], [x1, v], [x1, v + l], [x0, v + l]]);
      this.quad([x0 - d0, y + h0, z], [x0 - d0, y + h0, z + d0], [x0 - d1, y + h1, z + d1], [x0 - d1, y + h1, z], [[0, v], [d0, v], [d1, v + l], [0, v + l]]);
      this.quad([x1 + d0, y + h0, z + d0], [x1 + d0, y + h0, z], [x1 + d1, y + h1, z], [x1 + d1, y + h1, z + d1], [[0, v], [d0, v], [d1, v + l], [0, v + l]]);
      v += l;
    }
    return this;
  }
  /** Même moulure, sur les quatre côtés d'un bâtiment w × d centré à l'origine, d'équerre aux angles. */
  ring(profile: [number, number][], w: number, d: number, y = 0) {
    let v = 0;
    for (let i = 0; i < profile.length - 1; i++) {
      const [o0, h0] = profile[i], [o1, h1] = profile[i + 1], l = Math.hypot(o1 - o0, h1 - h0);
      const P = (o: number, h: number) => { const x = w / 2 + o, z = d / 2 + o; return [[-x, y + h, z], [x, y + h, z], [x, y + h, -z], [-x, y + h, -z]]; };
      const A = P(o0, h0), B = P(o1, h1);
      for (let k = 0; k < 4; k++) { const m = (k + 1) % 4, L = k % 2 ? d : w; this.quad(A[k], A[m], B[m], B[k], [[0, v], [L, v], [L, v + l], [0, v + l]]); }
      v += l;
    }
    return this;
  }
  /** Tube le long d'une ligne brisée (gouttière, ferronnerie, descente d'eau). */
  tube(pts: number[][], r: number, sides = 6) {
    const P = pts.map((q) => new THREE.Vector3(q[0], q[1], q[2]));
    const up = new THREE.Vector3(), s = new THREE.Vector3(), t = new THREE.Vector3(), dir = new THREE.Vector3();
    const rings = P.map((q, i) => {
      dir.copy(P[Math.min(P.length - 1, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
      up.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0); s.crossVectors(dir, up).normalize(); t.crossVectors(s, dir);
      return Array.from({ length: sides }, (_, k) => { const a = (k / sides) * Math.PI * 2; const nn = s.clone().multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a)); return { v: q.clone().addScaledVector(nn, r), n: nn }; });
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) {
      const m = (k + 1) % sides, a = rings[i][m], b = rings[i][k], c = rings[i + 1][k], d = rings[i + 1][m];
      for (const q of [a, b, c, a, c, d]) { this.p.push(q.v.x, q.v.y, q.v.z); this.n.push(q.n.x, q.n.y, q.n.z); this.u.push(k * 0.05, q.v.y); }
    }
    return this;
  }
  add(o: Geo) { for (const k of ['p', 'n', 'u'] as const) for (let i = 0; i < o[k].length; i++) this[k].push(o[k][i]); return this; }
  move(m: THREE.Matrix4) {
    const nm = new THREE.Matrix3().getNormalMatrix(m), v = this.a;
    for (let i = 0; i < this.p.length; i += 3) {
      v.set(this.p[i], this.p[i + 1], this.p[i + 2]).applyMatrix4(m); this.p[i] = v.x; this.p[i + 1] = v.y; this.p[i + 2] = v.z;
      v.set(this.n[i], this.n[i + 1], this.n[i + 2]).applyMatrix3(nm).normalize(); this.n[i] = v.x; this.n[i + 1] = v.y; this.n[i + 2] = v.z;
    }
    return this;
  }
  get empty() { return this.p.length === 0; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  }
}

/** Rôles des pièces : à chacun sa matière. */
export type Role = 'trim' | 'frame' | 'glass' | 'iron' | 'leaf';
export type Piece = Partial<Record<Role, THREE.BufferGeometry>>;

/** Baie : largeur et hauteur du trou dans le mur, profondeur du tableau. */
export const WIN = { w: 1.04, h: 1.72, deep: 0.17 };
export const DOOR = { w: 1.2, h: 2.72, deep: 0.24 };

/** Tableau de la baie : les quatre faces dans l'épaisseur du mur. */
function reveal(g: Geo, w: number, h: number, deep: number, bottom = true) {
  const x = w / 2;
  g.quad([-x, 0, 0], [-x, 0, -deep], [-x, h, -deep], [-x, h, 0]);
  g.quad([x, 0, -deep], [x, 0, 0], [x, h, 0], [x, h, -deep]);
  g.quad([-x, h, -deep], [x, h, -deep], [x, h, 0], [-x, h, 0]);
  if (bottom) g.quad([-x, 0, 0], [x, 0, 0], [x, 0, -deep], [-x, 0, -deep]);
}

/** Encadrement mouluré : deux jambages et un linteau, à deux ressauts. */
function surround(g: Geo, w: number, h: number, b: number, s: number) {
  const x = w / 2, i = 0.035;
  for (const k of [-1, 1]) {
    const a = k < 0 ? -x - b : x, c = k < 0 ? -x : x + b;
    g.box(a, c, 0, h, -0.01, s, 'bd');
    g.box(k < 0 ? a : c - i, k < 0 ? a + i : c, 0, h + b, s, s + 0.018, 'bd');
  }
  g.box(-x - b, x + b, h, h + b, -0.01, s, 'b');
  g.box(-x - b, x + b, h + b - i, h + b, s, s + 0.018, 'b');
}

/** Un vantail : montants, traverses, petits bois ; vitrage à part. */
function sash(f: Geo, x0: number, x1: number, y0: number, y1: number, z: number, panes: number, st = 0.052) {
  const t = 0.045;
  f.box(x0, x0 + st, y0, y1, z - t, z, 'b'); f.box(x1 - st, x1, y0, y1, z - t, z, 'b');
  f.box(x0 + st, x1 - st, y0, y0 + st * 1.5, z - t, z, 'blr'); f.box(x0 + st, x1 - st, y1 - st, y1, z - t, z, 'blr');
  for (let k = 1; k < panes; k++) { const y = y0 + ((y1 - y0) * k) / panes; f.box(x0 + st, x1 - st, y - 0.013, y + 0.013, z - t, z - 0.008, 'blr'); }
}

/** Fenêtre à la française : tableau, encadrement, appui, deux vantaux à petits bois. */
export function windowPiece(style: 'plain' | 'moulded' | 'cornice'): Piece {
  const { w, h, deep } = WIN, x = w / 2, trim = new Geo(), frame = new Geo(), glass = new Geo();
  reveal(trim, w, h, deep);
  if (style !== 'plain') surround(trim, w, h, 0.13, 0.03);
  // appui en saillie, en pente, avec larmier
  trim.bar([[0, -0.13], [0.05, -0.13], [0.06, -0.1], [0.12, -0.09], [0.125, -0.02], [0, 0.012]], -x - (style === 'plain' ? 0.06 : 0.13), x + (style === 'plain' ? 0.06 : 0.13));
  if (style === 'cornice') trim.bar([[0, 0], [0.04, 0], [0.05, 0.05], [0.1, 0.07], [0.12, 0.1], [0.12, 0.13], [0, 0.17]], -x - 0.1, x + 0.1, 0, h + 0.15);
  const z = -deep + 0.075;
  // dormant, puis les vantaux
  frame.box(-x, -x + 0.045, 0, h, z - 0.07, z, 'bl'); frame.box(x - 0.045, x, 0, h, z - 0.07, z, 'br');
  frame.box(-x, x, h - 0.05, h, z - 0.07, z, 'bt'); frame.box(-x, x, 0, 0.05, z - 0.07, z + 0.012, 'bd');
  sash(frame, -x + 0.045, -0.004, 0.05, h - 0.05, z + 0.012, 3); sash(frame, 0.004, x - 0.045, 0.05, h - 0.05, z + 0.012, 3);
  frame.box(-0.03, 0.03, 0.05, h - 0.05, z + 0.012, z + 0.028, 'b');
  glass.quad([-x + 0.05, 0.05, z - 0.02], [x - 0.05, 0.05, z - 0.02], [x - 0.05, h - 0.05, z - 0.02], [-x + 0.05, h - 0.05, z - 0.02], [[-x, 0], [x, 0], [x, h], [-x, h]]);
  return { trim: trim.build(), frame: frame.build(), glass: glass.build() };
}

/** Volet battant ouvert contre le mur, gonds côté baie (x = 0), large de 0,5 m : cadre et lames inclinées. */
export function shutterPiece(slats: number): THREE.BufferGeometry {
  const g = new Geo(), w = 0.5, h = WIN.h - 0.02, z0 = 0.045, z1 = 0.08, s = 0.055;
  g.box(0, s, 0, h, z0, z1); g.box(w - s, w, 0, h, z0, z1);
  const rails = [[0, 0.1], [h * 0.46, h * 0.46 + 0.07], [h - 0.075, h]];
  rails.forEach(([a, b]) => g.box(s, w - s, a, b, z0, z1, 'lr'));
  for (const [a, b] of [[rails[0][1], rails[1][0]], [rails[1][1], rails[2][0]]]) {
    const n = Math.round((slats * (b - a)) / h), p = (b - a) / n;
    for (let k = 0; k < n; k++) {
      const y = a + k * p;
      // lame : le bord haut rentre, le bord bas sort
      g.quad([s, y - 0.008, z1 - 0.004], [w - s, y - 0.008, z1 - 0.004], [w - s, y + p * 0.95, z0 + 0.006], [s, y + p * 0.95, z0 + 0.006]);
      g.quad([s, y - 0.016, z1 - 0.012], [w - s, y - 0.016, z1 - 0.012], [w - s, y - 0.008, z1 - 0.004], [s, y - 0.008, z1 - 0.004]);
    }
    g.quad([s, a, z0 + 0.002], [w - s, a, z0 + 0.002], [w - s, b, z0 + 0.002], [s, b, z0 + 0.002]);
  }
  // pentures et arrêt
  for (const y of [0.16, h - 0.2]) g.box(-0.03, 0.2, y, y + 0.035, z1, z1 + 0.006, 'b');
  return g.build();
}

/** Garde-corps de fenêtre en ferronnerie : barreaux, main courante, volutes. */
export function railPiece(w = WIN.w + 0.1): THREE.BufferGeometry {
  const g = new Geo(), x = w / 2, z = 0.09, h = 0.86, n = Math.round(w / 0.105);
  g.box(-x, x, h, h + 0.03, z - 0.02, z + 0.02); g.box(-x, x, 0.08, 0.1, z - 0.008, z + 0.008); g.box(-x, x, h - 0.17, h - 0.155, z - 0.008, z + 0.008);
  for (let k = 0; k <= n; k++) { const a = -x + (w * k) / n; g.box(a - 0.007, a + 0.007, 0.08, h - 0.155, z - 0.007, z + 0.007, 'td'); }
  for (let k = 0; k < n; k++) {
    const cx = -x + (w * (k + 0.5)) / n, cy = h - 0.078, r = Math.min(0.05, w / n / 2);
    g.tube(Array.from({ length: 9 }, (_, i) => [cx + Math.cos((i / 8) * Math.PI * 2) * r, cy + Math.sin((i / 8) * Math.PI * 2) * 0.07, z]), 0.006, 4);
  }
  for (const k of [-x, x]) g.box(k - 0.01, k + 0.01, 0.06, h + 0.03, 0, z, 'b');
  return g.build();
}

/** Porte d'immeuble : tableau, encadrement à corniche, imposte vitrée, vantail à trois panneaux. */
export function doorPiece(): Piece {
  const { w, h, deep } = DOOR, x = w / 2, trim = new Geo(), leaf = new Geo(), glass = new Geo(), iron = new Geo();
  reveal(trim, w, h, deep, false);
  surround(trim, w, h, 0.17, 0.045);
  trim.bar([[0, 0], [0.05, 0], [0.06, 0.05], [0.12, 0.08], [0.15, 0.12], [0.15, 0.16], [0, 0.21]], -x - 0.14, x + 0.14, 0, h + 0.19);
  trim.box(-x - 0.12, x + 0.12, 0, 0.14, -deep, 0.2, 'bd');                       // seuil
  const z = -deep + 0.06, top = 2.16;
  leaf.box(-x, -x + 0.07, 0.14, h, z - 0.05, z + 0.03, 'bl'); leaf.box(x - 0.07, x, 0.14, h, z - 0.05, z + 0.03, 'br');
  leaf.box(-x, x, h - 0.07, h, z - 0.05, z + 0.03, 'bt'); leaf.box(-x + 0.07, x - 0.07, top, top + 0.08, z - 0.05, z + 0.03, 'blr');
  glass.quad([-x + 0.07, top + 0.08, z], [x - 0.07, top + 0.08, z], [x - 0.07, h - 0.07, z], [-x + 0.07, h - 0.07, z], [[-0.5, 1], [0.5, 1], [0.5, 1.4], [-0.5, 1.4]]);
  for (let k = -2; k <= 2; k++) iron.box(k * 0.18 - 0.008, k * 0.18 + 0.008, top + 0.08, h - 0.07, z + 0.008, z + 0.022, 'btd');
  const a = -x + 0.07, b = x - 0.07;
  leaf.quad([a, 0.14, z - 0.012], [b, 0.14, z - 0.012], [b, top, z - 0.012], [a, top, z - 0.012]);
  const cols: [number, number][] = [[a, -0.005], [0.005, b]];
  for (const [l, r] of cols) {
    const s = 0.075;
    leaf.box(l, l + s, 0.14, top, z - 0.012, z + 0.012, 'btd'); leaf.box(r - s, r, 0.14, top, z - 0.012, z + 0.012, 'btd');
    const R: [number, number][] = [[0.14, 0.32], [0.82, 0.92], [1.55, 1.63], [top - 0.09, top]];
    R.forEach(([c, d]) => leaf.box(l + s, r - s, c, d, z - 0.012, z + 0.012, 'blr'));
    for (let k = 0; k < 3; k++) {
      // panneau en relief, chanfreiné
      const y0 = R[k][1] + 0.025, y1 = R[k + 1][0] - 0.025, x0 = l + s + 0.02, x1 = r - s - 0.02, m = 0.03, zz = z - 0.012, zp = z + 0.004;
      leaf.quad([x0 + m, y0 + m, zp], [x1 - m, y0 + m, zp], [x1 - m, y1 - m, zp], [x0 + m, y1 - m, zp]);
      leaf.quad([x0, y0, zz], [x1, y0, zz], [x1 - m, y0 + m, zp], [x0 + m, y0 + m, zp]); leaf.quad([x1, y1, zz], [x0, y1, zz], [x0 + m, y1 - m, zp], [x1 - m, y1 - m, zp]);
      leaf.quad([x0, y1, zz], [x0, y0, zz], [x0 + m, y0 + m, zp], [x0 + m, y1 - m, zp]); leaf.quad([x1, y0, zz], [x1, y1, zz], [x1 - m, y1 - m, zp], [x1 - m, y0 + m, zp]);
    }
  }
  iron.add(sphere(0.032, 0.09, 1.12, z + 0.045)); iron.box(-0.3, -0.14, 1.2, 1.25, z + 0.012, z + 0.02, 'b');
  return { trim: trim.build(), leaf: leaf.build(), glass: glass.build(), iron: iron.build() };
}

function sphere(r: number, x: number, y: number, z: number): Geo {
  const g = new Geo(), s = new THREE.SphereGeometry(r, 10, 7).toNonIndexed();
  g.p = Array.from(s.getAttribute('position').array); g.n = Array.from(s.getAttribute('normal').array); g.u = Array.from(s.getAttribute('uv').array);
  return g.move(new THREE.Matrix4().makeTranslation(x, y, z));
}

/** Mur percé : un rectangle w × h et ses baies [x0, x1, y0, y1], UV en mètres. */
export function pierced(g: Geo, x0: number, x1: number, y0: number, y1: number, z: number, holes: [number, number, number, number][], flip = false) {
  const uniq = (l: number[]) => [...new Set(l.map((v) => +v.toFixed(4)))].sort((a, b) => a - b);
  const xs = uniq([x0, x1, ...holes.flatMap((h) => [h[0], h[1]])]).filter((v) => v >= x0 - 1e-4 && v <= x1 + 1e-4);
  const ys = uniq([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])]).filter((v) => v >= y0 - 1e-4 && v <= y1 + 1e-4);
  for (let j = 0; j < ys.length - 1; j++) {
    let run: number | null = null;
    const cy = (ys[j] + ys[j + 1]) / 2;
    for (let i = 0; i < xs.length; i++) {
      const open = i === xs.length - 1 || holes.some((h) => (xs[i] + xs[i + 1]) / 2 > h[0] && (xs[i] + xs[i + 1]) / 2 < h[1] && cy > h[2] && cy < h[3]);
      if (!open && run === null) run = xs[i];
      if (open && run !== null) {
        const a = run, b = xs[i], uv: [number, number][] = [[a, ys[j]], [b, ys[j]], [b, ys[j + 1]], [a, ys[j + 1]]];
        if (flip) g.quad([-a, ys[j], -z], [-b, ys[j], -z], [-b, ys[j + 1], -z], [-a, ys[j + 1], -z], uv);
        else g.quad([a, ys[j], z], [b, ys[j], z], [b, ys[j + 1], z], [a, ys[j + 1], z], uv);
        run = null;
      }
    }
  }
}

/**
 * Toit : profil [z, y] d'une rive à l'autre (avant vers arrière), tendu le long
 * de x. UV en mètres, v montant vers le faîte pour que les rangs de tuiles
 * suivent la pente. Rend aussi la forme du pignon.
 */
export function roofShell(g: Geo, prof: [number, number][], w: number, over: number, thick = 0.07) {
  const x = w / 2 + over, peak = prof.reduce((m, q, i) => (q[1] > prof[m][1] ? i : m), 0);
  let run = 0;
  const vs = prof.map((q, i) => { if (i) run += Math.hypot(q[0] - prof[i - 1][0], q[1] - prof[i - 1][1]); return run; });
  for (let i = 0; i < prof.length - 1; i++) {
    const [z0, y0] = prof[i], [z1, y1] = prof[i + 1];
    const v = (k: number) => (i < peak ? vs[k] : vs[prof.length - 1] - vs[k]);
    g.quad([-x, y0, z0], [x, y0, z0], [x, y1, z1], [-x, y1, z1], [[0, v(i)], [2 * x, v(i)], [2 * x, v(i + 1)], [0, v(i + 1)]]);
    // rives : l'épaisseur du toit
    g.quad([x, y0 - thick, z0], [x, y1 - thick, z1], [x, y1, z1], [x, y0, z0]); g.quad([-x, y1 - thick, z1], [-x, y0 - thick, z0], [-x, y0, z0], [-x, y1, z1]);
  }
  const f = prof[0], b = prof[prof.length - 1];
  g.quad([-x, f[1] - thick, f[0]], [x, f[1] - thick, f[0]], [x, f[1], f[0]], [-x, f[1], f[0]]);
  g.quad([x, b[1] - thick, b[0]], [-x, b[1] - thick, b[0]], [-x, b[1], b[0]], [x, b[1], b[0]]);
}

/** Pignons sous un profil de toit, sur les deux murs latéraux (x = ± w/2). */
export function gableEnds(g: Geo, prof: [number, number][], w: number, base: number) {
  for (const s of [-1, 1]) for (let i = 0; i < prof.length - 1; i++) {
    const [z0, y0] = prof[i], [z1, y1] = prof[i + 1], x = (s * w) / 2;
    const A = [x, base, z0], B = [x, base, z1], C = [x, y1, z1], D = [x, y0, z0];
    const uv: [number, number][] = [[z0, base], [z1, base], [z1, y1], [z0, y0]];
    if (s > 0) g.quad(A, B, C, D, uv); else g.quad(B, A, D, C, [uv[1], uv[0], uv[3], uv[2]]);
  }
}

/** Rang de tuiles faîtières demi-rondes, de -x à x. */
export function ridge(g: Geo, x: number, y: number, z: number, r = 0.11) {
  const n = Math.max(2, Math.round((2 * x) / 0.42)), l = (2 * x) / n, K = 6;
  for (let i = 0; i < n; i++) {
    const a = -x + i * l, b = a + l + 0.03;
    for (let k = 0; k < K; k++) {
      const t0 = (k / K) * Math.PI, t1 = ((k + 1) / K) * Math.PI, R0 = r * 1.06, R1 = r * 0.94;
      const P = (X: number, R: number, t: number) => [X, y - 0.05 + Math.sin(t) * R, z + Math.cos(t) * R];
      g.quad(P(a, R0, t0), P(b, R1, t0), P(b, R1, t1), P(a, R0, t1), [[0, k * 0.05], [l, k * 0.05], [l, k * 0.05 + 0.05], [0, k * 0.05 + 0.05]]);
    }
  }
}

/** Gouttière demi-ronde le long de x, à la rive (y, z). */
export function gutter(g: Geo, x: number, y: number, z: number, dir: 1 | -1, r = 0.075) {
  const K = 6, c = z + dir * r;
  for (let k = 0; k < K; k++) {
    const t0 = Math.PI + (k / K) * Math.PI, t1 = Math.PI + ((k + 1) / K) * Math.PI;
    const a = [Math.sin(t0) * r, Math.cos(t0) * r], b = [Math.sin(t1) * r, Math.cos(t1) * r];
    g.quad([-x, y + a[0], c + a[1]], [x, y + a[0], c + a[1]], [x, y + b[0], c + b[1]], [-x, y + b[0], c + b[1]]);
    g.quad([x, y + a[0], c + a[1] * 0.9], [-x, y + a[0], c + a[1] * 0.9], [-x, y + b[0], c + b[1] * 0.9], [x, y + b[0], c + b[1] * 0.9]);
  }
  for (const s of [-1, 1]) g.quad([s * x, y - r, c - r], [s * x, y - r, c + r], [s * x, y, c + r], [s * x, y, c - r]);
}

/** Profils de corniche, de bas en haut : [saillie, hauteur]. */
export const PROFILES: Record<'cornice' | 'cornice2' | 'band' | 'plinth', [number, number][]> = {
  cornice: [[0, 0], [0.03, 0], [0.035, 0.06], [0.09, 0.1], [0.1, 0.16], [0.2, 0.19], [0.24, 0.25], [0.24, 0.3], [0.28, 0.33], [0.28, 0.37], [0, 0.4]],
  cornice2: [[0, 0], [0.04, 0], [0.05, 0.08], [0.16, 0.12], [0.18, 0.2], [0.22, 0.22], [0.22, 0.28], [0, 0.3]],
  band: [[0, 0], [0.03, 0.01], [0.045, 0.05], [0.045, 0.13], [0.07, 0.15], [0.07, 0.19], [0, 0.21]],
  plinth: [[0.05, 0], [0.05, 0.52], [0, 0.57]],
};

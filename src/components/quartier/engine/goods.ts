import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchShader } from './shaders';
import type { Rnd } from './textures';

/**
 * Ce qu'on voit dans les vitrines : de vrais volumes, un étalage par métier.
 *
 * Tout partage une seule matière, la couleur est portée par les sommets : l'ensemble des étalages
 * de la ville tient en un appel de dessin. Derrière, `room` meuble la boutique. Repère d'un étalage : x le long de la vitrine (de 0 à
 * `w`), y = 0 sur la tablette, z de 0 (contre la vitre) à -`d` (fond).
 */
type V3 = [number, number, number];
const shapes = (hi: boolean) => {
  const n = hi ? 12 : 7;
  const crescent = new THREE.TorusGeometry(0.62, 0.3, hi ? 7 : 5, hi ? 12 : 7, Math.PI * 1.05);
  { // croissant : effilé aux pointes, côtelé
    const p = crescent.getAttribute('position'), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const a = Math.atan2(v.y, v.x), t = Math.min(1, Math.max(0, a / (Math.PI * 1.05)));
      const c = new THREE.Vector3(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0), k = (0.25 + 0.75 * Math.sin(t * Math.PI)) * (1 + 0.1 * Math.sin(t * 34));
      v.sub(c).multiplyScalar(k).add(c); p.setXYZ(i, v.x, v.y - 0.3, v.z);
    }
    crescent.computeVertexNormals(); crescent.rotateX(-Math.PI / 2);
  }
  return {
    box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, n), ball: new THREE.SphereGeometry(0.5, n, Math.ceil(n * 0.6)),
    cone: new THREE.ConeGeometry(0.5, 1, n), pot: new THREE.CylinderGeometry(0.5, 0.36, 1, n), dome: new THREE.SphereGeometry(0.5, n, Math.ceil(n / 2), 0, Math.PI * 2, 0, Math.PI / 2),
    wedge: new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, false, 0, 0.8), loaf: new THREE.CapsuleGeometry(0.5, 2.6, hi ? 4 : 2, n).rotateZ(Math.PI / 2), crescent,
    leaf: new THREE.SphereGeometry(0.5, 5, 3),
  };
};
export const TRADES = ['fleurs', 'livres', 'cafe', 'pharmacie', 'coiffure', 'fromage', 'primeur', 'chaussures'] as const;
export type Trade = (typeof TRADES)[number] | 'boulangerie';

export function makeGoods(night: { value: number }, hi: boolean) {
  const S = shapes(hi), small = shapes(false), list: THREE.BufferGeometry[] = [], col = new THREE.Color(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  for (const g of [...Object.values(S), ...Object.values(small)]) g.deleteAttribute('uv');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.6 });
  patchShader(mat, { glow: { night } });

  /** Pose des volumes colorés dans le repère `H`, avec un jeu de formes plus ou moins fin. */
  const placer = (H: THREE.Matrix4, r: Rnd, set = S) => {
    const m = new THREE.Matrix4();
    return (k: keyof typeof S, c: string, p: V3, s: V3 | number, rot: V3 = [0, 0, 0], vary = 0.1) => {
      const g0 = set[k].index ? set[k].toNonIndexed() : set[k].clone(), sc: V3 = typeof s === 'number' ? [s, s, s] : s;
      m.compose(new THREE.Vector3(...p), q.setFromEuler(eu.set(...rot)), new THREE.Vector3(...sc)).premultiply(H); g0.applyMatrix4(m);
      col.set(c).multiplyScalar(1 + (r() - 0.5) * 2 * vary);
      const n = g0.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
      g0.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g0);
    };
  };

  function display(H: THREE.Matrix4, trade: Trade, w: number, d: number, h: number, r: Rnd) {
    const add = placer(H, r);
    const pick = <X,>(a: readonly X[]) => a[Math.floor(r() * a.length)];
    const board = (y: number, z: number, dep: number, c = '#8a6a48', x0 = 0.04, x1 = w - 0.04) => add('box', c, [(x0 + x1) / 2, y, z], [x1 - x0, 0.03, dep], [0, 0, 0], 0.03);
    const card = (x: number, y: number, z: number, dark = r() < 0.5) => add('box', dark ? '#26302c' : '#f3efe2', [x, y, z], [0.1, 0.065, 0.006], [-0.3, 0, 0], 0.03);
    /** gradins : hauteur et profondeur de chacun, du devant vers le fond */
    const tiers = (n: number, rise: number, c?: string) => Array.from({ length: n }, (_, i) => { const dep = (d - 0.1) / n, y = i * rise, z = -0.05 - dep * (i + 0.5); if (i) { board(y - 0.015, z, dep, c); add('box', c ?? '#8a6a48', [w / 2, y / 2 - 0.02, z + dep / 2 - 0.01], [w - 0.08, y, 0.02], [0, 0, 0], 0.03); } return { y, z, dep }; });
    const spread = (step: number, f: (x: number, i: number) => void, m0 = 0.12) => { const n = Math.max(1, Math.floor((w - 2 * m0) / step)); for (let i = 0; i < n; i++) f(m0 + ((w - 2 * m0) * (i + 0.5)) / n, i); };

    if (trade === 'fleurs') {
      const petals = ['#d8425f', '#f0c23c', '#f4efe8', '#b65cc0', '#f08a4a', '#e87fa8', '#7a5cc8'];
      tiers(3, 0.26, '#6f5a42').forEach(({ y, z }, t) => spread(0.34, (x) => {
        const b = 0.17 + r() * 0.05, ph = 0.18 + r() * 0.1, c = pick(petals), X = x + (r() - 0.5) * 0.06, tall = 0.2 + t * 0.06 + r() * 0.12;
        add('pot', pick(['#8d9296', '#a5623f', '#5a6a60', '#d8d2c4']), [X, y + ph / 2, z], [b, ph, b]);
        for (let i = 0; i < (hi ? 7 : 4); i++) { const a = r() * 6.28, q0 = 0.05 + r() * 0.08; add('leaf', pick(['#3f6b35', '#54803f', '#2f5530']), [X + Math.cos(a) * q0, y + ph + tall * 0.4, z + Math.sin(a) * q0], [0.05, tall * 1.1, 0.025], [Math.sin(a) * 0.35, a, -Math.cos(a) * 0.35]); }
        for (let i = 0; i < (hi ? 11 : 6); i++) { const a = i * 2.4, q0 = 0.026 * Math.sqrt(i) * 1.5; add('ball', c, [X + Math.cos(a) * q0, y + ph + tall - q0 * 0.7 + r() * 0.03, z + Math.sin(a) * q0], [0.075, 0.06, 0.075], [r(), r(), r()], 0.18); }
      }));
    } else if (trade === 'livres') {
      const covers = ['#a33a32', '#21466b', '#e0c25a', '#2f6350', '#e9e2d2', '#6b3f63', '#d9793a', '#30343a'];
      tiers(3, 0.24, '#5b4632').forEach(({ y, z }, t) => spread(t === 2 ? 0.3 : 0.27, (x) => {
        if (t < 2 && r() < 0.25) { let yy = y; for (let i = 0; i < 3 + r() * 3; i++) { const th = 0.02 + r() * 0.025; add('box', pick(covers), [x, yy + th / 2, z], [0.15, th, 0.21], [0, (r() - 0.5) * 0.5, 0]); yy += th; } return; }
        const bh = 0.21 + r() * 0.07, bw = bh * 0.68, c = pick(covers), a = -0.28, ty = (k: number) => y + 0.01 + (bh / 2 + k) * Math.cos(a), tz = (k: number) => z + (bh / 2 + k) * Math.sin(a);
        add('box', c, [x, ty(0), tz(0)], [bw, bh, 0.024], [a, 0, 0]); add('box', '#efe8d8', [x + 0.004, ty(0), tz(0) - 0.004], [bw - 0.004, bh - 0.012, 0.02], [a, 0, 0]);
        // titre et vignette imprimés sur la couverture
        const ink = c === '#e9e2d2' || c === '#e0c25a' ? '#33302b' : '#efe6d0';
        add('box', ink, [x, ty(bh * 0.27), tz(bh * 0.27) + 0.013], [bw * 0.72, 0.018, 0.002], [a, 0, 0]); add('box', ink, [x, ty(bh * 0.17), tz(bh * 0.17) + 0.013], [bw * 0.45, 0.009, 0.002], [a, 0, 0]);
        add(r() < 0.5 ? 'box' : 'ball', pick(covers), [x, ty(-bh * 0.16), tz(-bh * 0.16) + 0.013], [bw * 0.55, bh * 0.36, 0.003], [a, 0, 0]);
      }));
      // rayon du haut : des dos serrés
      board(1.25, -d + 0.16, 0.24, '#5b4632'); let x = 0.08; while (x < w - 0.12) { const t = 0.02 + r() * 0.035, bh = 0.19 + r() * 0.08; add('box', pick(covers), [x + t / 2, 1.265 + bh / 2, -d + 0.16], [t, bh, 0.16]); x += t + 0.002; }
    } else if (trade === 'cafe') {
      // brise-bise : voilage plissé à mi-hauteur sur sa tringle, tables dressées derrière
      add('cyl', '#b08a48', [w / 2, 0.62, -0.04], [0.014, w - 0.04, 0.014], [0, 0, Math.PI / 2]);
      const n = Math.floor(w / 0.05); for (let i = 0; i < n; i++) add('cyl', '#eee8da', [(i + 0.5) * (w / n), 0.4, -0.045 - (i % 2) * 0.012], [0.052, 0.42, 0.018], [0, 0, 0], 0.05);
      spread(1.15, (x) => {
        add('cyl', '#e9e5da', [x, 0.62, -d * 0.62], [0.6, 0.03, 0.6]); add('cyl', '#2b2b2b', [x, 0.3, -d * 0.62], [0.05, 0.6, 0.05]);
        for (const s of [-1, 1]) { add('cyl', '#f4f0e6', [x + s * 0.14, 0.675, -d * 0.55], [0.075, 0.07, 0.075]); add('cyl', '#f4f0e6', [x + s * 0.14, 0.64, -d * 0.55], [0.14, 0.01, 0.14]); add('box', '#7d4a2c', [x + s * 0.42, 0.64, -d * 0.7], [0.03, 0.34, 0.36], [0, 0, s * -0.12]); }
        add('cyl', '#4d6b52', [x, 0.72, -d * 0.7], [0.07, 0.18, 0.07]); add('ball', '#e0b33f', [x, 0.86, -d * 0.7], [0.12, 0.09, 0.12]);
        add('cyl', '#1c1c1c', [x, h - 0.28, -d * 0.6], [0.01, 0.56, 0.01]); add('cone', '#a5382c', [x, h - 0.58, -d * 0.6], [0.34, 0.18, 0.34]); add('ball', '#ffedc8', [x, h - 0.67, -d * 0.6], 0.09);
      }, 0.1);
    } else if (trade === 'pharmacie' || trade === 'coiffure') {
      const ph = trade === 'pharmacie', cs = ph ? ['#f3f4f2', '#d9ece0', '#3b9a63', '#8fc3dc', '#f0d9c0', '#e6eef2'] : ['#1f2023', '#c9a15a', '#e8e3da', '#7a2f3b', '#3f5f63', '#d9b9a8'];
      const c = ph ? '#e6eae8' : '#c8b8a2';
      for (let k = 0; k < 4; k++) {
        const y = k * 0.4 + (k ? 0 : 0.0), z = -0.16 - (k ? d - 0.4 : 0); if (k) board(y - 0.015, z, 0.24, c);
        let x = 0.1; while (x < w - 0.14) {
          const bw = 0.05 + r() * 0.07, bh = 0.1 + r() * 0.15, cc = pick(cs), rep = 2 + Math.floor(r() * 3);
          for (let i = 0; i < rep && x < w - 0.12; i++, x += bw + 0.012) {
            if (r() < (ph ? 0.65 : 0.12)) { add('box', cc, [x + bw / 2, y + bh / 2, z], [bw, bh, 0.05], [0, 0, 0], 0.03); add('box', pick(cs), [x + bw / 2, y + bh * 0.6, z + 0.026], [bw * 0.8, bh * 0.22, 0.002], [0, 0, 0], 0.03); }
            else { add('cyl', cc, [x + bw / 2, y + bh * 0.42, z], [bw * 0.85, bh * 0.84, bw * 0.85], [0, 0, 0], 0.03); add('cyl', '#e9e6df', [x + bw / 2, y + bh * 0.42, z], [bw * 0.87, bh * 0.3, bw * 0.87], [0, 0, 0], 0.03); add('cyl', '#2b2b2d', [x + bw / 2, y + bh * 0.92, z], [bw * 0.4, bh * 0.18, bw * 0.4]); }
          }
          x += 0.05 + r() * 0.1;
        }
      }
      if (ph) { add('box', '#2f9a5c', [w * 0.5, 0.42, -0.1], [0.11, 0.34, 0.05]); add('box', '#2f9a5c', [w * 0.5, 0.42, -0.1], [0.34, 0.11, 0.052]); }
      else { add('box', '#c9a15a', [w * 0.3, 1.35, -d + 0.52], [0.52, 0.68, 0.03]); add('box', '#a9bcc4', [w * 0.3, 1.35, -d + 0.537], [0.45, 0.61, 0.01]); }
    } else if (trade === 'fromage') {
      tiers(3, 0.22, '#d8c8a4').forEach(({ y, z }, t) => {
        spread(0.36, (x) => {
          const k = r(), c = pick(['#e3b04e', '#f0dfae', '#d98d3a', '#c9b48a', '#f4ead0']);
          if (k < 0.42) { const R = 0.2 + r() * 0.1, H0 = 0.07 + r() * 0.05; for (let i = 0; i < (t === 2 ? 2 : 1); i++) { add('cyl', '#a88452', [x, y + H0 * (i + 0.5), z], [R, H0 * 0.98, R]); add('cyl', c, [x, y + H0 * (i + 0.5), z], [R * 0.95, H0, R * 0.95]); } }
          else if (k < 0.72) { add('wedge', c, [x - 0.05, y + 0.05, z - 0.05], [0.42, 0.1, 0.42], [0, r() - 0.4, 0]); add('wedge', '#8f6a3c', [x - 0.055, y + 0.05, z - 0.055], [0.43, 0.094, 0.43], [0, r() * 0.01, 0]); }
          else { add('box', '#b89560', [x, y + 0.02, z], [0.3, 0.04, 0.2]); for (let i = 0; i < 6; i++) add('cyl', pick(['#f5f0e4', '#e4dfd2', '#cfccc2']), [x - 0.09 + (i % 3) * 0.09, y + 0.06, z - 0.045 + Math.floor(i / 3) * 0.09], [0.075, 0.045, 0.075]); }
          card(x + 0.06, y + 0.06, z + d / 6 - 0.03, true);
        });
      });
    } else if (trade === 'primeur') {
      const fruit: [string, number, V3][] = [['#e07a1f', 0.075, [1, 0.95, 1]], ['#b32a24', 0.08, [1, 0.9, 1]], ['#e6c62f', 0.07, [1.25, 0.9, 0.9]], ['#6f9a35', 0.08, [1, 0.92, 1]], ['#c8372a', 0.075, [1, 0.8, 1]], ['#3d2540', 0.075, [1.7, 0.8, 0.8]], ['#4d7a35', 0.14, [1, 0.85, 1]], ['#c9a36a', 0.07, [1.2, 0.85, 0.9]]];
      tiers(3, 0.2, '#7a5f3e').forEach(({ y, z, dep }) => spread(0.46, (x) => {
        const [c, R, sh] = pick(fruit), cw = 0.42, cd = Math.min(0.3, dep + 0.05);
        for (const s of [-1, 1]) { add('box', '#c39a62', [x, y + 0.06, z + (s * cd) / 2], [cw, 0.09, 0.012]); add('box', '#b08a55', [x + (s * cw) / 2, y + 0.06, z], [0.012, 0.11, cd]); }
        const nx = Math.floor((cw - 0.02) / (R * sh[0])), nz = Math.max(2, Math.floor((cd - 0.01) / R));
        for (let l = 0; l < 2; l++) for (let i = 0; i < nx - l; i++) for (let j = 0; j < nz - l; j++) add('ball', c, [x + (i - (nx - l - 1) / 2) * R * sh[0] + (r() - 0.5) * 0.012, y + 0.07 + l * R * 0.72 + j * -0.0, z + (j - (nz - l - 1) / 2) * R], [R * sh[0], R * sh[1], R * sh[2]], [r() * 0.5, r() * 3, r() * 0.5], 0.14);
        card(x, y + 0.2, z + cd / 2 - 0.02);
      }));
    } else if (trade === 'chaussures') {
      tiers(3, 0.27, '#8d6d4c').forEach(({ y, z }) => spread(0.42, (x) => {
        const c = pick(['#5a3420', '#1e1c1b', '#8a5a30', '#6b2a24', '#2c3850', '#b08a5a']), boot = r() < 0.35, a = -0.35 + r() * 0.2;
        for (const s of [-1, 1]) {
          const X = x + s * 0.065, ca = Math.cos(a), sa = Math.sin(a), P = (u: number, yy: number): V3 => [X + sa * u, y + yy, z + ca * u];
          add('ball', c, P(0.06, 0.035), [0.088, 0.075, 0.17], [0, a, 0], 0.02); add('ball', c, P(-0.05, 0.05), [0.078, 0.1, 0.13], [0, a, 0], 0.02);
          add('cyl', c, P(-0.06, boot ? 0.14 : 0.08), [0.07, boot ? 0.2 : 0.05, 0.085], [0, a, 0], 0.02); add('cyl', '#171412', P(-0.06, boot ? 0.241 : 0.106), [0.055, 0.004, 0.068], [0, a, 0], 0);
          add('box', '#2a1f18', P(0.05, 0.006), [0.075, 0.012, 0.15], [0, a, 0], 0); add('box', '#2a1f18', P(-0.08, 0.013), [0.066, 0.026, 0.06], [0, a, 0], 0);
        }
      }));
      for (let x = 0.2; x < w - 0.15; x += 0.13) add('box', pick(['#4a2c1a', '#1e1c1b', '#7d4c28']), [x, 1.42, -d + 0.08], [0.035, 0.75, 0.006]);
      add('cyl', '#b08a48', [w / 2, 1.8, -d + 0.08], [0.016, w - 0.1, 0.016], [0, 0, Math.PI / 2]);
    } else {
      // boulangerie : viennoiseries et pâtisseries sur plateaux, pains debout au fond
      tiers(2, 0.2, '#a98a62').forEach(({ y, z, dep }, t) => spread(0.62, (x, i) => {
        const cw = 0.54, k = (i + t * 2) % 5; add('box', k % 2 ? '#e9e4d8' : '#b9bdbf', [x, y + 0.012, z], [cw, 0.014, dep - 0.04]);
        const grid = (nx: number, nz: number, f: (X: number, Z: number) => void) => { for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) f(x + ((a + 0.5) / nx - 0.5) * cw * 0.94, z + ((b + 0.5) / nz - 0.5) * (dep - 0.06)); };
        if (k === 0) grid(4, 2, (X, Z) => add('crescent', '#c07a30', [X, y + 0.045, Z + 0.02], [0.075, 0.075, 0.075], [0, 0.4 + (r() - 0.5) * 0.4, 0]));
        else if (k === 1) grid(4, 2, (X, Z) => { add('cyl', '#c98f4a', [X, y + 0.035, Z], [0.115, 0.03, 0.115]); add('cyl', '#f1dfae', [X, y + 0.05, Z], [0.1, 0.012, 0.1]); for (let q0 = 0; q0 < 5; q0++) add('ball', '#b01f2c', [X + Math.cos(q0 * 1.26) * 0.028, y + 0.066, Z + Math.sin(q0 * 1.26) * 0.028], 0.034); });
        else if (k === 2) grid(5, 1, (X, Z) => { add('loaf', '#c98f4a', [X, y + 0.045, Z], [0.055, 0.05, 0.06], [0, Math.PI / 2, 0]); add('loaf', '#3a2016', [X, y + 0.06, Z], [0.05, 0.036, 0.05], [0, Math.PI / 2, 0], 0.03); });
        else if (k === 3) grid(3, 2, (X, Z) => { add('box', '#c07c36', [X, y + 0.05, Z], [0.12, 0.05, 0.085], [0, 0.1, 0]); add('loaf', '#d39a4e', [X, y + 0.072, Z], [0.03, 0.03, 0.075], [0, 0.1, 0]); });
        else grid(2, 1, (X, Z) => { add('cyl', '#f3e6cc', [X, y + 0.06, Z], [0.2, 0.08, 0.2]); add('cyl', '#5a2d1c', [X, y + 0.104, Z], [0.202, 0.012, 0.202]); for (let q0 = 0; q0 < 7; q0++) add('ball', q0 % 2 ? '#f6efe2' : '#c22d3a', [X + Math.cos(q0 * 0.9) * 0.075, y + 0.12, Z + Math.sin(q0 * 0.9) * 0.075], 0.034); });
        card(x, y + 0.05, z + dep / 2 - 0.02);
      }));
    }
    if (trade !== 'boulangerie') for (let x = 0.35; x < w; x += 0.8) { add('cyl', '#2a2a2a', [x, h - 0.05, -0.2], [0.07, 0.1, 0.07]); add('cyl', '#fff0cf', [x, h - 0.104, -0.2], [0.055, 0.008, 0.055]); }
  }
  // ------------------------------------------------------------------ l'intérieur
  /** Murs, sol et plafond d'une boutique ; du sol au soubassement, une couleur par métier. */
  const ROOMS: Record<(typeof TRADES)[number], { wall: string; low: string; floor: [string, string]; tile: number }> = {
    fleurs: { wall: '#cfd8c4', low: '#5f7358', floor: ['#8f8a80', '#7f7a71'], tile: 0.45 },
    livres: { wall: '#d9c9a8', low: '#5b4632', floor: ['#8a603c', '#7a5433'], tile: 0.18 },
    cafe: { wall: '#d8b98a', low: '#5a2f22', floor: ['#e4dccb', '#3a3532'], tile: 0.32 },
    pharmacie: { wall: '#eef1ee', low: '#dfe6e1', floor: ['#d5d8d5', '#cacecb'], tile: 0.5 },
    coiffure: { wall: '#d9c3b8', low: '#b99a8c', floor: ['#b9a58c', '#ab977e'], tile: 0.3 },
    fromage: { wall: '#efe9da', low: '#e9e2cf', floor: ['#b5583c', '#a24d34'], tile: 0.28 },
    primeur: { wall: '#dfe0c8', low: '#6b7f4c', floor: ['#a39a88', '#968d7c'], tile: 0.4 },
    chaussures: { wall: '#c9b08c', low: '#4a3526', floor: ['#6e4d32', '#61432b'], tile: 0.2 },
  };
  /** Paroi quadrillée : les coins s'assombrissent, comme dans une vraie pièce. */
  const wallPanel = (H: THREE.Matrix4, o: V3, u: V3, v: V3, nu: number, nv: number, tint: (a: number, b: number) => string) => {
    const p: number[] = [], c: number[] = [], P = (a: number, b: number) => p.push(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b);
    const ao = (a: number, b: number) => 0.55 + 0.45 * Math.min(1, Math.min(a, 1 - a) * 6 + 0.25) * Math.min(1, Math.min(b, 1 - b) * 5 + 0.3);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a0 = i / nu, a1 = (i + 1) / nu, b0 = j / nv, b1 = (j + 1) / nv; col.set(tint((a0 + a1) / 2, (b0 + b1) / 2));
      for (const [a, b] of [[a0, b0], [a1, b0], [a1, b1], [a0, b0], [a1, b1], [a0, b1]]) { P(a, b); const k = ao(a, b); c.push(col.r * k, col.g * k, col.b * k); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.applyMatrix4(H); list.push(g);
  };

  /**
   * La boutique derrière l'étalage, meublée selon son métier. x de 0 à `w`, y = 0 au sol, z de 0
   * (côté rue) à -`d` (mur du fond). Les 45 premiers centimètres restent sous l'étalage.
   */
  function room(H: THREE.Matrix4, trade: (typeof TRADES)[number], w: number, d: number, h: number, r: Rnd) {
    const add = placer(H, r, small), R = ROOMS[trade], pick = <X,>(a: readonly X[]) => a[Math.floor(r() * a.length)];
    const box = (c: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, vary = 0.04) => add('box', c, [x, y, z], [sx, sy, sz], [0, 0, 0], vary);
    const side = (_: number, b: number) => (b < 0.34 ? R.low : R.wall), nx = Math.max(2, Math.round(w / R.tile)), nz = Math.max(2, Math.round(d / R.tile));
    wallPanel(H, [0, 0, -d], [w, 0, 0], [0, h, 0], 10, 9, side);
    wallPanel(H, [0, 0, 0], [0, 0, -d], [0, h, 0], 8, 9, side); wallPanel(H, [w, 0, -d], [0, 0, d], [0, h, 0], 8, 9, side);
    wallPanel(H, [0, 0, 0], [w, 0, 0], [0, 0, -d], nx, nz, (a, b) => R.floor[(Math.floor(a * nx) + Math.floor(b * nz)) % 2]);
    wallPanel(H, [0, h, -d], [w, 0, 0], [0, 0, d], 6, 6, () => '#d9d3c6');
    const back = -d + 0.02, wood = trade === 'pharmacie' ? '#e3e8e4' : trade === 'fromage' ? '#c9a873' : trade === 'coiffure' ? '#4a4040' : '#6d4f35';
    /** Rayonnage contre le fond ('b') ou un côté ('l', 'r') : `put(x, y, z, place)` garnit chaque tablette. */
    const shelves = (at: 'b' | 'l' | 'r', a: number, b: number, ys: number[], dep: number, put: (along: (t: number) => V3, len: number, y: number, k: number) => void, top = 2.4) => {
      const P = (t: number, y: number, off: number): V3 => (at === 'b' ? [a + t, y, back + off] : at === 'l' ? [off + 0.02, y, -a - t] : [w - off - 0.02, y, -a - t]);
      const len = b - a, sz = (l: number, y: number, o: number): V3 => (at === 'b' ? [l, y, o] : [o, y, l]);
      for (const t of [0.015, len - 0.015]) add('box', wood, P(t, top / 2, dep / 2), sz(0.03, top, dep), [0, 0, 0], 0.03);
      add('box', wood, P(len / 2, top, dep / 2), sz(len, 0.04, dep + 0.03), [0, 0, 0], 0.03);
      ys.forEach((y, k) => { add('box', wood, P(len / 2, y - 0.0125, dep / 2), sz(len, 0.025, dep), [0, 0, 0], 0.03); put((t) => P(t, y, dep / 2), len, y, k); });
    };
    /** Objets rangés côte à côte le long d'une tablette. */
    const row = (along: (t: number) => V3, len: number, step: () => number, f: (p: V3, s: number) => void) => { let t = 0.05; while (true) { const s = step(); if (t + s > len - 0.05) return; f(along(t + s / 2), s * 0.94); t += s; } };
    const counter = (x0: number, x1: number, z: number, c: string, top: string, y = 0.95) => {
      box(c, (x0 + x1) / 2, y / 2, z, x1 - x0, y, 0.55); box(top, (x0 + x1) / 2, y + 0.02, z, x1 - x0 + 0.06, 0.04, 0.62);
      const n = Math.max(1, Math.round((x1 - x0) / 0.5)); for (let i = 0; i < n; i++) box(top, x0 + ((x1 - x0) * (i + 0.5)) / n, y * 0.5, z + 0.278, (x1 - x0) / n - 0.1, y * 0.66, 0.008);
    };
    const till = (x: number, z: number, y = 0.99) => { box('#25282a', x, y + 0.05, z, 0.26, 0.1, 0.24); add('box', '#2f3437', [x, y + 0.2, z + 0.02], [0.27, 0.2, 0.02], [0.25, 0, 0]); };
    const lamp = (x: number, z: number, c: string, y = 2.15) => { add('cyl', '#1e1e1e', [x, (y + h) / 2, z], [0.012, h - y, 0.012]); add('cone', c, [x, y, z], [0.36, 0.2, 0.36]); add('ball', '#fff3d6', [x, y - 0.09, z], 0.12); };
    const slate = (x: number, y: number, sx: number, sy: number) => { box('#6b4a30', x, y, back + 0.02, sx + 0.07, sy + 0.07, 0.03); box('#222b28', x, y, back + 0.04, sx, sy, 0.012); for (let k = 0; k < 5; k++) { const l = sx * (0.35 + r() * 0.35); box('#d9dcd2', x - sx / 2 + 0.06 + l / 2, y + sy * (0.34 - k * 0.17), back + 0.048, l, 0.016, 0.004); box('#e8cf7a', x + sx * 0.38, y + sy * (0.34 - k * 0.17), back + 0.048, sx * 0.13, 0.016, 0.004); } };
    const tuft = (x: number, y: number, z: number, s: number, c: string) => { for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(); add('leaf', c, [x + Math.cos(a) * s * 0.3, y + s * 0.4, z + Math.sin(a) * s * 0.3], [s * 0.26, s * 0.95, s * 0.12], [Math.sin(a) * 0.6, a, -Math.cos(a) * 0.6], 0.2); } };
    const mid = -d * 0.6;

    if (trade === 'fleurs') {
      const greens = ['#3f6b35', '#54803f', '#2f5530', '#6f8f4a'], petals = ['#d8425f', '#f0c23c', '#f4efe8', '#b65cc0', '#f08a4a', '#e87fa8'];
      shelves('b', 0.1, w * 0.62, [0.5, 1.05, 1.6], 0.32, (al, len) => row(al, len, () => 0.24 + r() * 0.1, ([x, y, z], s) => { const b = s * 0.62; add('pot', pick(['#a5623f', '#d8d2c4', '#5a6a60', '#33464a']), [x, y + b / 2, z], b); tuft(x, y + b * 0.8, z, 0.3 + r() * 0.08, pick(greens)); if (r() < 0.5) for (let i = 0; i < 4; i++) add('ball', pick(petals), [x + (r() - 0.5) * 0.16, y + b + 0.2 + r() * 0.1, z + 0.05 + r() * 0.06], 0.06); }), 2.1);
      counter(w * 0.66, w - 0.12, -d + 0.75, '#5f7358', '#c9a873'); till(w - 0.4, -d + 0.75); add('cyl', '#c29a66', [w * 0.72, 1.07, -d + 0.75], [0.14, 0.5, 0.14], [0, 0, Math.PI / 2]); slate((w * 0.66 + w) / 2, 1.85, 0.62, 0.72);
      // seaux de fleurs coupées au sol, de chaque côté, et suspensions
      for (const X of [0.28, w - 0.28]) for (let z = -1.0; z > -d + 1.3; z -= 0.42) { const c = pick(petals); add('pot', '#8d9296', [X, 0.2, z], [0.3, 0.4, 0.3]); tuft(X, 0.36, z, 0.5, pick(greens)); for (let i = 0; i < 9; i++) add('ball', c, [X + (r() - 0.5) * 0.32, 0.82 + r() * 0.16, z + (r() - 0.5) * 0.3], 0.085, [0, 0, 0], 0.18); }
      for (let x = 0.5; x < w - 0.3; x += 0.85) { add('cyl', '#3a3a34', [x, 2.65, mid], [0.008, 0.65, 0.008]); add('pot', '#b9a27a', [x, 2.27, mid], [0.26, 0.18, 0.26]); for (let i = 0; i < 9; i++) { const a = i * 0.7; add('leaf', pick(greens), [x + Math.cos(a) * 0.15, 2.2 - r() * 0.22, mid + Math.sin(a) * 0.15], [0.07, 0.4, 0.035], [Math.sin(a) * -0.4, a, Math.cos(a) * 0.4], 0.2); } }
    } else if (trade === 'livres') {
      const covers = ['#a33a32', '#21466b', '#e0c25a', '#2f6350', '#e9e2d2', '#6b3f63', '#d9793a', '#30343a', '#8a2f3b', '#c9b48a'];
      const books = (at: 'b' | 'l' | 'r', a: number, b: number) => shelves(at, a, b, [0.12, 0.5, 0.88, 1.26, 1.64, 2.02], 0.27, (al, len) => {
        let run = 0, c = covers[0], bh = 0.24, bt = 0.035;
        row(al, len, () => { if (run-- <= 0) { run = 1 + Math.floor(r() * 5); c = pick(covers); bh = 0.2 + r() * 0.1; bt = 0.028 + r() * 0.03; } return r() < 0.04 ? 0.12 : bt; }, ([x, y, z], s) => { if (s > 0.1) return; const S3: V3 = at === 'b' ? [s, bh, 0.17] : [0.17, bh, s]; add('box', c, [x, y + bh / 2, z], S3, [0, 0, 0], 0.12); });
      });
      const n = Math.max(1, Math.round((w - 0.1) / 1.1)); for (let i = 0; i < n; i++) books('b', 0.05 + ((w - 0.1) * i) / n, 0.05 + ((w - 0.1) * (i + 1)) / n);
      for (const at of ['l', 'r'] as const) books(at, 0.9, d - 0.32);
      // table centrale : des piles, et une échelle de bibliothèque
      box('#7a5638', w / 2, 0.74, mid, Math.min(1.7, w * 0.5), 0.05, 0.7); for (const a of [-1, 1]) for (const b of [-1, 1]) box('#5b4632', w / 2 + a * Math.min(0.78, w * 0.22), 0.36, mid + b * 0.28, 0.06, 0.72, 0.06);
      for (let x = w / 2 - Math.min(0.68, w * 0.2); x < w / 2 + Math.min(0.72, w * 0.22); x += 0.24) for (const b of [-0.17, 0.15]) { let y = 0.765; for (let k = 0; k < 2 + r() * 5; k++) { const t = 0.02 + r() * 0.02; add('box', pick(covers), [x, y + t / 2, mid + b], [0.16, t, 0.23], [0, (r() - 0.5) * 0.3, 0]); y += t; } }
      const lx = w * 0.76; for (const a of [-0.2, 0.2]) add('box', '#a87a48', [lx + a, 1.18, -d + 0.58], [0.035, 2.4, 0.05], [-0.19, 0, 0]); for (let k = 0; k < 7; k++) add('box', '#a87a48', [lx, 0.25 + k * 0.31, -d + 0.76 - k * 0.06], [0.4, 0.025, 0.07]);
      lamp(w * 0.3, mid, '#2f4a3a'); lamp(w * 0.7, mid, '#2f4a3a');
    } else if (trade === 'cafe') {
      const x0 = w * 0.18, bar = -d + 1.05; counter(x0, w - 0.08, bar, '#5a2f22', '#b9bcbd', 1.08);
      box('#8fa3a8', (x0 + w) / 2, 1.75, back + 0.01, (w - x0) * 0.86, 1.0, 0.01, 0);
      shelves('b', x0 + 0.1, w - 0.1, [1.3, 1.68, 2.06], 0.18, (al, len, _y, k) => row(al, len, () => 0.095 + r() * 0.02, ([x, y, z], s) => { if (k === 0) { add('cyl', '#f1ede2', [x, y + 0.04, z], [s * 0.85, 0.08, s * 0.85]); return; } const c = pick(['#4d6b3a', '#7d3a1e', '#c98f3a', '#2c4a5a', '#d9d2bd', '#8a2430']); add('cyl', c, [x, y + 0.1, z], [s * 0.78, 0.2, s * 0.78]); add('cyl', c, [x, y + 0.24, z], [s * 0.28, 0.1, s * 0.28]); }), 2.42);
      // machine à café, tireuse, tabourets
      const mx = x0 + (w - x0) * 0.3; box('#c3c6c7', mx, 1.33, bar - 0.05, 0.62, 0.38, 0.4); box('#8d2f24', mx, 1.47, bar + 0.155, 0.6, 0.08, 0.01); for (const a of [-0.15, 0.15]) add('cyl', '#26292b', [mx + a, 1.27, bar + 0.2], [0.07, 0.05, 0.16]);
      add('cyl', '#c9a24a', [mx + 0.75, 1.3, bar], [0.06, 0.38, 0.06]); add('cyl', '#c9a24a', [mx + 0.75, 1.46, bar + 0.06], [0.04, 0.14, 0.04], [Math.PI / 2, 0, 0]);
      for (let x = x0 + 0.35; x < w - 0.2; x += 0.6) { add('cyl', '#7d3a28', [x, 0.76, bar + 0.6], [0.32, 0.07, 0.32]); add('cyl', '#b9bcbd', [x, 0.38, bar + 0.6], [0.04, 0.74, 0.04]); add('cyl', '#b9bcbd', [x, 0.02, bar + 0.6], [0.34, 0.03, 0.34]); }
      for (let x = x0 + 0.5; x < w; x += 1.1) lamp(x, bar + 0.05, '#a5382c', 2.05);
      for (const [y, s] of [[1.75, 0.42], [2.2, 0.3]]) { box('#3a2a20', 0.03, y, mid, 0.02, s, s * 1.3); box('#c9b48a', 0.045, y, mid, 0.01, s * 0.8, s * 1.1); }
    } else if (trade === 'pharmacie') {
      const packs = ['#f6f7f5', '#d9ece0', '#8fc3dc', '#f0d9c0', '#e6eef2', '#5fb084', '#e9a6a0', '#4f7fae'];
      const fill = (al: (t: number) => V3, len: number, at: 'b' | 's') => { let n = 0, c = packs[0], bw = 0.08, bh = 0.12; row(al, len, () => { if (n-- <= 0) { n = 2 + Math.floor(r() * 4); c = pick(packs); bw = 0.06 + r() * 0.08; bh = 0.1 + r() * 0.14; } return bw; }, ([x, y, z], s) => { add('box', c, [x, y + bh / 2, z], at === 'b' ? [s, bh, 0.12] : [0.12, bh, s], [0, 0, 0], 0.03); const o = 0.062; add('box', c === '#f6f7f5' ? '#3b9a63' : '#f6f7f5', at === 'b' ? [x, y + bh * 0.62, z + o] : [x < w / 2 ? x + o : x - o, y + bh * 0.62, z], at === 'b' ? [s * 0.8, bh * 0.2, 0.003] : [0.003, bh * 0.2, s * 0.8], [0, 0, 0], 0.02); }); };
      // tiroirs d'apothicaire en bas, boîtes au-dessus, croix verte au milieu
      for (let x = 0.1; x < w - 0.3; x += 0.33) for (let k = 0; k < 4; k++) { box('#f4f6f4', x + 0.165, 0.14 + k * 0.23, back + 0.16, 0.315, 0.215, 0.32); box('#9aa39e', x + 0.165, 0.14 + k * 0.23, back + 0.33, 0.1, 0.018, 0.018); }
      shelves('b', 0.08, w / 2 - 0.36, [1.05, 1.36, 1.67, 1.98], 0.24, (al, len) => fill(al, len, 'b'), 2.3); shelves('b', w / 2 + 0.36, w - 0.08, [1.05, 1.36, 1.67, 1.98], 0.24, (al, len) => fill(al, len, 'b'), 2.3);
      box('#24a060', w / 2, 1.75, back + 0.05, 0.17, 0.52, 0.06, 0); box('#24a060', w / 2, 1.75, back + 0.05, 0.52, 0.17, 0.062, 0);
      for (const at of ['l', 'r'] as const) shelves(at, 0.95, d - 0.5, [0.35, 0.75, 1.15, 1.55], 0.26, (al, len) => fill(al, len, 's'), 1.95);
      counter(w * 0.3, w * 0.8, -d + 1.15, '#eef1ee', '#24a060'); till(w * 0.42, -d + 1.15); till(w * 0.68, -d + 1.15);
      for (let x = 0.6; x < w - 0.3; x += 0.9) box('#fffaf0', x, h - 0.03, mid, 0.55, 0.03, 0.55, 0);
    } else if (trade === 'coiffure') {
      // postes de coiffage : miroir cerné d'ampoules, tablette, fauteuil
      const n = Math.max(1, Math.floor(w / 1.15));
      for (let i = 0; i < n; i++) {
        const x = (w * (i + 0.5)) / n; box('#c9a15a', x, 1.62, back + 0.02, 0.72, 1.06, 0.04); box('#a9bcc4', x, 1.62, back + 0.045, 0.62, 0.96, 0.012, 0);
        for (const a of [-1, 1]) for (let k = 0; k < 4; k++) add('ball', '#fff3d6', [x + a * 0.35, 1.26 + k * 0.24, back + 0.06], 0.06, [0, 0, 0], 0);
        box('#4a4040', x, 0.94, back + 0.14, 0.86, 0.045, 0.27); for (let k = 0; k < 6; k++) { const bh = 0.1 + r() * 0.12; add('cyl', pick(['#1f2023', '#c9a15a', '#e8e3da', '#7a2f3b', '#3f5f63']), [x - 0.32 + k * 0.125, 0.965 + bh / 2, back + 0.13], [0.055, bh, 0.055]); }
        const z = -d + 0.95; add('cyl', '#b9bcbd', [x, 0.03, z], [0.48, 0.05, 0.48]); add('cyl', '#b9bcbd', [x, 0.26, z], [0.07, 0.46, 0.07]); box('#231f20', x, 0.52, z, 0.5, 0.13, 0.48); add('box', '#231f20', [x, 0.86, z + 0.24], [0.46, 0.58, 0.1], [0.14, 0, 0]); add('box', '#231f20', [x, 1.21, z + 0.29], [0.24, 0.13, 0.08], [0.14, 0, 0]); for (const a of [-1, 1]) box('#2e2a2b', x + a * 0.28, 0.72, z, 0.06, 0.05, 0.4);
      }
      shelves('r', 0.95, Math.min(d - 1.2, 2.2), [0.9, 1.25, 1.6], 0.2, (al, len) => row(al, len, () => 0.08 + r() * 0.02, ([x, y, z], s) => { const bh = 0.14 + r() * 0.1; add('cyl', pick(['#1f2023', '#c9a15a', '#e8e3da', '#d9b9a8', '#3f5f63']), [x, y + bh / 2, z], [s * 0.8, bh, s * 0.8]); }), 1.95);
      // casque séchoir et portemanteau, à gauche
      add('cyl', '#b9bcbd', [0.35, 0.75, -1.35], [0.04, 1.5, 0.04]); add('dome', '#d9d4cc', [0.42, 1.42, -1.35], [0.46, 0.5, 0.46]); add('cyl', '#b9bcbd', [0.35, 0.02, -1.35], [0.45, 0.03, 0.45]);
      for (let x = 0.6; x < w - 0.3; x += 1) { add('cyl', '#1e1e1e', [x, h - 0.15, mid], [0.012, 0.3, 0.012]); add('ball', '#fff0d2', [x, h - 0.38, mid], 0.22, [0, 0, 0], 0); }
    } else if (trade === 'fromage') {
      const paste = ['#e3b04e', '#f0dfae', '#d98d3a', '#c9b48a', '#f4ead0'];
      // carreaux blancs, planches d'affinage chargées de meules
      for (let y = 1.05; y < 2.55; y += 0.15) box('#d5cdb9', w / 2, y, back, w - 0.02, 0.008, 0.012, 0); for (let x = 0.15; x < w; x += 0.3) box('#d5cdb9', x, 1.78, back, 0.008, 1.5, 0.012, 0);
      const wheels = (al: (t: number) => V3, len: number) => row(al, len, () => 0.3 + r() * 0.12, ([x, y, z], s) => { const H0 = 0.08 + r() * 0.05, c = pick(paste), k = 1 + Math.floor(r() * 2); for (let i = 0; i < k; i++) { add('cyl', pick(['#a88452', '#c9a463', '#8f6a3c', '#ddd2b8']), [x, y + H0 * (i + 0.5), z], [s, H0 * 0.97, s]); add('cyl', c, [x, y + H0 * (i + 1) - 0.002, z], [s * 0.9, 0.008, s * 0.9]); } });
      shelves('b', 0.1, w * 0.6, [0.6, 1.0, 1.4, 1.8], 0.4, wheels, 2.2); for (const at of ['l', 'r'] as const) shelves(at, 0.95, d - 0.55, [0.5, 0.95, 1.4, 1.85], 0.4, wheels, 2.25);
      slate(w * 0.79, 1.75, Math.min(0.9, w * 0.3), 0.8);
      const cz = -d + 1.25, a = w * 0.2, b = w * 0.84; counter(a, b, cz, '#efe9da', '#e2e4e2', 0.86); for (let x = a + 0.2; x < b - 0.1; x += 0.3) { const c = pick(paste); if (r() < 0.5) add('wedge', c, [x - 0.05, 0.96, cz + 0.02], [0.4, 0.14, 0.4], [0, r() - 0.4, 0]); else add('cyl', c, [x, 0.94, cz + 0.05], [0.24, 0.1, 0.24]); }
      till(b - 0.2, cz - 0.12, 0.9); lamp(a + 0.3, cz, '#d8d2c0'); lamp(b - 0.3, cz, '#d8d2c0');
    } else if (trade === 'primeur') {
      const fruit: [string, number, number][] = [['#e07a1f', 0.085, 1], ['#b32a24', 0.085, 1], ['#e6c62f', 0.08, 1.25], ['#6f9a35', 0.09, 1], ['#c8372a', 0.085, 1], ['#3d2540', 0.09, 1.6], ['#c9a36a', 0.08, 1.2], ['#7fa04a', 0.16, 1], ['#efe6cf', 0.15, 1]];
      const crate = (x: number, y: number, z: number, sx: number, sz: number, tx: number, tz: number) => {
        const [c, R0, l] = pick(fruit); for (const e of [-1, 1]) { add('box', '#c39a62', [x, y + 0.07 + (e * sz * Math.sin(-tx)) / 2, z + (e * sz) / 2], [sx, 0.13, 0.015], [tx, 0, tz]); add('box', '#b08a55', [x + (e * sx) / 2, y + 0.07 + (e * sx * Math.sin(tz)) / 2, z], [0.015, 0.13, sz], [tx, 0, tz]); }
        const na = Math.max(1, Math.floor((sx - 0.02) / (R0 * l))), nb = Math.max(1, Math.floor((sz - 0.02) / R0));
        for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { const u = (i - (na - 1) / 2) * R0 * l, v = (j - (nb - 1) / 2) * R0; add('ball', c, [x + u, y + 0.1 + u * Math.sin(tz) - v * Math.sin(tx) + r() * 0.02, z + v], [R0 * l, R0, R0], [r(), r() * 3, 0], 0.16); }
      };
      // étals en pente au fond et sur les côtés
      for (let k = 0; k < 3; k++) { const y = 0.5 + k * 0.36, z = -d + 0.98 - k * 0.32; for (let x = 0.55; x < w * 0.68; x += 0.52) crate(x + 0.02, y, z, 0.48, 0.34, 0.3, 0); box('#6d4f35', w * 0.36, y - 0.08, z, w * 0.64, 0.04, 0.36); box('#5a4430', w * 0.36, (y - 0.1) / 2, z + 0.16, w * 0.64, y - 0.1, 0.02); }
      for (const [X, t] of [[0.32, -0.22], [w - 0.32, 0.22]]) for (let z = -1.05; z > -d + 1.5; z -= 0.5) { crate(X, 0.62, z, 0.5, 0.46, 0, t); box('#5a4430', X, 0.28, z, 0.5, 0.56, 0.46); }
      counter(w * 0.72, w - 0.1, -d + 0.8, '#6b7f4c', '#c9a873'); till(w * 0.79, -d + 0.8); add('cyl', '#c3c6c7', [w - 0.35, 1.13, -d + 0.8], [0.3, 0.03, 0.3]); add('cyl', '#e9e6df', [w - 0.35, 1.3, -d + 0.72], [0.24, 0.05, 0.24], [Math.PI / 2, 0, 0]);
      slate(w * 0.35, 2.05, Math.min(1.3, w * 0.4), 0.62);
      // tresses d'ail et régimes de bananes pendus
      for (let x = w * 0.7; x < w - 0.15; x += 0.24) { const g = r() < 0.5; for (let k = 0; k < 7; k++) add('ball', g ? '#efe6d6' : '#e3c13a', [x + (k % 2 ? 0.035 : -0.035), 2.35 - k * 0.07, back + 0.08], g ? [0.075, 0.07, 0.075] : [0.05, 0.15, 0.05], [0, 0, k % 2 ? 0.5 : -0.5]); }
      lamp(w * 0.35, mid, '#3f5a34'); lamp(w * 0.75, mid, '#3f5a34');
    } else {
      // cordonnerie : paires réparées, boîtes, établi avec sa presse, cuirs roulés et outils
      const leather = ['#5a3420', '#1e1c1b', '#8a5a30', '#6b2a24', '#2c3850', '#b08a5a'];
      const pairs = (at: 'b' | 's') => (al: (t: number) => V3, len: number, _y: number, k: number) => row(al, len, () => (k === 0 ? 0.36 : 0.27), ([x, y, z], s) => {
        const face = at === 'b' ? 0 : x < w / 2 ? 1 : -1;
        if (k === 0 || r() < 0.2) { const c = pick(['#b98a56', '#8f9a8c', '#c9b79a', '#7a3f34']); for (let j = 0; j < 2; j++) { box(c, x, y + 0.06 + j * 0.118, z, at === 'b' ? s * 0.92 : 0.24, 0.112, at === 'b' ? 0.24 : s * 0.92); box('#efe8d8', x + face * 0.122, y + 0.06 + j * 0.118, z + (at === 'b' ? 0.122 : 0), at === 'b' ? 0.1 : 0.003, 0.05, at === 'b' ? 0.003 : 0.1); } return; }
        const c = pick(leather), boot = r() < 0.3;
        for (const e of [-1, 1]) { const P = (u: number, yy: number): V3 => (face ? [x + face * u, y + yy, z + e * 0.055] : [x + e * 0.055, y + yy, z + u]), Z = (a: number, b: number, l: number): V3 => (face ? [l, b, a] : [a, b, l]); add('ball', c, P(0.05, 0.035), Z(0.085, 0.075, 0.16), [0, 0, 0], 0.02); add('ball', c, P(-0.05, 0.05), Z(0.075, 0.1, 0.12), [0, 0, 0], 0.02); add('cyl', c, P(-0.055, boot ? 0.13 : 0.075), Z(0.065, boot ? 0.18 : 0.05, 0.08), [0, 0, 0], 0.02); }
      });
      shelves('b', 0.1, w * 0.58, [0.1, 0.62, 0.96, 1.3, 1.64, 1.98], 0.3, pairs('b'), 2.3); for (const at of ['l', 'r'] as const) shelves(at, 0.95, d - (at === 'l' ? 0.45 : 1.2), [0.1, 0.62, 0.98, 1.34, 1.7], 0.3, pairs('s'), 2.05);
      const bx = w * 0.79, bw = w * 0.36, bz = -d + 0.42; box('#7a5638', bx, 0.84, bz, bw, 0.07, 0.62); for (const e of [-1, 1]) box('#5a4430', bx + e * (bw / 2 - 0.06), 0.4, bz, 0.08, 0.8, 0.55);
      box('#2f4a3a', bx - bw * 0.2, 1.02, bz, 0.3, 0.28, 0.3); box('#2f4a3a', bx - bw * 0.2, 1.32, bz - 0.06, 0.12, 0.34, 0.16); add('cyl', '#b9bcbd', [bx - bw * 0.2, 1.3, bz + 0.13], [0.24, 0.05, 0.24], [Math.PI / 2, 0, 0]);
      for (let k = 0; k < 4; k++) add('cyl', leather[k], [bx + bw * 0.12 + k * 0.085, 0.93, bz + 0.02], [0.09, 0.5, 0.09], [Math.PI / 2, 0, 0]);
      box('#8f6d48', bx, 1.85, back + 0.015, bw, 0.6, 0.02); for (let x = bx - bw / 2 + 0.08; x < bx + bw / 2 - 0.04; x += 0.12) { const l = 0.14 + r() * 0.16; add('cyl', '#7a4a2a', [x, 2.02, back + 0.045], [0.03, 0.11, 0.03]); box('#a9adae', x, 1.96 - l / 2, back + 0.045, 0.018 + r() * 0.03, l, 0.01); }
      lamp(bx, bz + 0.25, '#3a4a44', 1.95); lamp(w * 0.35, mid, '#3a4a44');
    }
  }

  function flush(scene: THREE.Object3D) {
    if (!list.length) return;
    const g = mergeGeometries(list, false)!; list.forEach((x) => x.dispose()); g.computeBoundingSphere();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; scene.add(mesh);
  }
  return { display, room, flush, mat };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchShader } from './shaders';
import type { Rnd } from './textures';

/**
 * Ce qu'on voit dans les vitrines : de vrais volumes, un étalage par métier.
 *
 * Tout partage une seule matière, la couleur est portée par les sommets : l'ensemble des étalages
 * de la ville tient en un appel de dessin. Repère d'un étalage : x le long de la vitrine (de 0 à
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
  const S = shapes(hi), list: THREE.BufferGeometry[] = [], col = new THREE.Color(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  for (const g of Object.values(S)) g.deleteAttribute('uv');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.6 });
  patchShader(mat, { glow: { night } });

  function display(H: THREE.Matrix4, trade: Trade, w: number, d: number, h: number, r: Rnd) {
    const m = new THREE.Matrix4();
    const add = (k: keyof typeof S, c: string, p: V3, s: V3 | number, rot: V3 = [0, 0, 0], vary = 0.1) => {
      const g0 = S[k].index ? S[k].toNonIndexed() : S[k].clone(), sc: V3 = typeof s === 'number' ? [s, s, s] : s;
      m.compose(new THREE.Vector3(...p), q.setFromEuler(eu.set(...rot)), new THREE.Vector3(...sc)).premultiply(H); g0.applyMatrix4(m);
      col.set(c).multiplyScalar(1 + (r() - 0.5) * 2 * vary);
      const n = g0.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
      g0.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g0);
    };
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
        for (const s of [-1, 1]) { add('cyl', '#f4f0e6', [x + s * 0.14, 0.675, -d * 0.55], [0.075, 0.07, 0.075]); add('cyl', '#f4f0e6', [x + s * 0.14, 0.64, -d * 0.55], [0.14, 0.01, 0.14]); add('box', '#7d4a2c', [x + s * 0.42, 0.72, -d * 0.7], [0.04, 0.62, 0.36], [0, 0, s * -0.12]); }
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
  function flush(scene: THREE.Object3D) {
    if (!list.length) return;
    const g = mergeGeometries(list, false)!; list.forEach((x) => x.dispose()); g.computeBoundingSphere();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; scene.add(mesh);
  }
  return { display, flush, mat };
}

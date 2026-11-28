import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Outils de construction : géométries aux UV en mètres et regroupement des
 * volumes statiques.
 *
 * La ville compte des milliers de pièces (murs, corniches, volets, appuis…).
 * Les dessiner une à une coûterait autant d'appels au GPU ; `Batch` les
 * fusionne par matériau en un seul maillage chacun. Seuls les objets animés
 * (toits qui se soulèvent, voitures, passants) restent séparés.
 */

/** Pavé dont les UV sont en mètres sur chaque face, pour des textures à l'échelle. */
export function boxUV(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // Ordre des faces : +x, -x, +y, -y, +z, -z ; 4 sommets chacune.
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  }
  return g;
}

/** Toit à deux pans, faîtage le long de x, UV en mètres. */
export function gableRoof(w: number, d: number, rise: number, overhang = 0.3): THREE.BufferGeometry {
  const hw = w / 2 + overhang, hd = d / 2 + overhang;
  const slope = Math.hypot(hd, rise);
  const P = (x: number, y: number, z: number) => [x, y, z];
  // Deux pans (quads) et deux pignons (triangles), écrits à la main pour maîtriser les UV.
  const pos: number[] = [], uv: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[], ua: number[], ub: number[], uc: number[], ue: number[]) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...e);
    uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ue);
  };
  quad(P(-hw, 0, hd), P(hw, 0, hd), P(hw, rise, 0), P(-hw, rise, 0), [0, 0], [w, 0], [w, slope], [0, slope]);
  quad(P(hw, 0, -hd), P(-hw, 0, -hd), P(-hw, rise, 0), P(hw, rise, 0), [0, 0], [w, 0], [w, slope], [0, slope]);
  const ix = w / 2;
  pos.push(-ix, 0, -d / 2, -ix, 0, d / 2, -ix, rise * (d / 2) / hd * 1, 0);
  uv.push(0, 0, d, 0, d / 2, rise);
  pos.push(ix, 0, d / 2, ix, 0, -d / 2, ix, rise * (d / 2) / hd * 1, 0);
  uv.push(0, 0, d, 0, d / 2, rise);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);

/** Matrice de placement : position, rotation autour de y, échelle. */
export function place(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), tmpQ.setFromAxisAngle(Y, ry).clone(), new THREE.Vector3(sx, sy, sz));
}

function normalise(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (!n.getAttribute('uv')) {
    const count = n.getAttribute('position').count;
    n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!n.getAttribute('normal')) n.computeVertexNormals();
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  n.morphAttributes = {};
  return n;
}

export class Batch {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private flags = new Map<THREE.Material, { cast: boolean }>();

  /** Ajoute une géométrie (clonée puis transformée) au lot de son matériau. */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4, cast = true): void {
    const g = normalise(geo.clone()).applyMatrix4(m);
    let list = this.buckets.get(mat);
    if (!list) { list = []; this.buckets.set(mat, list); this.flags.set(mat, { cast }); }
    else if (cast) { const f = this.flags.get(mat); if (f) f.cast = true; }
    list.push(g);
  }

  /** Pavé à UV métriques, placé par une matrice parente puis un décalage local. */
  box(parent: THREE.Matrix4, mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, cast = true, ry = 0): void {
    tmpM.multiplyMatrices(parent, place(x, y, z, ry));
    this.add(boxUV(w, h, d), mat, tmpM, cast);
  }

  flush(target: THREE.Object3D): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    this.buckets.forEach((list, mat) => {
      // Lots de taille raisonnable : un maillage géant serait mal découpé par le frustum.
      for (let i = 0; i < list.length; i += 1500) {
        const merged = mergeGeometries(list.slice(i, i + 1500), false);
        if (!merged) continue;
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = this.flags.get(mat)?.cast ?? true;
        mesh.receiveShadow = true;
        target.add(mesh);
        out.push(mesh);
      }
      list.forEach((g) => g.dispose());
    });
    this.buckets.clear();
    return out;
  }
}

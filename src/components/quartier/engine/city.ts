import * as THREE from 'three';
import { Batch, boxUV, gableRoof, place } from './build';
import { buildKeys, type Keys } from './keys';
import { KEYS, type KeyName } from './layout';
import type { SurfaceUsers } from './pbr';
import type { Props } from './props';
import { walkways } from './life';
import { plateTexture, type Rnd, type Surface, type Textures } from './textures';

/**
 * Le quartier : rues, immeubles, bâtiments clés, place, chantier, sous-sol,
 * puis la ville lointaine et la campagne jusqu'à l'horizon.
 *
 * Repère : y vers le haut, une unité = un mètre. La boucle de rues :
 *   rue du Four           z = 16
 *   avenue des Sports     x = 20
 *   rue des Associations  z = -16
 *   rue de l'Ouest        x = -24
 * et deux traverses, x = -2 et z = 0. Le quartier est taillé dans un bloc de
 * terrain (DISTRICT) ; en vue rayons X, ce bloc devient transparent et la
 * coupe apparaît dans le paysage.
 */

export const XS = [-24, -2, 20];
/**
 * Trottoirs que la caméra longe à hauteur d'homme (voir `path.ts`) : pas de store de boutique
 * au-dessus, elle le traverserait (rue du Four, côté nord, avant d'entrer dans la boulangerie).
 */
const CAMERA_WALKS: [number, number, number, number][] = [[-30, -10, 18, 21.5]];
const underCamera = (x: number, z: number) => CAMERA_WALKS.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
export const ZS = [-16, 0, 16];
export const DISTRICT = { w: 86, d: 78 };

export interface City {
  fade: THREE.Material[];
  /** Arbres, lampadaires, bornes, bancs : où ils sont, et leur version procédurale (à masquer). */
  props: Props;
  /** Chantier et grue procéduraux, masqués quand le modèle arrive. */
  site: { group: THREE.Group; crane: THREE.Group };
  /** Matériaux par surface : les textures photographiques (`pbr.ts`) les remplacent à l'arrivée. */
  surfaces: SurfaceUsers;
  keys: Keys;
  cables: { curves: THREE.Curve<THREE.Vector3>[]; material: THREE.MeshStandardMaterial; plotMaterial: THREE.MeshStandardMaterial };
  racks: THREE.MeshStandardMaterial[];
  roomLights: THREE.PointLight[];
  anim: {
    jet: THREE.Mesh; ripple: THREE.Mesh; jib: THREE.Object3D; load: THREE.Object3D;
  };
  /** Lumières de la ville (fenêtres, vitrines, immeubles lointains) : 0 en plein jour, 1 la nuit. */
  night(k: number): void;
}

type Mat = THREE.MeshStandardMaterial;

export function buildCity(scene: THREE.Scene, tex: Textures, rnd: Rnd, quality: 'high' | 'low'): City {
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
  const fade: THREE.Material[] = [];
  const surfaces: SurfaceUsers = new Map();
  const surfaceMat = (s: Surface, color: string, o: THREE.MeshStandardMaterialParameters = {}, fadable = true): Mat => {
    const m = new THREE.MeshStandardMaterial({ color, map: s.map, roughness: 0.9, ...o });
    if (s.bump) { m.bumpMap = s.bump; m.bumpScale = 1.2; }
    if (s.rough) m.roughnessMap = s.rough;
    surfaces.set(s, [...(surfaces.get(s) ?? []), m]);
    if (fadable) { m.transparent = true; fade.push(m); }
    return m;
  };
  const plain = (color: string, o: THREE.MeshStandardMaterialParameters = {}, fadable = true): Mat => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
    if (fadable) { m.transparent = true; fade.push(m); }
    return m;
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const euler = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));

  const batch = new Batch();
  const ID = new THREE.Matrix4();

  // ---------------------------------------------------------------- matériaux
  const M = {
    asphalt: surfaceMat(tex.asphalt, '#ffffff', { roughness: 1 }),
    pavement: surfaceMat(tex.pavement, '#ffffff'),
    curb: surfaceMat(tex.stone, '#e6e0d6'),
    stone: surfaceMat(tex.stone, '#ffffff'),
    cobbles: surfaceMat(tex.cobbles, '#ffffff'),
    grassTop: surfaceMat(tex.grass, '#ffffff', { roughness: 1 }),
    soil: surfaceMat(tex.soil, '#ffffff', { roughness: 1 }),
    soilDeep: surfaceMat(tex.soil, '#8a7a70', { roughness: 1 }),
    rock: surfaceMat(tex.concrete, '#6f6a64', { roughness: 1 }),
    paint: plain('#ece7da', { roughness: 0.6 }),
    tiles: surfaceMat(tex.tiles, '#ffffff', { roughness: 0.75 }),
    slate: surfaceMat(tex.slate, '#ffffff', { roughness: 0.55, metalness: 0.05 }),
    zinc: surfaceMat(tex.zinc, '#ffffff', { roughness: 0.45, metalness: 0.6 }),
    brickChimney: surfaceMat(tex.brick, '#ffffff'),
    iron: plain('#22262a', { roughness: 0.5, metalness: 0.6 }),
    gutter: plain('#5a5f64', { roughness: 0.4, metalness: 0.7 }),
    wood: surfaceMat(tex.wood, '#ffffff'),
    glassShop: plain('#1d2a33', { roughness: 0.12, metalness: 0.3, envMapIntensity: 0.7 }),
    concrete: surfaceMat(tex.concrete, '#ffffff'),
    dirt: surfaceMat(tex.soil, '#b89a7a', { roughness: 1 }),
  };
  const wallTints = ['#f1e8d8', '#ece0c9', '#e8d6c6', '#dedfd8', '#f0e3c5', '#e0cdb4', '#d8dfe0', '#efe7e0', '#e6d0b8'];
  const walls = wallTints.map((c) => surfaceMat(tex.plaster, c));
  const bricks = [surfaceMat(tex.brick, '#ffffff'), surfaceMat(tex.brick, '#e8d0c0')];
  const shutterMats = ['#5d7a8c', '#4f6b52', '#7b3a35', '#e9e4d8', '#8a9aa5', '#3e5a6e'].map((c) => plain(c, { roughness: 0.55 }));
  const shopColors = ['#1f3b4d', '#5b2c2c', '#2f5d50', '#3b3b40', '#13306f', '#6b4a2b'].map((c) => plain(c, { roughness: 0.5 }));
  const fabric = ['#9c4a32', '#2f5d50', '#13306f', '#7a5a2a', '#6b4a6b', '#b23a3a'].map((c) => plain(c, { roughness: 0.95, side: THREE.DoubleSide }));

  // Fenêtres : instanciées (des milliers), un maillage par pièce.
  const winEve: THREE.Matrix4[] = [], winLate: THREE.Matrix4[] = [], winGlass: THREE.Matrix4[] = [], winLit: THREE.Matrix4[] = [], winBar: THREE.Matrix4[] = [], winSill: THREE.Matrix4[] = [];
  // encadrements de pierre (linteau et jambages) des façades enduites, instanciés eux aussi
  const winSurround: THREE.Matrix4[] = [];
  const shutters: THREE.Matrix4[][] = shutterMats.map(() => []);
  const glassMat = plain('#41525f', { roughness: 0.12, metalness: 0.3, envMapIntensity: 0.7 });
  const litMat = new THREE.MeshStandardMaterial({ color: '#f5dfae', emissive: '#f2c98a', emissiveIntensity: 0.35, roughness: 0.2, transparent: true });
  fade.push(litMat);
  // fenêtres du soir : du verre comme les autres le jour, elles s'allument au crépuscule
  const eveMat = plain('#41525f', { roughness: 0.12, metalness: 0.3, envMapIntensity: 0.7, emissive: '#ffb869', emissiveIntensity: 0 });
  const lateMat = plain('#41525f', { roughness: 0.12, metalness: 0.3, envMapIntensity: 0.7, emissive: '#ffd9ac', emissiveIntensity: 0 });
  M.glassShop.emissive.set('#ffad5c'); M.glassShop.emissiveIntensity = 0;
  const frameMat = plain('#f3f1ea', { roughness: 0.5 });

  // ---------------------------------------------------------------- terrain
  const W = DISTRICT.w, D = DISTRICT.d;
  batch.box(ID, M.grassTop, W, 0.5, D, 0, -0.25, 0, false);
  batch.box(ID, M.soil, W, 2.2, D, 0, -1.6, 0, false);
  batch.box(ID, M.soilDeep, W, 3.2, D, 0, -4.3, 0, false);
  batch.box(ID, M.rock, W, 3.4, D, 0, -7.6, 0, false);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  for (let i = 0; i < 70; i++) {
    const s = 0.4 + rnd() * 0.9;
    const onX = rnd() < 0.5;
    const x = onX ? (rnd() - 0.5) * W : (rnd() < 0.5 ? -1 : 1) * W / 2;
    const z = onX ? (rnd() < 0.5 ? -1 : 1) * D / 2 : (rnd() - 0.5) * D;
    batch.add(rockGeo, M.rock, euler(x, -3 - rnd() * 5.5, z, rnd() * 3, rnd() * 3, 0, s, s * 0.8, s), false);
  }

  // Campagne autour : un anneau de terrain percé à la taille du quartier.
  const outer = new THREE.Shape();
  outer.moveTo(-2400, -2400); outer.lineTo(2400, -2400); outer.lineTo(2400, 2400); outer.lineTo(-2400, 2400); outer.lineTo(-2400, -2400);
  const hole = new THREE.Path();
  hole.moveTo(-W / 2, -D / 2); hole.lineTo(-W / 2, D / 2); hole.lineTo(W / 2, D / 2); hole.lineTo(W / 2, -D / 2); hole.lineTo(-W / 2, -D / 2);
  outer.holes.push(hole);
  const ringGeo = new THREE.ShapeGeometry(outer);
  ringGeo.rotateX(-Math.PI / 2);
  const landMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: tex.grass.map, roughness: 1 });
  surfaces.set(tex.grass, [...(surfaces.get(tex.grass) ?? []), landMat]);
  const land = new THREE.Mesh(ringGeo, landMat);
  land.receiveShadow = true;
  scene.add(land);

  // ---------------------------------------------------------------- rues
  const reserved: number[][] = [];
  const reserve = (x0: number, z0: number, x1: number, z1: number) => reserved.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
  const hits = (r: number[]) => reserved.some((b) => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1]);
  type Street = { axis: 'x' | 'z'; c: number; a: number; b: number; cross: number[]; outer: number };
  const streets: Street[] = [];
  ZS.forEach((z) => streets.push({ axis: 'x', c: z, a: XS[0], b: XS[2], cross: XS, outer: z === 16 ? 1 : z === -16 ? -1 : 0 }));
  XS.forEach((x) => streets.push({ axis: 'z', c: x, a: ZS[0], b: ZS[2], cross: ZS, outer: x === 20 ? 1 : x === -24 ? -1 : 0 }));
  const marks: THREE.Matrix4[] = [];
  streets.forEach((s) => {
    const P = (u: number, v: number): [number, number] => (s.axis === 'x' ? [u, v] : [v, u]);
    const S = (lu: number, lv: number): [number, number] => (s.axis === 'x' ? [lu, lv] : [lv, lu]);
    const len = s.b - s.a, mid = (s.a + s.b) / 2;
    let [x, z] = P(mid, s.c);
    let [w, d] = S(len + 6, 6);
    batch.box(ID, M.asphalt, w, 0.1, d, x, 0.05, z, false);
    [-1, 1].forEach((side) => {
      const v = s.c + side * 3.75;
      const segs: [number, number][] = s.outer === side
        ? [[s.a - 4.5, s.b + 4.5]]
        : s.cross.slice(0, -1).map((c0, k) => [c0 + 3, s.cross[k + 1] - 3] as [number, number]);
      segs.forEach(([a, b]) => {
        [x, z] = P((a + b) / 2, v); [w, d] = S(b - a, 1.5);
        batch.box(ID, M.pavement, w, 0.2, d, x, 0.1, z, false);
        [x, z] = P((a + b) / 2, s.c + side * 3.03); [w, d] = S(b - a, 0.16);
        batch.box(ID, M.curb, w, 0.22, d, x, 0.11, z, false);
      });
    });
    for (let k = 0; k < s.cross.length - 1; k++) {
      for (let u = s.cross[k] + 5.5; u < s.cross[k + 1] - 5; u += 3) {
        const [px, pz] = P(u + 0.75, s.c); const [sx, sz] = S(1.5, 0.13);
        marks.push(euler(px, 0.105, pz, 0, 0, 0, sx, 0.01, sz));
      }
    }
    s.cross.forEach((cu) => [-1, 1].forEach((dir) => {
      const u0 = cu + dir * 4.1;
      if (u0 < s.a - 1 || u0 > s.b + 1) return;
      for (let i = -2; i <= 2; i++) {
        const [px, pz] = P(u0, s.c + i * 1.1); const [sx, sz] = S(1.6, 0.5);
        marks.push(euler(px, 0.105, pz, 0, 0, 0, sx, 0.01, sz));
      }
    }));
    s.axis === 'x' ? reserve(s.a - 4.5, s.c - 4.5, s.b + 4.5, s.c + 4.5) : reserve(s.c - 4.5, s.a - 4.5, s.c + 4.5, s.b + 4.5);
  });
  XS.forEach((x) => ZS.forEach((z) => {
    reserve(x - 4.6, z - 4.6, x + 4.6, z + 4.6);
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => batch.box(ID, M.pavement, 1.5, 0.2, 1.5, x + a * 3.75, 0.1, z + b * 3.75, false));
  }));
  const markMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.paint, marks.length);
  marks.forEach((m, i) => markMesh.setMatrixAt(i, m));
  markMesh.receiveShadow = true;
  scene.add(markMesh);

  // ---------------------------------------------------------------- immeubles
  function house(cx: number, cz: number, w: number, d: number, floors: number, theta: number) {
    const H = place(cx, 0, cz, theta);
    const rel = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().multiplyMatrices(H, place(x, y, z, ry, sx, sy, sz));
    const relE = (x: number, y: number, z: number, rx: number, sx: number, sy: number, sz: number) => new THREE.Matrix4().multiplyMatrices(H, euler(x, y, z, rx, 0, 0, sx, sy, sz));
    const GF = 3.1, FH = 2.9;
    const Ht = GF + floors * FH;
    const wall = rnd() < 0.22 ? pick(bricks) : pick(walls);
    const rendered = !bricks.includes(wall);
    batch.box(H, wall, w, Ht, d, 0, Ht / 2, 0);
    batch.box(H, M.stone, w + 0.06, 0.7, d + 0.06, 0, 0.35, 0);
    batch.box(H, M.stone, w + 0.14, 0.16, d + 0.14, 0, GF, 0, false);
    batch.box(H, M.stone, w + 0.4, 0.32, d + 0.4, 0, Ht + 0.12, 0);
    // rez-de-chaussée : boutique ou porte
    const front = d / 2;
    if (rnd() < 0.5) {
      const sw = Math.min(w - 0.8, 4.6);
      batch.box(H, pick(shopColors), sw + 0.3, 2.6, 0.14, 0, 1.4, front + 0.07);
      batch.box(H, M.glassShop, sw - 0.3, 1.9, 0.05, 0, 1.25, front + 0.15, false);
      const awn = pick(fabric); // tiré même sans store : la suite du hasard de la ville ne bouge pas
      const at = new THREE.Vector3(0, 2.6, front + 0.52).applyMatrix4(H);
      if (!underCamera(at.x, at.z)) batch.add(boxUV(sw + 0.2, 0.05, 1.05), awn, relE(0, 2.6, front + 0.52, 0.42, 1, 1, 1));
    } else {
      const dx = (rnd() - 0.5) * (w - 2);
      batch.box(H, M.stone, 1.5, 2.6, 0.1, dx, 1.3, front + 0.05);
      batch.box(H, M.wood, 1.1, 2.3, 0.12, dx, 1.15, front + 0.08);
      if (w > 4.5) {
        const wx = dx > 0 ? dx - 2 : dx + 2;
        winGlass.push(rel(wx, 1.7, front + 0.03, 0, 0.8, 1.2, 0.02));
        winBar.push(rel(wx, 2.35, front + 0.06, 0, 1, 0.08, 0.08), rel(wx, 1.05, front + 0.06, 0, 1, 0.08, 0.08), rel(wx - 0.46, 1.7, front + 0.06, 0, 0.08, 1.36, 0.08), rel(wx + 0.46, 1.7, front + 0.06, 0, 0.08, 1.36, 0.08));
      }
    }
    // étages
    const cols = Math.max(1, Math.floor((w - 0.6) / 1.75));
    const sp = w / cols;
    const hasShutters = rnd() < 0.6;
    const sh = hasShutters ? Math.floor(rnd() * shutterMats.length) : -1;
    const balcony = floors >= 2 && rnd() < 0.4;
    for (let f = 0; f < floors; f++) {
      const y = GF + 0.4 + f * FH + 1.0;
      for (let c = 0; c < cols; c++) {
        const x = -w / 2 + sp * (c + 0.5);
        for (const side of [1, -1]) {
          const z = side * front;
          const ry = side > 0 ? 0 : Math.PI;
          const loc = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => rel(side > 0 ? lx : -lx, ly, z + side * lz, ry, sx, sy, sz);
          const lit = rnd();
          (lit < 0.1 ? winLit : lit < 0.24 ? winEve : lit < 0.36 ? winLate : winGlass).push(loc(x, y, 0.02, 0.82, 1.5, 0.02));
          winBar.push(loc(x, y + 0.78, 0.07, 1.0, 0.09, 0.12), loc(x, y - 0.78, 0.07, 1.0, 0.09, 0.12), loc(x - 0.46, y, 0.07, 0.09, 1.6, 0.12), loc(x + 0.46, y, 0.07, 0.09, 1.6, 0.12), loc(x, y, 0.05, 0.05, 1.5, 0.05), loc(x, y + 0.2, 0.05, 0.82, 0.05, 0.05));
          winSill.push(loc(x, y - 0.86, 0.12, 1.1, 0.08, 0.24));
          if (rendered) winSurround.push(loc(x, y + 0.88, 0.04, 1.2, 0.16, 0.08), loc(x - 0.56, y, 0.04, 0.14, 1.72, 0.08), loc(x + 0.56, y, 0.04, 0.14, 1.72, 0.08));
          if (sh >= 0 && side > 0) shutters[sh].push(loc(x - 0.72, y, 0.05, 0.46, 1.6, 0.04), loc(x + 0.72, y, 0.05, 0.46, 1.6, 0.04));
        }
      }
      if (balcony && f === 0) {
        batch.box(H, M.stone, w * 0.86, 0.12, 0.75, 0, GF + 0.4 + 0.06, front + 0.38);
        batch.box(H, M.iron, w * 0.86, 0.05, 0.05, 0, GF + 0.4 + 1.0, front + 0.73, false);
        for (let b = -w * 0.43; b <= w * 0.43; b += 0.14) batch.box(H, M.iron, 0.025, 0.9, 0.025, b, GF + 0.4 + 0.55, front + 0.73, false);
      }
    }
    // descente d'eau pluviale, de la gouttière au trottoir
    batch.add(new THREE.CylinderGeometry(0.05, 0.05, Ht + 0.2, 8), M.gutter, rel(w / 2 - 0.18, (Ht + 0.2) / 2, front + 0.12), false);
    // toiture
    batch.box(H, M.gutter, w + 0.5, 0.12, 0.14, 0, Ht + 0.3, front + 0.28, false);
    batch.box(H, M.gutter, w + 0.5, 0.12, 0.14, 0, Ht + 0.3, -front - 0.28, false);
    const roofKind = rnd();
    if (roofKind < 0.75) {
      const rise = Math.min(3.4, d * 0.42);
      const mat = roofKind < 0.45 ? M.tiles : M.slate;
      batch.add(gableRoof(w, d, rise, 0.35), mat, rel(0, Ht + 0.28, 0));
      const nCh = 1 + Math.floor(rnd() * 2);
      for (let k = 0; k < nCh; k++) {
        const chx = (rnd() - 0.5) * (w - 1.5);
        batch.box(H, M.brickChimney, 0.7, 2.2, 1.0, chx, Ht + rise * 0.6, -d * 0.12);
        batch.box(H, M.stone, 0.85, 0.12, 1.15, chx, Ht + rise * 0.6 + 1.12, -d * 0.12, false);
      }
      if (mat === M.slate && w > 5) {
        const nD = Math.max(1, Math.floor(w / 3.2));
        for (let k = 0; k < nD; k++) {
          const dx = -w / 2 + (w / nD) * (k + 0.5);
          const zz = d * 0.22, yy = Ht + 0.28 + rise * (1 - (zz + 0.35) / (d / 2 + 0.35)) * 0.95;
          batch.box(H, walls[0], 1.1, 1.3, 1.1, dx, yy + 0.4, zz);
          batch.add(gableRoof(1.1, 1.1, 0.6, 0.12), M.zinc, rel(dx, yy + 1.05, zz, Math.PI / 2));
          winGlass.push(rel(dx, yy + 0.45, zz + 0.56, 0, 0.6, 0.85, 0.02));
          winBar.push(rel(dx, yy + 0.45, zz + 0.6, 0, 0.72, 0.06, 0.06), rel(dx, yy + 0.45, zz + 0.6, 0, 0.06, 0.95, 0.06));
        }
      }
    } else {
      batch.box(H, M.zinc, w - 0.1, 0.12, d - 0.1, 0, Ht + 0.32, 0, false);
      batch.box(H, M.stone, w + 0.1, 0.6, 0.2, 0, Ht + 0.55, front, false);
      batch.box(H, M.stone, w + 0.1, 0.6, 0.2, 0, Ht + 0.55, -front, false);
      if (rnd() < 0.7) batch.box(H, M.zinc, 1.6, 0.9, 1.2, (rnd() - 0.5) * (w - 2), Ht + 0.85, (rnd() - 0.5) * (d - 2));
    }
  }

  // ---------------------------------------------------------------- bâtiments qu'on visite (keys.ts)
  const woodDark = new THREE.MeshStandardMaterial({ color: '#7a5236', map: tex.wood.map, roughness: 0.7 });
  const keySet = buildKeys(scene, { tex, rnd, surfaceMat, plain, M }, quality);
  (Object.keys(KEYS) as KeyName[]).forEach((n) => {
    const k = KEYS[n];
    const hw = (Math.abs(Math.cos(k.theta)) * k.w + Math.abs(Math.sin(k.theta)) * k.d) / 2 + 0.3;
    const hd = (Math.abs(Math.sin(k.theta)) * k.w + Math.abs(Math.cos(k.theta)) * k.d) / 2 + 0.3;
    reserve(k.x - hw, k.z - hd, k.x + hw, k.z + hd);
  });

  // ---------------------------------------------------------------- place du Marché
  const PZ = place(-12, 0, -25);
  batch.box(PZ, M.cobbles, 17, 0.16, 8.6, 0, 0.08, 0, false);
  reserve(-21, -29.5, -3, -20.5);
  const fountainStone = M.stone;
  batch.add(new THREE.CylinderGeometry(2.1, 2.3, 0.65, 40), fountainStone, new THREE.Matrix4().multiplyMatrices(PZ, place(0, 0.33, 0)));
  batch.add(new THREE.CylinderGeometry(0.35, 0.5, 1.4, 20), fountainStone, new THREE.Matrix4().multiplyMatrices(PZ, place(0, 0.9, 0)));
  batch.add(new THREE.CylinderGeometry(0.9, 0.6, 0.25, 24), fountainStone, new THREE.Matrix4().multiplyMatrices(PZ, place(0, 1.6, 0)));
  const water = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.05, 40), new THREE.MeshStandardMaterial({ color: '#4d7f99', roughness: 0.08, metalness: 0.1, envMapIntensity: 0.8 }));
  water.position.set(-12, 0.6, -25); scene.add(water);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 1.2, 10), new THREE.MeshStandardMaterial({ color: '#d8f0fb', transparent: true, opacity: 0.6, roughness: 0.05 }));
  jet.position.set(-12, 2.3, -25); scene.add(jet);
  const ripple = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 48), new THREE.MeshStandardMaterial({ color: '#eaf7ff', transparent: true, opacity: 0.6 }));
  ripple.rotation.x = Math.PI / 2; ripple.position.set(-12, 0.63, -25); scene.add(ripple);
  // étals du marché
  [-5.5, 5.5].forEach((sx, k) => {
    const S = new THREE.Matrix4().multiplyMatrices(PZ, place(sx, 0, 2, 0));
    batch.box(S, M.wood, 3, 0.9, 1.2, 0, 0.45, 0);
    [[-1.4, -0.55], [1.4, -0.55], [-1.4, 0.55], [1.4, 0.55]].forEach(([x, z]) => batch.box(S, M.iron, 0.06, 2.4, 0.06, x, 1.2, z, false));
    batch.add(boxUV(3.4, 0.04, 1.6), fabric[k === 0 ? 0 : 1], new THREE.Matrix4().multiplyMatrices(S, euler(0, 2.45, 0, 0.12, 0, 0)));
    const produce = ['#c0392b', '#e0b33a', '#5b8a4f', '#d9772b'];
    for (let i = 0; i < 6; i++) batch.box(S, plain(produce[i % 4], { roughness: 0.7 }), 0.42, 0.18, 0.5, -1.15 + i * 0.46, 1.0, 0, false);
  });
  // terrasse de café
  for (let i = 0; i < 3; i++) {
    const T = new THREE.Matrix4().multiplyMatrices(PZ, place(-6.5 + i * 1.9, 0, -2.6));
    batch.add(new THREE.CylinderGeometry(0.35, 0.35, 0.04, 16), M.iron, new THREE.Matrix4().multiplyMatrices(T, place(0, 0.75, 0)));
    batch.add(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), M.iron, new THREE.Matrix4().multiplyMatrices(T, place(0, 0.38, 0)), false);
    batch.add(new THREE.ConeGeometry(1.1, 0.5, 8, 1, true), fabric[2], new THREE.Matrix4().multiplyMatrices(T, place(0, 2.3, 0)));
    batch.add(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 6), M.iron, new THREE.Matrix4().multiplyMatrices(T, place(0, 1.2, 0)), false);
  }
  // accès au sous-sol
  batch.box(PZ, plain('#1c1e22'), 2.6, 0.05, 1.8, 6.4, 0.18, -2.8, false);
  batch.box(PZ, M.stone, 2.8, 1.1, 0.14, 6.4, 0.7, -1.85);
  batch.box(PZ, M.stone, 0.14, 1.1, 1.8, 5.05, 0.7, -2.8);
  batch.box(PZ, M.stone, 0.14, 1.1, 1.8, 7.75, 0.7, -2.8);

  // ---------------------------------------------------------------- chantier
  // procédural, en attendant le modèle (tools/quartier/chantier.py), qui le remplace
  const siteBatch = new Batch(), siteGroup = new THREE.Group();
  const LT = place(29, 0, -8);
  siteBatch.box(LT, M.dirt, 9, 0.1, 9, 0, 0.05, 0, false);
  reserve(24.4, -12.6, 33.6, -3.4);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    siteBatch.box(LT, plain('#d8d4cc', { roughness: 0.6, metalness: 0.4 }), 2.2, 1.9, 0.04, Math.cos(a) * 4.35, 0.95, Math.sin(a) * 4.35, true, -a + Math.PI / 2);
  }
  siteBatch.box(LT, plain('#d6dbe0'), 4.8, 2.5, 2.3, -1.6, 1.25, 2.4);
  for (let i = 0; i < 3; i++) siteBatch.box(LT, M.wood, 3, 0.2, 1.1, 1.8, 0.2 + i * 0.22, 2.6, true, 0.1 * i);
  const crane = new THREE.Group(); crane.position.set(31.4, 0, -10.2); scene.add(crane);
  const craneM = new THREE.MeshStandardMaterial({ color: '#e0b33a', roughness: 0.6, metalness: 0.3 });
  const cm = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  for (let i = 0; i < 4; i++) cm(boxUV(0.08, 22, 0.08), craneM, (i % 2 ? 0.35 : -0.35), 11, (i < 2 ? 0.35 : -0.35), crane);
  for (let y = 1; y < 22; y += 1.4) { cm(boxUV(0.8, 0.06, 0.06), craneM, 0, y, 0.35, crane); cm(boxUV(0.8, 0.06, 0.06), craneM, 0, y, -0.35, crane); cm(boxUV(0.06, 0.06, 0.8), craneM, 0.35, y + 0.7, 0, crane); cm(boxUV(0.06, 0.06, 0.8), craneM, -0.35, y + 0.7, 0, crane); }
  const jib = new THREE.Group(); jib.position.y = 22; crane.add(jib);
  cm(boxUV(18, 0.6, 0.6), craneM, 5, 0, 0, jib);
  cm(boxUV(2, 1.4, 1.4), plain('#55595e', {}, false), -3.6, -0.3, 0, jib);
  cm(boxUV(1.6, 1.6, 1.6), new THREE.MeshStandardMaterial({ color: '#e8e4d8', roughness: 0.4 }), 0, 1, 0, jib);
  cm(boxUV(0.03, 9, 0.03), plain('#222', {}, false), 10, -4.5, 0, jib);
  const load = cm(boxUV(2.4, 0.3, 0.8), woodDark, 10, -9.1, 0, jib);
  const lotSign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: plateTexture('Votre projet ?', '#0f3a2e'), transparent: true, side: THREE.DoubleSide, toneMapped: false }));
  lotSign.position.set(24.2, 2.3, -8); lotSign.rotation.y = -Math.PI / 2; scene.add(lotSign);

  // arrêt de bus, rue du Four : un poteau au bord du trottoir de la boulangerie (un abri barrerait
  // le passage). Côté nord, il était sur le trajet de la caméra, qui le traversait vers s = 1,9.
  batch.add(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8), M.iron, place(-17, 1.4, 12.8));
  const busSign = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: plateTexture('BUS', '#13306f', 320, 160, 96), transparent: true, side: THREE.DoubleSide, toneMapped: false }));
  busSign.position.set(-17, 2.55, 12.8); busSign.rotation.y = Math.PI / 2; scene.add(busSign);

  // ---------------------------------------------------------------- remplissage
  const LX = W / 2 - 1.5, LZ = D / 2 - 1.5;
  streets.forEach((s) => [-1, 1].forEach((side) => {
    const isOuter = s.outer === side;
    let u = s.a - (isOuter ? 10 : 0);
    const end = s.b + (isOuter ? 10 : 0);
    while (u < end) {
      const w = 4.8 + rnd() * 3.2;
      let placed = false;
      for (let d = isOuter ? 9 : 7; d >= 4.5; d -= 1) {
        const v = s.c + side * (4.6 + d / 2);
        const cu = u + w / 2;
        const [x, z] = s.axis === 'x' ? [cu, v] : [v, cu];
        const [hw, hd] = s.axis === 'x' ? [w / 2, d / 2] : [d / 2, w / 2];
        const r = [x - hw, z - hd, x + hw, z + hd];
        if (Math.abs(x) + hw > LX || Math.abs(z) + hd > LZ) break;
        if (hits(r)) continue;
        reserved.push(r);
        const theta = s.axis === 'x' ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2);
        house(x, z, w, d, isOuter ? 1 + Math.floor(rnd() * 4) : 1 + Math.floor(rnd() * 3), theta);
        placed = true;
        break;
      }
      u += placed ? w + 0.02 : 1.5;
    }
  }));

  // ---------------------------------------------------------------- mobilier et arbres
  const trunkM = plain('#5a4634', { roughness: 1 }, true);
  const leaves = ['#4c6f3a', '#5b7f42', '#3f6236', '#6a8a48'].map((c) => plain(c, { roughness: 0.95, flatShading: true }));
  const crownGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const k = 0.82 + rnd() * 0.32; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    g.computeVertexNormals();
    return g;
  })();
  // Arbres, lampadaires et bornes : un lot à part, remplacé par les modèles de `props.ts`
  // dès qu'ils arrivent ; on note où chacun est planté.
  const propBatch = new Batch();
  const props: Props = { trees: [], lamps: [], bollards: [], benches: [], group: new THREE.Group() };
  const tree = (x: number, z: number, s: number, street = false) => {
    props.trees.push({ x, z, s, street });
    propBatch.add(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 3 * s, 8), trunkM, place(x, 1.5 * s + 0.1, z));
    const lm = pick(leaves);
    for (let k = 0; k < 4; k++) {
      const a = rnd() * 6.28, r = rnd() * 0.8 * s;
      propBatch.add(crownGeo, lm, euler(x + Math.cos(a) * r, 3.4 * s + rnd() * 0.9 * s, z + Math.sin(a) * r, rnd(), rnd(), 0, 1.3 * s, 1.1 * s, 1.3 * s));
    }
  };
  const lampHead = new THREE.MeshStandardMaterial({ color: '#fff4d8', emissive: '#ffe2a8', emissiveIntensity: 0.25, roughness: 0.2 });
  const poleM = plain('#203028', { roughness: 0.4, metalness: 0.6 });
  const lamp = (x: number, z: number) => {
    props.lamps.push({ x, z });
    propBatch.add(new THREE.CylinderGeometry(0.06, 0.1, 4, 10), poleM, place(x, 2.1, z));
    propBatch.add(new THREE.CylinderGeometry(0.22, 0.12, 0.5, 6), lampHead, place(x, 4.3, z), false);
    propBatch.add(new THREE.ConeGeometry(0.3, 0.25, 6), poleM, place(x, 4.65, z));
  };
  const bollard = (x: number, z: number) => { props.bollards.push({ x, z }); propBatch.add(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 10), poleM, place(x, 0.55, z)); };
  // chemin des passants, échantillonné : aucun objet ne s'y pose
  const walkPts: THREE.Vector3[] = walkways().flatMap((w) => w.c.getSpacedPoints(Math.ceil(w.len / 0.4)));
  const clearOfWalk = (x: number, z: number, r: number) => walkPts.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > r * r);
  const nearKey = (x: number, z: number) => Object.values(KEYS).some((k) => Math.abs(x - k.x) < Math.max(k.w, k.d) / 2 + 2.5 && Math.abs(z - k.z) < Math.max(k.w, k.d) / 2 + 2.5);
  const nearCross = (x: number, z: number) => XS.some((cx) => ZS.some((cz) => Math.abs(x - cx) < 5.5 && Math.abs(z - cz) < 5.5));
  streets.forEach((s) => [-1, 1].forEach((side) => {
    // rues étroites (6 m de chaussée, trottoirs de 1,5 m) : pas d'arbres, ils entreraient dans
    // les façades ; un lampadaire sur deux emplacements, au bord du trottoir
    for (let u = s.a + 1; u <= s.b - 1; u += 6) {
      const v = s.c + side * 3.06;
      const [x, z] = s.axis === 'x' ? [u, v] : [v, u];
      if (nearCross(x, z) || nearKey(x, z) || (Math.abs(x + 17) < 2.5 && Math.abs(z - 12.8) < 1.5)) continue;
      if (!(Math.round(u / 6) % 2) && clearOfWalk(x, z, 0.4)) lamp(x, z);
    }
  }));
  XS.forEach((x) => ZS.forEach((z) => [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => {
    if (clearOfWalk(x + a * 3.4, z + b * 4.6, 0.42)) bollard(x + a * 3.4, z + b * 4.6);
    if (clearOfWalk(x + a * 4.6, z + b * 3.4, 0.42)) bollard(x + a * 4.6, z + b * 3.4);
  })));
  // arbres des cœurs d'îlot : toute la couronne (environ 3 m de rayon à l'échelle 1) doit être
  // libre d'immeubles et de rues, pas seulement le pied
  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * (W - 4), z = (rnd() - 0.5) * (D - 4), s = 0.65 + rnd() * 0.25, c = 2.9 * s;
    const r = [x - c, z - c, x + c, z + c];
    if (!hits(r)) { tree(x, z, s); reserved.push(r); }
  }
  [[-19, -21.6], [-19, -28.4], [-5, -21.6], [-5, -28.4]].forEach(([x, z]) => tree(x, z, 1.1, true));
  // bancs autour de la fontaine, tournés vers elle (seulement avec les modèles)
  [[-14.2, -21.9], [-9.8, -21.9], [-12, -28.7]].forEach(([x, z]) => props.benches.push({ x, z, ry: Math.atan2(-12 - x, -25 - z) }));

  // plaques de rue émaillées, aux virages
  const plate = (text: string, w: number, x: number, y: number, z: number, ry: number, bg?: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: plateTexture(text, bg), transparent: true, side: THREE.FrontSide, toneMapped: false }));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
    // l'autre face se lit aussi à l'endroit
    const back = m.clone(); back.rotation.y = ry + Math.PI; scene.add(back);
    batch.add(new THREE.CylinderGeometry(0.05, 0.05, y, 8), poleM, place(x, y / 2, z - Math.sign(z) * 0.08));
  };
  plate('Rue du Four', 2.8, -20.6, 3.3, 20.7, -Math.PI / 2 + 0.25);
  plate('Avenue des Sports', 3.2, 24.7, 3.3, 12.4, -0.2);
  plate('Rue des Associations', 3.6, 16.2, 3.3, -20.7, Math.PI / 2 - 0.2);
  plate('Place du Marché', 3, -12, 3.5, -29.8, 0);
  plate('Salle des machines', 2.2, -5.6, 1.9, -27.1, 0, '#0f3a2e');

  // ---------------------------------------------------------------- sous-sol
  const RM = place(-12, -5.6, -25);
  batch.box(RM, M.concrete, 14, 0.2, 7.6, 0, -1.55, 0, false);
  batch.box(RM, M.concrete, 14, 3.4, 0.2, 0, 0.15, -3.8, false);
  batch.box(RM, M.concrete, 0.2, 3.4, 7.6, -7, 0.15, 0, false);
  batch.box(RM, M.concrete, 14, 0.2, 7.6, 0, 1.85, 0, false);
  const racks: THREE.MeshStandardMaterial[] = [];
  const rackBody = new THREE.MeshStandardMaterial({ color: '#17191d', roughness: 0.4, metalness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const R = new THREE.Matrix4().multiplyMatrices(RM, place(-4.8 + i * 2.4, -0.15, -2.6));
    batch.add(boxUV(1.3, 2.7, 1.1), rackBody, R);
    for (let k = 0; k < 8; k++) {
      const led = new THREE.MeshStandardMaterial({ color: '#7ed3a8', emissive: '#7ed3a8', emissiveIntensity: 0.3 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.02), led);
      m.applyMatrix4(new THREE.Matrix4().multiplyMatrices(R, place(0, -1.05 + k * 0.3, 0.56)));
      scene.add(m); racks.push(led);
    }
  }
  batch.box(RM, woodDark, 2.4, 0.08, 1, 3.6, -0.6, 1.6);
  batch.box(RM, plain('#0d0f12', { roughness: 0.2 }), 1, 0.65, 0.05, 3.6, -0.2, 1.3);
  const roomLights = [new THREE.PointLight('#dfe8ff', 0, 18, 1.5), new THREE.PointLight('#7ed3a8', 0, 22, 1.5)];
  roomLights[0].position.set(-12, -4.2, -23); roomLights[1].position.set(-12, -5, -27);
  roomLights.forEach((l) => scene.add(l));
  const pipeM = plain('#7d7a75', { roughness: 0.5, metalness: 0.5 });
  ZS.forEach((z) => batch.add(new THREE.CylinderGeometry(0.4, 0.4, W, 16), pipeM, euler(0, -1.8, z, 0, 0, Math.PI / 2), false));
  XS.forEach((x) => batch.add(new THREE.CylinderGeometry(0.25, 0.25, D, 12), pipeM, euler(x, -2.6, 0, Math.PI / 2, 0, 0), false));

  const cableMat = new THREE.MeshStandardMaterial({ color: '#7ed3a8', emissive: '#7ed3a8', emissiveIntensity: 0.9, transparent: true, opacity: 0, depthWrite: false });
  const plotMaterial = new THREE.MeshStandardMaterial({ color: '#f2c98a', emissive: '#f2c98a', emissiveIntensity: 0.6, transparent: true, opacity: 0, depthWrite: false });
  const routes = [
    [V(-10, 0.1, 8.4), V(-10, -2.4, 8.4), V(-2.5, -2.6, 6), V(-2.5, -2.8, -12), V(-9, -3.2, -20), V(-10, -4.4, -26.5)],
    [V(12.4, 0.1, 8.6), V(12.4, -2.4, 8.6), V(14, -2.6, 0.5), V(-1.5, -2.8, 0.5), V(-1.5, -3, -14), V(-8, -3.4, -21), V(-12, -4.4, -26.5)],
    [V(-12, 0.1, -8.4), V(-12, -2.4, -8.4), V(-13, -2.8, -16), V(-14, -4.4, -26.5)],
    [V(9, 0.1, -8), V(9, -2.4, -8), V(7, -2.6, -14), V(-2, -3, -19), V(-9, -3.6, -22), V(-11, -4.4, -26.5)],
    [V(29, 0.1, -8), V(28, -2.4, -8), V(21, -2.8, -14), V(4, -3, -20), V(-8, -4.4, -26.5)],
  ];
  const curves = routes.map((pts, i) => {
    const c = new THREE.CatmullRomCurve3(pts);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(c, 90, 0.08, 8, false), i === 4 ? plotMaterial : cableMat));
    return c;
  });

  // ---------------------------------------------------------------- au-delà : la ville et la campagne
  const farNight = buildFar(scene, tex, rnd, quality);

  // ---------------------------------------------------------------- fusion
  batch.flush(scene);
  propBatch.flush(props.group);
  siteBatch.flush(siteGroup);
  scene.add(siteGroup);
  scene.add(props.group);
  const instanced = (list: THREE.Matrix4[], mat: THREE.Material, cast = false) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = cast; im.receiveShadow = true;
    scene.add(im);
  };
  instanced(winGlass, glassMat);
  instanced(winLit, litMat);
  instanced(winEve, eveMat);
  instanced(winLate, lateMat);
  instanced(winBar, frameMat, quality === 'high');
  instanced(winSill, M.stone);
  instanced(winSurround, M.stone, quality === 'high');
  shutters.forEach((l, i) => instanced(l, shutterMats[i], quality === 'high'));

  // Le matériau des fenêtres doit aussi s'effacer ; il est créé hors de `plain`.
  [glassMat, frameMat].forEach((m) => { if (!fade.includes(m)) fade.push(m); });
  // Les meubles intérieurs et le bâtiment clé restent visibles : on les montre.

  return {
    fade,
    props,
    site: { group: siteGroup, crane },
    surfaces,
    keys: keySet,
    cables: { curves, material: cableMat, plotMaterial },
    racks,
    roomLights,
    anim: { jet, ripple, jib, load },
    night(k) {
      litMat.emissiveIntensity = 0.35 + k * 0.85;
      // les fenêtres du soir s'allument après les premières
      eveMat.emissiveIntensity = Math.max(0, (k - 0.35) / 0.65) * 0.8;
      lateMat.emissiveIntensity = Math.max(0, (k - 0.75) / 0.25) * 0.4;
      M.glassShop.emissiveIntensity = k * 0.5;
      farNight(k);
    },
  };
}

/**
 * Ville lointaine : îlots instanciés le long d'une trame de rues, bois,
 * collines. Pas de détail : la brume s'en charge. Elle donne la profondeur
 * qui manquait au quartier posé dans le vide.
 */
function buildFar(scene: THREE.Scene, tex: Textures, rnd: Rnd, quality: 'high' | 'low'): (k: number) => void {
  const inner = { x: DISTRICT.w / 2 + 6, z: DISTRICT.d / 2 + 6 };
  const R = quality === 'high' ? 260 : 170;
  const bodies: THREE.Matrix4[] = [], roofs: THREE.Matrix4[] = [], colors: THREE.Color[] = [];
  const roads: THREE.Matrix4[] = [];
  const tints = ['#efe6d6', '#e6d6c0', '#dcdcd4', '#efe0c0', '#d8c8b0', '#e8e0d8', '#cfd6d8'].map((c) => new THREE.Color(c));
  const step = 36;
  const q = new THREE.Quaternion();
  for (let gx = -R; gx < R; gx += step) for (let gz = -R; gz < R; gz += step) {
    const cx = gx + step / 2, cz = gz + step / 2;
    const dist = Math.hypot(cx, cz);
    // la ville commence au bord du quartier : on n'omet que ce qui le chevauche
    const edge = { x: DISTRICT.w / 2 + 3, z: DISTRICT.d / 2 + 3 };
    const overlaps = (x: number, z: number, hx: number, hz: number) => Math.abs(x) - hx < edge.x && Math.abs(z) - hz < edge.z;
    if (overlaps(cx, cz, step / 2 - 4.5, step / 2 - 4.5) && Math.abs(cx) < edge.x && Math.abs(cz) < edge.z) continue;
    // la trame de rues : bords ouest et sud de chaque îlot
    if (!overlaps(gx, cz, 3.5, step / 2 + 3.5)) roads.push(new THREE.Matrix4().compose(new THREE.Vector3(gx, 0.02, cz), new THREE.Quaternion(), new THREE.Vector3(7, 0.04, step + 7)));
    if (!overlaps(cx, gz, step / 2 + 3.5, 3.5)) roads.push(new THREE.Matrix4().compose(new THREE.Vector3(cx, 0.02, gz), new THREE.Quaternion(), new THREE.Vector3(step + 7, 0.04, 7)));
    // la ville s'éclaircit vers la campagne
    const density = Math.max(0, 1 - dist / R) * 2.2;
    if (rnd() > density) continue;
    const blockHalf = step / 2 - 4.5;
    // emprises déjà bâties dans cet îlot : les immeubles des côtés voisins se rejoignent aux angles
    const taken: [number, number, number, number][] = [];
    for (const side of [-1, 1]) for (const axis of [0, 1]) {
      let u = -blockHalf;
      while (u < blockHalf - 4) {
        const w = 5 + rnd() * 4, d = 7 + rnd() * 3;
        const floors = 1 + Math.floor(rnd() * (dist < 120 ? 4 : 2));
        const h = 3 + floors * 2.9;
        const lx = axis ? u + w / 2 : side * (blockHalf - d / 2);
        const lz = axis ? side * (blockHalf - d / 2) : u + w / 2;
        if (Math.abs(lx) > blockHalf || Math.abs(lz) > blockHalf) { u += w; continue; }
        const ry = axis ? 0 : Math.PI / 2;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
        const x = cx + lx, z = cz + lz;
        if (overlaps(x, z, Math.max(w, d) / 2, Math.max(w, d) / 2)) { u += w + 0.1; continue; }
        // emprise réelle (w le long de la rue, d en profondeur) ; un immeuble ne chevauche jamais un autre
        const hx = (axis ? w : d) / 2, hz = (axis ? d : w) / 2;
        if (taken.some(([a, b, c, e]) => x - hx < c && x + hx > a && z - hz < e && z + hz > b)) { u += w + 0.1; continue; }
        taken.push([x - hx - 0.05, z - hz - 0.05, x + hx + 0.05, z + hz + 0.05]);
        bodies.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(w, h, d)));
        roofs.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h, z), q, new THREE.Vector3(w, Math.min(3, d * 0.4), d)));
        colors.push(tints[Math.floor(rnd() * tints.length)]);
        u += w + 0.1;
      }
    }
  }
  // Façades peintes : un rez-de-chaussée et des étages de fenêtres, teintés par immeuble.
  // Une seule texture pour tous ; l'étirement selon la taille de l'immeuble ne se voit pas à distance.
  const facade = document.createElement('canvas');
  facade.width = 256; facade.height = 256;
  const fg = facade.getContext('2d');
  if (fg) {
    fg.fillStyle = '#f2ede4'; fg.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 600; i++) { fg.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '90,80,70'},0.05)`; fg.fillRect(rnd() * 256, rnd() * 256, 3, 3); }
    fg.fillStyle = '#d9d2c4'; fg.fillRect(0, 196, 256, 6);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      const x = 18 + c * 60, y = 18 + r * 60;
      fg.fillStyle = '#e6dfd2'; fg.fillRect(x - 4, y - 4, 38, 50);
      fg.fillStyle = rnd() < 0.12 ? '#c9a873' : '#3c4a55'; fg.fillRect(x, y, 30, 42);
      fg.fillStyle = 'rgba(255,255,255,0.18)'; fg.fillRect(x, y, 30, 3);
    }
    for (let c = 0; c < 4; c++) { fg.fillStyle = c % 2 ? '#2f3a40' : '#4a3a30'; fg.fillRect(18 + c * 60, 210, 30, 46); }
  }
  const facadeTex = new THREE.CanvasTexture(facade);
  facadeTex.colorSpace = THREE.SRGBColorSpace; facadeTex.anisotropy = 4;
  // La nuit, trois répartitions de fenêtres allumées : une seule, répétée sur chaque immeuble, se voyait d'en haut.
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const LIT = [[1, 6, 7, 10], [0, 3, 9], [2, 4, 5, 11]];
  const bodyMats = LIT.map((on, v) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
      on.forEach((n, i) => { g.fillStyle = i % 2 ? '#ffc27a' : '#ff9f4a'; g.fillRect(18 + (n % 4) * 60, 18 + Math.floor(n / 4) * 60, 30, 42); });
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.9, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0 });
    const mine = bodies.map((_, i) => i).filter((i) => i % 3 === v);
    const im = new THREE.InstancedMesh(bodyGeo, mat, mine.length);
    mine.forEach((i, k) => { im.setMatrixAt(k, bodies[i]); im.setColorAt(k, colors[i]); });
    im.castShadow = true; im.receiveShadow = true;
    scene.add(im);
    return mat;
  });
  const roofGeo = gableRoof(1, 1, 1, 0.04);
  const roofMat = new THREE.MeshStandardMaterial({ color: '#b5654a', roughness: 0.8 });
  const roofMesh = new THREE.InstancedMesh(roofGeo, roofMat, roofs.length);
  roofs.forEach((m, i) => { roofMesh.setMatrixAt(i, m); roofMesh.setColorAt(i, new THREE.Color(rnd() < 0.35 ? '#4e535c' : rnd() < 0.5 ? '#a9583d' : '#bd7255')); });
  roofMesh.castShadow = true; roofMesh.receiveShadow = true;
  scene.add(roofMesh);
  const roadMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#4a4b4f', roughness: 1 }), roads.length);
  roads.forEach((m, i) => roadMesh.setMatrixAt(i, m));
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // bois et haies
  const crowns: THREE.Matrix4[] = [];
  const crownColors: THREE.Color[] = [];
  const greens = ['#3f5f34', '#4c6f3a', '#5b7f42', '#365430'].map((c) => new THREE.Color(c));
  const n = quality === 'high' ? 3500 : 1500;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 60 + Math.pow(rnd(), 0.7) * (R + 200);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    // forêt au-delà de la ville ; quelques arbres seulement entre les îlots, jamais sur le quartier
    if (Math.abs(x) < inner.x && Math.abs(z) < inner.z) continue;
    if (r < R && rnd() < 0.85) continue;
    const s = 2 + rnd() * 3;
    crowns.push(new THREE.Matrix4().compose(new THREE.Vector3(x, s * 1.2, z), new THREE.Quaternion(), new THREE.Vector3(s, s * 1.3, s)));
    crownColors.push(greens[Math.floor(rnd() * greens.length)]);
  }
  const crownMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), crowns.length);
  crowns.forEach((m, i) => { crownMesh.setMatrixAt(i, m); crownMesh.setColorAt(i, crownColors[i]); });
  crownMesh.castShadow = quality === 'high';
  scene.add(crownMesh);

  // collines à l'horizon
  const hillMat = new THREE.MeshStandardMaterial({ color: '#4b6a42', roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rnd() * 0.3;
    const r = 520 + rnd() * 160;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
    hill.scale.set(140 + rnd() * 120, 40 + rnd() * 60, 120 + rnd() * 100);
    hill.position.set(Math.cos(a) * r, -2, Math.sin(a) * r);
    scene.add(hill);
  }
  return (k) => bodyMats.forEach((m) => { m.emissiveIntensity = Math.max(0, (k - 0.2) / 0.8) * 1.5; });
}

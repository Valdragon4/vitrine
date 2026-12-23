import * as THREE from 'three';
import { Batch, boxUV, gableRoof, place } from './build';
import { buildFar } from './far';
import { makeHouses } from './houses';
import { patchShader } from './shaders';
import { buildKeys, type Keys } from './keys';
import { KEYS, type KeyName } from './layout';
import type { SurfaceUsers } from './pbr';
import type { Props } from './props';
import { Geo } from './kit';
import { walkways } from './life';
import { KERB_RADIUS } from './route';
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

export type Footprint = [number, number, number, number, number];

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
  /** Réverbères de la ville lointaine (halos seulement). */
  farLamps: { x: number; z: number }[];
  /** Emprises des maisons (x0, z0, x1, z1, hauteur) : contrôle des trajets de caméra. */
  footprints: Footprint[];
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
    // usure légère partout ; les grandes surfaces règlent la leur plus bas
    patchShader(m, { weather: { value: new THREE.Vector4(0.35, 0.3, 0.3, 0) } });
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
    asphalt: surfaceMat(tex.asphalt, '#8b8b8d', { roughness: 1 }),
    pavement: surfaceMat(tex.pavement, '#8f887c'),
    curb: surfaceMat(tex.plaster, '#a5a199'),
    stone: surfaceMat(tex.stone, '#ffffff'),
    cobbles: surfaceMat(tex.cobbles, '#ffffff'),
    grassTop: surfaceMat(tex.grass, '#ffffff', { roughness: 1 }),
    soil: surfaceMat(tex.soil, '#ffffff', { roughness: 1 }),
    soilDeep: surfaceMat(tex.soil, '#8a7a70', { roughness: 1 }),
    rock: surfaceMat(tex.concrete, '#6f6a64', { roughness: 1 }),
    paint: plain('#c9c6bc', { roughness: 0.75 }),
    tiles: surfaceMat(tex.tiles, '#ffffff', { roughness: 0.75 }),
    slate: surfaceMat(tex.slate, '#84868b', { roughness: 0.7 }),
    zinc: surfaceMat(tex.zinc, '#8d959a', { roughness: 0.45, metalness: 0 }),
    brickChimney: surfaceMat(tex.brick, '#ffffff'),
    iron: plain('#22262a', { roughness: 0.5, metalness: 0.6 }),
    gutter: plain('#5a5f64', { roughness: 0.4, metalness: 0.7 }),
    wood: surfaceMat(tex.wood, '#ffffff'),
    terracotta: surfaceMat(tex.plaster, '#a65f42'),
    plinth: surfaceMat(tex.plaster, '#aaa293'),
    concrete: surfaceMat(tex.concrete, '#ffffff'),
    dirt: surfaceMat(tex.soil, '#b89a7a', { roughness: 1 }),
  };
  // Enduits : la photo n'apporte que son grain, la teinte est la couleur vue ; l'usure suit la ville.
  const weather = (m: Mat, big: number, foot: number, run = 0, moss = 0) => { patchShader(m, { weather: { value: new THREE.Vector4(big, foot, run, moss) } }); return m; };
  const tinted = (sf: Surface, c: string, o: THREE.MeshStandardMaterialParameters = {}) => { const m = surfaceMat(sf, c, o); m.userData.tinted = true; return m; };
  [M.pavement, M.curb, M.zinc, M.terracotta, M.plinth, M.slate].forEach((m) => { m.userData.tinted = true; });
  weather(M.asphalt, 0.7, 0, 0); weather(M.pavement, 0.6, 0, 0); weather(M.curb, 0.5, 0.35, 0); weather(M.paint, 1, 0, 0);
  weather(M.zinc, 0.5, 0, 0.6); weather(M.terracotta, 0.6, 0, 0.4, 0.25); weather(M.plinth, 0.5, 0.7, 0.4);
  weather(M.tiles, 0.75, 0, 0.3, 0.45); weather(M.slate, 0.6, 0, 0.3, 0.3); weather(M.cobbles, 0.5, 0, 0); weather(M.grassTop, 0.8, 0, 0);
  weather(M.stone, 0.4, 0.5, 0.4);
  const walls = ['#d9c7a4', '#cdb48c', '#d3b5a0', '#cfcabb', '#dccb9f', '#c4a583', '#bfc3bd', '#dad2c2', '#cba98c', '#c9bd9c'].map((c) => weather(tinted(tex.plaster, c), 0.55, 0.75, 0.6));
  const bricks = [weather(surfaceMat(tex.brick, '#cfc4ba'), 0.5, 0.6, 0.5)];
  const trims = ['#cdc2aa', '#d8cfbd', '#c3b79d'].map((c) => weather(tinted(tex.plaster, c), 0.4, 0.8, 0.5));
  const fabric = ['#9c4a32', '#2f5d50', '#13306f', '#7a5a2a', '#6b4a6b', '#b23a3a'].map((c) => plain(c, { roughness: 0.95, side: THREE.DoubleSide }));

  // Vitres et menuiseries des immeubles (houses.ts). `night` : uniforme partagé, allume les pièces le soir.
  const night = { value: 0 };
  const glassMat = plain('#0a0d0f', { roughness: 0.05, metalness: 0, envMapIntensity: 1.15 });
  patchShader(glassMat, { interior: { night, shop: { value: 0 } } });
  const shopGlassMat = plain('#0a0d0f', { roughness: 0.04, metalness: 0, envMapIntensity: 1 });
  patchShader(shopGlassMat, { interior: { night, shop: { value: 1 } } });
  // vitre des devantures : presque invisible de face, elle ne montre que ses reflets
  const shopFront = new THREE.MeshPhysicalMaterial({ color: '#dfe8ea', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 1.1 });
  const paintMat = plain('#ffffff', { roughness: 0.5 });
  weather(paintMat, 0.3, 0.3, 0.25);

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
  patchShader(landMat, { weather: { value: new THREE.Vector4(0.9, 0, 0, 0.25) } });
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
  const CORNER = 3 + KERB_RADIUS;
  const isBlock = (x: number, z: number, a: number, b: number) => x + a > XS[0] && x + a < XS[2] && z + b > ZS[0] && z + b < ZS[2];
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
        : s.cross.slice(0, -1).map((c0, k) => [c0 + CORNER, s.cross[k + 1] - CORNER] as [number, number]);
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
  // la rue du Four sort du quartier vers l'ouest : c'est par là que la caméra descend dans la rue
  {
    const x0 = -W / 2, x1 = -28.5, m = (x0 + x1) / 2, l = x1 - x0;
    batch.box(ID, M.asphalt, l, 0.1, 6, m, 0.05, 16, false);
    [-1, 1].forEach((side) => { batch.box(ID, M.pavement, l, 0.2, 1.5, m, 0.1, 16 + side * 3.75, false); batch.box(ID, M.curb, l, 0.22, 0.16, m, 0.11, 16 + side * 3.03, false); });
    reserve(x0 - 2, 11.4, x1, 20.6);
  }
  // Angles des îlots : trottoir et bordure arrondis, les voitures tournent au ras sans y monter.
  const arc = (r: number, n = 14) => Array.from({ length: n + 1 }, (_, i) => new THREE.Vector2(CORNER - r * Math.cos((i / n) * Math.PI / 2), CORNER - r * Math.sin((i / n) * Math.PI / 2)));
  const flat = (pts: THREE.Vector2[], h: number) => new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, h, 0);
  const cornerWalk = flat([...arc(KERB_RADIUS - 0.03), new THREE.Vector2(CORNER, 4.5), new THREE.Vector2(4.5, 4.5), new THREE.Vector2(4.5, CORNER)], 0.2);
  const cornerKerb = flat([...arc(KERB_RADIUS + 0.05), ...arc(KERB_RADIUS - 0.11).reverse()], 0.22);
  const turned = (a: number, b: number) => (a > 0 ? (b > 0 ? 0 : Math.PI / 2) : b > 0 ? -Math.PI / 2 : Math.PI);
  XS.forEach((x) => ZS.forEach((z) => {
    reserve(x - 4.6, z - 4.6, x + 4.6, z + 4.6);
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => {
      if (!isBlock(x, z, a, b)) { batch.box(ID, M.pavement, 1.5, 0.2, 1.5, x + a * 3.75, 0.1, z + b * 3.75, false); return; }
      const m = place(x, 0, z, turned(a, b));
      batch.add(cornerWalk, M.pavement, m, false); batch.add(cornerKerb, M.curb, m, false);
      batch.box(ID, M.asphalt, CORNER - 3, 0.1, CORNER - 3, x + a * (CORNER + 3) / 2, 0.049, z + b * (CORNER + 3) / 2, false);
    });
  }));
  const markMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.paint, marks.length);
  marks.forEach((m, i) => markMesh.setMatrixAt(i, m));
  markMesh.receiveShadow = true;
  scene.add(markMesh);

  // ---------------------------------------------------------------- immeubles
  const houses = makeHouses({
    walls, brick: bricks[0], trims, plinth: M.plinth, tiles: M.tiles, slate: M.slate, zinc: M.zinc, terracotta: M.terracotta,
    iron: M.iron, paint: paintMat, glass: glassMat, shopGlass: shopGlassMat, clear: shopFront,
  }, { night, high: quality === 'high', fabric, fadable: (m) => fade.push(m), noAwning: underCamera });
  const { house, dress } = houses;
  const bakerWood = plain('#4a3020', { roughness: 0.6 }, true);
  const plots: { x: number; z: number; w: number; d: number; floors: number; theta: number; r: number[] }[] = [];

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
  // parasols ; les tables et chaises sont scannées (rue.glb)
  for (let i = 0; i < 4; i++) {
    const T = new THREE.Matrix4().multiplyMatrices(PZ, place(-6.5 + i * 1.9 + 0.55, 0, -2.5));
    batch.add(new THREE.ConeGeometry(1.15, 0.42, 8, 1, true), fabric[2], new THREE.Matrix4().multiplyMatrices(T, place(0, 2.42, 0)));
    batch.add(new THREE.CylinderGeometry(0.022, 0.022, 2.4, 8), M.iron, new THREE.Matrix4().multiplyMatrices(T, place(0, 1.3, 0)), false);
    batch.add(new THREE.CylinderGeometry(0.22, 0.26, 0.08, 16), M.concrete, new THREE.Matrix4().multiplyMatrices(T, place(0, 0.2, 0)), false);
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

  // bungalow de chantier : bardage nervuré, châssis et fenêtres à barreaux sur les deux faces côté rue
  {
    const rib = plain('#c9cfd2', { roughness: 0.55, metalness: 0.2 }, true), frame = plain('#27506b', { roughness: 0.5 }, true), pane = plain('#1b262d', { roughness: 0.12 }, true);
    for (const [m, w, wins] of [[place(24.095, 0, -5.1, -Math.PI / 2), 2.3, [0]], [place(27, 0, -3.945), 5.8, [-1.7, 1.2]]] as [THREE.Matrix4, number, number[]][]) {
      const g = new Geo(), f = new Geo(), v = new Geo(), h = w / 2;
      for (let x = -h + 0.18; x < h - 0.14; x += 0.17) g.box(x, x + 0.08, 0.32, 2.58, 0, 0.022, 'b');
      f.box(-h, -h + 0.13, 0.2, 2.7, 0, 0.04, 'b'); f.box(h - 0.13, h, 0.2, 2.7, 0, 0.04, 'b'); f.box(-h, h, 0.2, 0.33, 0, 0.045, 'b'); f.box(-h, h, 2.56, 2.72, 0, 0.045, 'b');
      for (const x of wins) { f.box(x - 0.52, x + 0.52, 1.15, 2.2, 0, 0.05, 'b'); v.box(x - 0.45, x + 0.45, 1.22, 2.0, 0.05, 0.053, 'b'); for (let k = -3; k <= 3; k++) g.box(x + k * 0.12 - 0.008, x + k * 0.12 + 0.008, 1.2, 2.02, 0.085, 0.1, 'b'); g.box(x - 0.52, x + 0.52, 2.02, 2.2, 0.05, 0.11, 'b'); }
      batch.add(g.build(), rib, m); batch.add(f.build(), frame, m); batch.add(v.build(), pane, m, false);
    }
  }

  // arrêt de bus, rue du Four : un poteau au bord du trottoir de la boulangerie (un abri barrerait
  // le passage). Côté nord, il était sur le trajet de la caméra, qui le traversait vers s = 1,9.
  batch.add(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8), M.iron, place(-17, 1.4, 12.8));
  const busM = new THREE.MeshBasicMaterial({ map: plateTexture('BUS', '#13306f', 320, 160, 96), transparent: true, toneMapped: false });
  // une face de chaque côté du poteau : vue de dos, une plaque double face se lirait à l'envers
  [1, -1].forEach((side) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), busM);
    m.position.set(-17 + side * 0.05, 2.5, 12.8); m.rotation.y = (side * Math.PI) / 2; scene.add(m);
  });

  // ---------------------------------------------------------------- remplissage
  const footprints: Footprint[] = [];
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
        const floors = isOuter ? 1 + Math.floor(rnd() * 4) : 1 + Math.floor(rnd() * 3);
        plots.push({ x, z, w, d, floors, theta, r });
        footprints.push([...r, 3.4 + floors * 3 + 3.4] as Footprint);
        placed = true;
        break;
      }
      u += placed ? w + 0.02 : 1.5;
    }
  }));

  // Pignons : un voisin accolé en cache le bas, jusqu'à son faîtage ; le reste se voit et s'habille.
  plots.forEach((p) => {
    const ux = Math.cos(p.theta), uz = -Math.sin(p.theta); // sens +x de la façade
    const cover = ([-1, 1] as const).map((s) => {
      const ex = p.x + ux * s * (p.w / 2 + 0.25), ez = p.z + uz * s * (p.w / 2 + 0.25);
      const n = plots.find((o) => o !== p && ex > o.r[0] && ex < o.r[2] && ez > o.r[1] && ez < o.r[3]);
      return n ? [3.66 + n.floors * 2.95, Math.min(3.1, n.d * 0.44)] : [0, 0];
    }) as [[number, number], [number, number]];
    house(p.x, p.z, p.w, p.d, p.floors, p.theta, cover);
  });
  // l'étalage de la boulangerie, derrière sa vitrine
  const bk = place(KEYS.bakery.x, 0, KEYS.bakery.z, KEYS.bakery.theta);
  batch.box(bk, bakerWood, 3.6, 0.66, 0.6, -1.2, 0.41, 2.42);
  houses.goods.display(new THREE.Matrix4().multiplyMatrices(bk, place(-3.0, 0.745, 2.74)), 'boulangerie', 3.6, 0.62, 1.8, rnd);
  // murs sans ouverture des bâtiments qu'on visite
  dress(KEYS.bakery, 'left', { mural: ['pain', 0.35, 1.75, 4.1], ivy: [[-3.05, -1.9, 0, 4.6]], ties: [[-2.5, 5.9], [2.5, 5.9]] });
  dress(KEYS.bakery, 'right', { shutters: { at: [[-1.4, 4.1], [1.4, 4.1]], color: '#6f8896' }, ivy: [[0.6, 3.0, 0, 3.2]] });
  dress(KEYS.bakery, 'back', { shutters: { at: [[-2.3, 4.1], [0, 4.1], [2.3, 4.1]], color: '#6f8896' }, service: 1.6 });
  dress(KEYS.sport, 'back', { service: -2.5, trellis: [[-1.35, 0.15, 0.35, 3.5], [1.0, 2.5, 0.35, 3.5]] });
  dress(KEYS.asso, 'left', { shutters: { at: [[-1.4, 3.9], [1.4, 3.9]], color: '#7d8f78' }, posters: [0.2, 1.05] });
  dress(KEYS.asso, 'right', { shutters: { at: [[-1.4, 3.9], [1.4, 3.9]], color: '#7d8f78' }, ivy: [[-3.0, -0.4, 0, 3.4]] });
  dress(KEYS.asso, 'back', { shutters: { at: [[-2.2, 3.9], [0, 3.9], [2.2, 3.9]], color: '#7d8f78' }, service: 2 });
  dress(KEYS.cinema, 'left', { ivy: [[0.4, 3.3, 0, 3.4]], ties: [[-2, 3.1], [0.4, 3.1]] });
  dress(KEYS.cinema, 'right', { posters: [0.6, 1.1], ivy: [[-3.4, -1.4, 0, 4.2]] });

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
  const props: Props = { trees: [], lamps: [], bollards: [], benches: [], street: [], group: new THREE.Group() };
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
    // aux angles arrondis, les bornes suivent la bordure
    const [p, q] = isBlock(x, z, a, b) ? [CORNER - (KERB_RADIUS - 0.38) * Math.cos(0.38), CORNER - (KERB_RADIUS - 0.38) * Math.sin(0.38)] : [3.4, 4.6];
    if (clearOfWalk(x + a * p, z + b * q, 0.42)) bollard(x + a * p, z + b * q);
    if (clearOfWalk(x + a * q, z + b * p, 0.42)) bollard(x + a * q, z + b * p);
  })));
  // arbres des cœurs d'îlot : toute la couronne (environ 3 m de rayon à l'échelle 1) doit être
  // libre d'immeubles et de rues, pas seulement le pied
  for (let i = 0; i < 900 && props.trees.length < 90; i++) {
    const x = (rnd() - 0.5) * (W - 4), z = (rnd() - 0.5) * (D - 4), s = 0.65 + rnd() * 0.25, c = 2.9 * s;
    const r = [x - c, z - c, x + c, z + c];
    if (!hits(r)) { tree(x, z, s); reserved.push(r); }
  }
  [[-19, -21.6], [-19, -28.4], [-5, -21.6], [-5, -28.4]].forEach(([x, z]) => tree(x, z, 1.1, true));
  // mobilier scanné : place (jardinières, terrasse du café, corbeilles), plaques d'égout, massifs
  const st = (kind: Props['street'][number]['kind'], x: number, y: number, z: number, ry = 0, sc = 1) => { props.street.push({ kind, x, y, z, ry, s: sc }); };
  for (let k = 0; k < 6; k++) { const x = -19.4 + k * 2.1 + (k > 2 ? 4.4 : 0); st('jardiniere', x, 0.16, -21.0, 0, 1.25); }
  for (let k = 0; k < 4; k++) st('terrasse', -18.5 + k * 1.9, 0.16, -27.5, k * 1.3);
  st('corbeille', -16.6, 0.16, -21.6); st('corbeille', -7.2, 0.16, -28.2); st('corbeille', -20.4, 0.16, -24.6);
  st('armoire', -20.6, 0.16, -26.4, Math.PI / 2); st('armoire', -3.6, 0.16, -27.8, -Math.PI / 2);
  for (const [x, z] of [[-16, 15.2], [-6.5, 16.9], [6.5, 15.1], [13.4, 16.8], [19.2, 9], [20.9, -5.5], [19.3, -11], [11, -15.2], [2.5, -16.9], [-8, -15.1], [-17, -16.8], [-24.9, 6], [-23.2, -8], [-2.8, 7]]) st('regard', x, 0.045, z, x);
  // bancs autour de la fontaine, tournés vers elle (seulement avec les modèles)
  [[-14.2, -21.9], [-9.8, -21.9], [-12, -28.7]].forEach(([x, z]) => props.benches.push({ x, z, ry: Math.atan2(-12 - x, -25 - z) }));

  // plaques de rue émaillées, aux virages
  const plate = (text: string, w: number, x: number, y: number, z: number, ry: number, bg?: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: plateTexture(text, bg), transparent: true, side: THREE.FrontSide, toneMapped: false }));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
    // l'autre face se lit aussi à l'endroit
    const back = m.clone(); back.rotation.y = ry + Math.PI; scene.add(back);
    // chaque face est posée devant le poteau, pas dedans
    m.position.x += Math.sin(ry) * 0.05; m.position.z += Math.cos(ry) * 0.05;
    back.position.x -= Math.sin(ry) * 0.05; back.position.z -= Math.cos(ry) * 0.05;
    batch.add(new THREE.CylinderGeometry(0.035, 0.035, y + w / 8 + 0.03, 10), poleM, place(x, (y + w / 8 + 0.03) / 2, z));
  };
  // sur le trottoir, face au passage, sans entrer dans les façades (à 4,6 m de l'axe)
  plate('Rue du Four', 1.5, -20.6, 2.9, 19.75, -Math.PI / 2 + 0.25);
  plate('Avenue des Sports', 1.5, 23.72, 2.9, 12.4, -0.2);
  plate('Rue des Associations', 1.5, 16.2, 2.9, -19.75, Math.PI / 2 - 0.2);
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
  // matières à part : la ville lointaine reste opaque quand le quartier passe aux rayons X
  const solidOf = (sf: Surface, c: string, w: [number, number, number, number], tint = false) => { const m = surfaceMat(sf, c, {}, false); if (tint) m.userData.tinted = true; patchShader(m, { weather: { value: new THREE.Vector4(...w) } }); return m; };
  const farLamps: { x: number; z: number }[] = [];
  const farNight = buildFar(scene, tex, rnd, quality, DISTRICT, {
    tiles: solidOf(tex.tiles, '#ffffff', [0.75, 0, 0.3, 0.45]), slate: solidOf(tex.slate, '#84868b', [0.6, 0, 0.3, 0.3], true),
    brick: solidOf(tex.brick, '#cfc4ba', [0.5, 0, 0.3, 0]), asphalt: M.asphalt, land: landMat,
  }, farLamps);

  // ---------------------------------------------------------------- fusion
  batch.flush(scene);
  propBatch.flush(props.group);
  siteBatch.flush(siteGroup);
  scene.add(siteGroup);
  scene.add(props.group);
  houses.flush(scene);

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
    farLamps, footprints,
    night(k) {
      night.value = k;
      farNight(k);
    },
  };
}

import * as THREE from 'three';
import { Batch, boxUV, gableRoof, place } from './build';
import { KEYS, type Footprint, type KeyName } from './layout';
import { akhDesktop, alhpiDesktop, alhpiPhone, coucouPhone, darkScreen, ordelyTablet, projection, type Screen } from './screens';
import { plateTexture, stripeTexture, type Rnd, type Surface, type Textures } from './textures';
import { dressLate } from './pbr';
import { lucieAt } from './lucie';
import { cycleLength, freeze, limbDir, makeBody, shinDir, walkPose, type Body, type Pose } from './people';

/**
 * Les quatre bâtiments qu'on visite, chacun avec sa silhouette, une vraie
 * porte par laquelle la caméra entre, son intérieur et ses habitants :
 *
 *   boulangerie        maison de ville à étage, toit de tuiles, boutique
 *   maison sport-santé pavillon moderne, toit plat, grande baie vitrée
 *   salle des fêtes    longue salle voûtée et son hall d'accueil en brique
 *   associations       maison de pierre à étage, toit en pavillon d'ardoise
 *
 * Repère local : la façade regarde +z (voir `layout.ts`). Les volumes
 * statiques de chaque bâtiment sont fusionnés par matériau (`Batch`) ; seuls
 * les objets animés et les écrans restent séparés.
 */

type Mat = THREE.MeshStandardMaterial;



/**
 * UV0 en mètres, projection plane selon la normale de chaque sommet : l'équivalent de `metric_uv`
 * des scripts Blender (u = haut × n, v = n × u ; le repère y-haut du glTF n'y change rien).
 * L'UV d'origine (atlas d'occlusion) est gardée en UV1. Positions prises dans le repère du modèle
 * (`matrix`), en mètres : les nœuds exportés sont mis à l'échelle (quantification).
 */
function metricUv(geo: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  if (geo.userData.metricUv) return;
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  if (!pos || !nor) return;
  geo.setAttribute('uv1', geo.getAttribute('uv'));
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3(1, 0, 0);
  const out = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
    u.crossVectors(up, n);
    if (u.lengthSq() < 1e-8) u.copy(x); else u.normalize();
    v.crossVectors(n, u).normalize();
    out[i * 2] = p.dot(u); out[i * 2 + 1] = p.dot(v);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(out, 2));
  geo.userData.metricUv = true;
}

export interface Kit {
  tex: Textures;
  rnd: Rnd;
  surfaceMat: (s: Surface, color: string, o?: THREE.MeshStandardMaterialParameters, fadable?: boolean) => Mat;
  plain: (color: string, o?: THREE.MeshStandardMaterialParameters, fadable?: boolean) => Mat;
  M: Record<'stone' | 'wood' | 'tiles' | 'slate' | 'zinc' | 'brickChimney' | 'iron' | 'gutter' | 'concrete', Mat>;
}

/** Un écran qu'on vient regarder de près : centre, normale, hauteur visible. */
/** Teintes des modèles revues avec les nouvelles matières : un blanc bleuté lisse passait pour un volume vide. */
const RETINT: Record<string, string> = { '#dfe7ea': '#cfc3ab', '#eef0ec': '#cdbfa3' };

export interface Focus { pos: THREE.Vector3; normal: THREE.Vector3; side: THREE.Vector3; h: number }

export interface KeyBuilding { group: THREE.Group; chimney: THREE.Object3D; x: number; z: number; light: THREE.Vector3; tag: THREE.Vector3 }

export interface Timers { order: number; coucou: number; gym: number; tv: number; film: number; sms: number }

export interface Keys {
  buildings: Record<KeyName, KeyBuilding>;
  focus: { tablet: Focus; passer: Focus; tv: Focus; film: Focus; akh: Focus; alhpi: Focus; alhpiPhone: Focus };
  update(s: number, time: number, dt: number, timers: Timers): void;
  /** Remplace l'enveloppe procédurale d'un bâtiment par un modèle (glTF), en gardant ce qui vit. */
  /** Prépare l'adoption d'un modèle (matières, UV) ; la fonction rendue l'affiche à la place de l'enveloppe. */
  adopt: Partial<Record<KeyName, (root: THREE.Object3D, onMaterial: (m: THREE.Material) => void) => () => void>>;
  /**
   * Personnages MakeHuman (people.ts) à la place des silhouettes simples : corps préparés dans
   * `parent` (hors scène, le temps de compiler), mis en place à l'appel de la fonction rendue.
   */
  adoptPeople(templates: THREE.Object3D[], parent: THREE.Object3D): () => void;
}

const ID = new THREE.Matrix4();
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };

/** Découpe un mur percé d'ouvertures [x0, x1, y0, y1] en pavés pleins (cx, cy, largeur, hauteur). */
function pieces(w: number, h: number, holes: number[][]): [number, number, number, number][] {
  const xs = [...new Set([-w / 2, w / 2, ...holes.flatMap((o) => [o[0], o[1]])])].sort((a, b) => a - b);
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    if (b - a < 1e-3) continue;
    const mid = (a + b) / 2;
    const hs = holes.filter((o) => o[0] <= mid && mid <= o[1]).sort((p, q) => p[2] - q[2]);
    let y = 0;
    for (const o of hs) { if (o[2] > y + 1e-3) out.push([mid, (y + o[2]) / 2, b - a, o[2] - y]); y = Math.max(y, o[3]); }
    if (y < h - 1e-3) out.push([mid, (y + h) / 2, b - a, h - y]);
  }
  return out;
}

export function buildKeys(scene: THREE.Scene, kit: Kit, quality: 'high' | 'low'): Keys {
  const { tex, rnd, surfaceMat, plain, M } = kit;
  const solid = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => plain(color, o, false);

  // ---------------------------------------------------------------- matériaux partagés
  const woodDark = new THREE.MeshStandardMaterial({ color: '#7a5236', map: tex.wood.map, roughness: 0.7 });
  const clearGlass = new THREE.MeshStandardMaterial({ color: '#b9d0de', transparent: true, opacity: 0.12, roughness: 0.1, metalness: 0.1, envMapIntensity: 0.5, depthWrite: false });
  const winGlass = plain('#41525f', { roughness: 0.12, metalness: 0.3, envMapIntensity: 0.7 });
  const frame = plain('#f3f1ea', { roughness: 0.5 });
  const dark = solid('#16181b', { roughness: 0.35, metalness: 0.4 });
  const skinTones = ['#e8c6a6', '#c99a74', '#8d5f40', '#f0d2b8', '#a57250'].map((c) => solid(c, { roughness: 0.7 }));
  const cloth = (c: string) => solid(c, { roughness: 0.9 });

  const frontWall = (b: Batch, mat: Mat, w: number, h: number, t: number, cx: number, z: number, holes: number[][], plinth?: Mat) => {
    for (const [x, y, pw, ph] of pieces(w, h, holes.map((o) => [o[0] - cx, o[1] - cx, o[2], o[3]]))) {
      b.box(ID, plinth && y + ph / 2 <= 0.75 ? plinth : mat, pw, ph, t, cx + x, y, z);
    }
  };
  const sideWall = (b: Batch, mat: Mat, d: number, h: number, t: number, x: number, holes: number[][] = []) => {
    for (const [z, y, pw, ph] of pieces(d, h, holes)) b.box(ID, mat, t, ph, pw, x, y, z);
  };
  /** Fenêtre posée sur un mur plein qui regarde +z : vitre, cadre, appui, volets éventuels. */
  const windowOn = (b: Batch, x: number, y: number, z: number, w: number, h: number, shutters?: Mat) => {
    b.box(ID, winGlass, w, h, 0.04, x, y, z + 0.02, false);
    b.box(ID, frame, w + 0.12, 0.08, 0.08, x, y + h / 2, z + 0.05, false);
    b.box(ID, frame, w + 0.12, 0.08, 0.08, x, y - h / 2, z + 0.05, false);
    b.box(ID, frame, 0.08, h, 0.08, x - w / 2, y, z + 0.05, false);
    b.box(ID, frame, 0.08, h, 0.08, x + w / 2, y, z + 0.05, false);
    b.box(ID, frame, 0.05, h, 0.06, x, y, z + 0.05, false);
    b.box(ID, M.stone, w + 0.3, 0.08, 0.24, x, y - h / 2 - 0.06, z + 0.1, false);
    if (shutters) { b.box(ID, shutters, w * 0.5, h + 0.1, 0.04, x - w * 0.78, y, z + 0.05); b.box(ID, shutters, w * 0.5, h + 0.1, 0.04, x + w * 0.78, y, z + 0.05); }
  };
  /** Battant ouvert vers l'intérieur (ou l'extérieur si `out`), charnière en `hx`, battant du côté `sgn`. */
  const leaf = (b: Batch, mat: THREE.Material, hx: number, z: number, w: number, h: number, sgn: 1 | -1, out = false) => {
    const ry = sgn * 1.45 * (out ? -1 : 1);
    const cx = hx + sgn * (w / 2) * Math.cos(ry), cz = z - sgn * (w / 2) * Math.sin(ry);
    b.add(boxUV(w, h, 0.06), mat, place(cx, h / 2, cz, ry));
  };
  const sign = (group: THREE.Object3D, label: string, bg: string, w: number, x: number, y: number, z: number, tw = 640, size = 86) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / (tw / 160)), new THREE.MeshBasicMaterial({ map: plateTexture(label, bg, tw, 160, size), transparent: true, toneMapped: false }));
    m.position.set(x, y, z); group.add(m);
    return m;
  };
  const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  };
  const begin = (k: Footprint) => {
    const group = new THREE.Group();
    group.position.set(k.x, 0, k.z); group.rotation.y = k.theta;
    scene.add(group);
    group.updateMatrixWorld(true);
    return { group, b: new Batch() };
  };
  const finish = (group: THREE.Group, b: Batch) => { b.flush(group); group.updateMatrixWorld(true); };
  /**
   * Adoption d'un modèle Blender (tools/quartier/) : l'enveloppe procédurale se masque, ce qui vit
   * (`keep` : écrans, affiches, faisceau…) reste. Les matières `surface:<nom>:<teinte>` du modèle
   * deviennent les matières photographiques partagées de la ville, en gardant l'occlusion cuite.
   */
  const adoptModel = (group: THREE.Group, keep: Set<THREE.Object3D>) => (root: THREE.Object3D, onMaterial: (m: THREE.Material) => void) => {
    root.updateMatrixWorld(true);
    const surfaceOf = (mat: THREE.Material) => {
      const [kind, name] = (mat.name || '').split(':');
      return kind === 'surface' ? (tex as unknown as Record<string, Surface | undefined>)[name] : undefined;
    };
    /** Occlusion cuite relue sur la seconde UV (même image, envoyée une seule fois). */
    const aoOnUv1 = new Map<THREE.Texture, THREE.Texture>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true; mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // L'export glTF ne garde que les UV lues par une texture : une matière `surface:*` n'y lit que
      // l'atlas d'occlusion, si bien que son UV en mètres est perdue et que l'atlas arrive en UV0.
      // Les matières photographiques s'y étiraient (un motif de 2 m sur toute la façade : aplat sans
      // grain). On refait l'UV en mètres comme `metric_uv` (tools/quartier/commun.py) et l'atlas passe en UV1.
      const remap = mats.every((m) => !!surfaceOf(m)) && !mesh.geometry.getAttribute('uv1') && !!mesh.geometry.getAttribute('uv');
      if (remap) metricUv(mesh.geometry, mesh.matrixWorld);
      const list = mats.map((mat) => {
        const asked = (mat.name || '').split(':')[2], tint = RETINT[asked] ?? asked;
        const name = (mat.name || '').split(':')[1];
        const s = surfaceOf(mat);
        if (!s) { onMaterial(mat); return mat; }
        const src = mat as THREE.MeshStandardMaterial;
        // brique : la photo est vive et ses joints clairs ; on la rabat comme celle des immeubles
        const m = surfaceMat(s, name === 'brick' ? '#b5a89d' : tint || '#ffffff', {}, false);
        // teinte choisie dans Blender comme couleur vue : la photo n'apporte que son grain (pbr.ts)
        if (tint && tint.toLowerCase() !== '#ffffff') m.userData.tinted = true;
        if (src.aoMap) {
          let ao = src.aoMap;
          if (remap) {
            ao = aoOnUv1.get(src.aoMap) ?? src.aoMap.clone();
            ao.channel = 1;
            aoOnUv1.set(src.aoMap, ao);
          }
          m.aoMap = ao; m.aoMapIntensity = 1; m.userData.bakedAo = true;
        }
        dressLate(m, name);
        onMaterial(m);
        return m;
      });
      mesh.material = Array.isArray(mesh.material) ? list : list[0];
    });
    return () => {
      group.children.forEach((o) => { if (!keep.has(o)) o.visible = false; });
      group.add(root);
      root.updateMatrixWorld(true);
    };
  };

  // Personnage simple : buste, tête, bras et jambes articulés aux épaules et aux hanches.
  const torsoG = new THREE.CapsuleGeometry(0.18, 0.48, 4, 10);
  const headG = new THREE.SphereGeometry(0.12, 16, 12);
  const limbG = new THREE.CapsuleGeometry(0.065, 0.5, 3, 8); limbG.translate(0, -0.3, 0);
  const legG = new THREE.CapsuleGeometry(0.075, 0.55, 3, 8); legG.translate(0, -0.33, 0);
  /** Personnages simples, et le modèle MakeHuman qui les remplacera (`passant_<n>`, voir passants.py). */
  const people: { p: ReturnType<typeof person>; seated: boolean; model: number[]; body?: Body; lead?: boolean;
    /** téléphone tenu en main : objet (enfant du groupe du personnage), dimensions, coude vers `pole` */
    /** exercice : coudes pliés, bras qui pompent */
    run?: boolean; hold?: { side: 'l' | 'r'; obj: THREE.Object3D; w: number; h: number; d: number; pole: THREE.Vector3 } }[] = [];
  const silhouette = new Set<THREE.BufferGeometry>([torsoG, headG, limbG, legG]);
  /** `model` : modèles préférés (passants.py), le premier disponible et pas déjà pris l'emporte. */
  function person(top: string, bottom: string, seated = false, model: number | number[] = 0) {
    const p = simplePerson(top, bottom, seated);
    people.push({ p, seated, model: Array.isArray(model) ? model : [model] });
    return p;
  }
  function simplePerson(top: string, bottom: string, seated: boolean) {
    const g = new THREE.Group();
    const topM = cloth(top), botM = cloth(bottom), skin = skinTones[Math.floor(rnd() * skinTones.length)];
    const dy = seated ? -0.3 : 0;
    mesh(g, torsoG, topM, 0, 1.12 + dy, 0);
    const head = mesh(g, headG, skin, 0, 1.58 + dy, 0);
    const armL = mesh(g, limbG, topM, -0.25, 1.42 + dy, 0), armR = mesh(g, limbG, topM, 0.25, 1.42 + dy, 0);
    const legL = mesh(g, legG, botM, -0.1, 0.8 + dy, 0), legR = mesh(g, legG, botM, 0.1, 0.8 + dy, 0);
    if (seated) { legL.rotation.x = legR.rotation.x = -Math.PI / 2; }
    return { g, head, armL, armR, legL, legR };
  }
  /** Téléphone ou tablette : coque sombre et écran (plan) sur sa face +z. */
  function device(parent: THREE.Object3D, w: number, h: number, depth: number, screen: Screen, bezel = 0.006) {
    const g = new THREE.Group(); parent.add(g);
    mesh(g, new THREE.BoxGeometry(w, h, depth), dark, 0, 0, 0);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w - bezel * 2, h - bezel * 2), screen.material);
    s.position.z = depth / 2 + 0.0008; g.add(s);
    return { g, screen: s };
  }
  const focusOf = (m: THREE.Object3D, h: number): Focus => {
    m.updateWorldMatrix(true, false);
    const q = new THREE.Quaternion(); m.getWorldQuaternion(q);
    return { pos: m.getWorldPosition(new THREE.Vector3()), normal: new THREE.Vector3(0, 0, 1).applyQuaternion(q), side: new THREE.Vector3(1, 0, 0).applyQuaternion(q), h };
  };
  const world = (g: THREE.Object3D, x: number, y: number, z: number) => g.localToWorld(new THREE.Vector3(x, y, z));

  const screens = {
    ordely: ordelyTablet(), coucou: coucouPhone('Lucie'), coucouMini: coucouPhone('Martine'),
    akh: akhDesktop(), alhpi: alhpiDesktop(), alhpiPhone: alhpiPhone(), smsMini: darkScreen(), film: projection(),
  };

  // ================================================================ boulangerie
  const bakery = (() => {
    const K = KEYS.bakery, { w, d } = K, t = 0.25, GF = 3.4, H = 6.4;
    const { group, b } = begin(K);
    const wall = surfaceMat(tex.plaster, '#efe2c8');
    const zf = d / 2 - t / 2;
    // façade : vitrine et porte au rez-de-chaussée, logement à l'étage
    frontWall(b, wall, w, GF, t, 0, zf, [[-3.1, 0.7, 0.65, 2.85], [1.3, 2.7, 0, 2.6]], M.stone);
    b.box(ID, wall, w, H - GF, t, 0, GF + (H - GF) / 2, zf);
    b.box(ID, wall, w, H, t, 0, H / 2, -d / 2 + t / 2);
    sideWall(b, wall, d, H, t, -w / 2 + t / 2); sideWall(b, wall, d, H, t, w / 2 - t / 2);
    b.box(ID, plain('#efe9dc'), w - 2 * t, 0.2, d - 2 * t, 0, GF, 0, false);
    b.box(ID, solid('#cbb99c', { roughness: 0.55 }), w - 2 * t, 0.08, d - 2 * t, 0, 0.04, 0, false);
    b.box(ID, M.stone, w + 0.1, 0.16, 0.12, 0, GF + 0.05, d / 2 + 0.03, false);
    b.box(ID, M.stone, w + 0.3, 0.25, d + 0.3, 0, H + 0.12, 0);
    b.add(gableRoof(w, d, 2.6, 0.35), M.tiles, place(0, H + 0.24, 0));
    b.box(ID, M.brickChimney, 0.7, 2.2, 0.9, 2.2, H + 1.6, -1.2);
    b.box(ID, M.stone, 0.85, 0.12, 1.05, 2.2, H + 2.72, -1.2, false);
    const chimney = new THREE.Object3D(); chimney.position.set(2.2, H + 1.6, -1.2); group.add(chimney);
    const shutter = plain('#5d7a8c', { roughness: 0.55 });
    [-2.4, 0, 2.4].forEach((x) => windowOn(b, x, GF + 1.5, d / 2, 0.95, 1.4, shutter));
    // devanture : cadre peint, enseigne, store
    const shop = plain('#5b2c2c', { roughness: 0.5 });
    b.box(ID, shop, 0.18, 2.4, 0.16, -3.19, 1.75, d / 2 + 0.02); b.box(ID, shop, 0.18, 2.4, 0.16, 0.79, 1.75, d / 2 + 0.02);
    b.box(ID, shop, 4.16, 0.14, 0.16, -1.2, 2.88, d / 2 + 0.02, false);
    b.box(ID, clearGlass, 3.8, 2.2, 0.03, -1.2, 1.75, d / 2 - 0.12, false);
    b.box(ID, shop, 0.1, 2.6, 0.14, 1.3, 1.3, d / 2 + 0.01, false); b.box(ID, shop, 0.1, 2.6, 0.14, 2.7, 1.3, d / 2 + 0.01, false);
    b.box(ID, shop, 1.5, 0.12, 0.14, 2.0, 2.62, d / 2 + 0.01, false);
    leaf(b, woodDark, 2.7, zf, 1.36, 2.5, -1);
    sign(group, 'Boulangerie', '#5b2c2c', 2.2, -1.2, 3.13, d / 2 + 0.04);
    const awn = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 1.3), new THREE.MeshStandardMaterial({ map: stripeTexture('#9c4a32'), side: THREE.DoubleSide, roughness: 0.95 }));
    awn.position.set(-1.2, 2.62, d / 2 + 0.52); awn.rotation.x = -1.0; awn.castShadow = true; group.add(awn);
    // boutique : comptoir vitré, pains, étagère du fond, ardoise
    const bread = ['#d9a05b', '#c98b48', '#b8743c', '#e3b574'].map((c) => solid(c, { roughness: 0.85 }));
    const loaf = new THREE.CapsuleGeometry(0.07, 0.5, 4, 8); loaf.rotateZ(Math.PI / 2);
    const round = new THREE.SphereGeometry(0.13, 12, 8); round.scale(1, 0.6, 1);
    b.box(ID, woodDark, 3.9, 1.0, 0.75, -1.25, 0.5, 0);
    b.box(ID, solid('#e8e2d6', { roughness: 0.3 }), 4.0, 0.05, 0.85, -1.25, 1.025, 0);
    b.box(ID, clearGlass, 3.4, 0.32, 0.55, -1.5, 1.21, -0.05, false);
    for (let i = 0; i < 7; i++) b.add(i % 2 ? round : loaf, bread[i % 4], place(-2.95 + i * 0.48, 1.11, -0.05, 0.2 * i), false);
    b.box(ID, woodDark, 5.6, 2.2, 0.4, 0, 1.1, -d / 2 + t + 0.2);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) b.add(r % 2 ? round : loaf, bread[(i + r) % 4], place(-2 + i * 0.5, 0.45 + r * 0.5, -d / 2 + t + 0.45), false);
    b.box(ID, solid('#2b2f2c', { roughness: 0.9 }), 2.4, 0.7, 0.04, 0, 2.7, -d / 2 + t + 0.03, false);
    const baker = person('#f4efe6', '#3b3b40', false, 2);
    baker.g.position.set(-1.3, 0.08, -1.05); group.add(baker.g);
    // toque : posée sur la tête du personnage modélisé, quelle que soit sa taille (adoptPeople)
    mesh(baker.g, new THREE.CylinderGeometry(0.15, 0.13, 0.22, 16), cloth('#f4efe6'), 0, 1.8, 0).userData.onHead = 0.06;
    // la tablette Ordely, sur son support au bout du comptoir, tournée vers la porte
    const stand = mesh(group, boxUV(0.08, 0.1, 0.08), dark, 0.4, 1.1, 0.08, false);
    const tablet = device(group, 0.27, 0.185, 0.012, screens.ordely, 0.01);
    tablet.g.position.set(0.4, 1.2, 0.12); tablet.g.rotation.set(-0.35, 0.48, 0, 'YXZ');
    finish(group, b);
    return {
      kb: { group, chimney, x: K.x, z: K.z, light: world(group, 0, 3.0, 0.6), tag: world(group, 0, H + 3.4, 0) },
      tablet: focusOf(tablet.screen, 0.165), baker,
      // ce qui reste vivant quand le modèle Blender remplace l'enveloppe ; ses matières `surface:*`
      // reçoivent la bibliothèque photographique de la ville (le modèle n'embarque plus que ses images propres)
      adopt: adoptModel(group, new Set<THREE.Object3D>([tablet.g, stand, baker.g, chimney])),
    };
  })();

  // ================================================================ maison sport-santé
  const sport = (() => {
    const K = KEYS.sport, { w, d } = K, t = 0.25, H = 4.0;
    const { group, b } = begin(K);
    const wall = surfaceMat(tex.plaster, '#eef0ec');
    const clad = surfaceMat(tex.wood, '#d9b48a');
    const zf = d / 2 - t / 2;
    frontWall(b, wall, w, H, t, 0, zf, [[-3.0, 1.5, 0.4, 3.3], [1.95, 3.05, 0, 2.6]], M.concrete);
    b.box(ID, clad, w, H, t, 0, H / 2, -d / 2 + t / 2);
    sideWall(b, clad, d, H, t, -w / 2 + t / 2); sideWall(b, clad, d, H, t, w / 2 - t / 2);
    b.box(ID, M.concrete, w + 0.4, 0.3, d + 0.4, 0, H + 0.15, 0);
    b.box(ID, plain('#2f5d50', { roughness: 0.5 }), w + 0.42, 0.5, 0.1, 0, H + 0.3, d / 2 + 0.21);
    b.box(ID, plain('#e8ebe8'), w - 2 * t, 0.1, d - 2 * t, 0, H - 0.05, 0, false);
    b.box(ID, solid('#d8c3a0', { roughness: 0.6 }), w - 2 * t, 0.08, d - 2 * t, 0, 0.04, 0, false);
    // grande baie : vitrage clair et meneaux, porte coulissante ouverte
    b.box(ID, clearGlass, 4.5, 2.9, 0.03, -0.75, 1.85, d / 2 - 0.12, false);
    for (let k = 0; k <= 3; k++) b.box(ID, M.iron, 0.06, 2.9, 0.08, -3.0 + k * 1.5, 1.85, d / 2 - 0.1, false);
    b.box(ID, M.iron, 1.2, 0.08, 0.1, 2.5, 2.62, d / 2 - 0.1, false);
    b.box(ID, clearGlass, 1.1, 2.5, 0.03, 1.45, 1.25, d / 2 - 0.3, false);
    sign(group, 'Sport-santé', '#2f5d50', 2.4, -0.3, 3.7, d / 2 + 0.04);
    // salle : tapis, miroir, horloge à coucou
    ['#3d6b7a', '#7ed3a8', '#3d6b7a', '#7ed3a8'].forEach((c, i) => b.box(ID, solid(c, { roughness: 0.9 }), 1.1, 0.04, 2.4, -2.4 + i * 1.6, 0.1, -0.3, false));
    b.box(ID, solid('#cfe0e6', { roughness: 0.05, metalness: 0.8 }), 4.2, 1.8, 0.04, -1.2, 1.5, -d / 2 + t + 0.03, false);
    const clock = new THREE.Group(); clock.position.set(2.3, 2.3, -d / 2 + t + 0.1); group.add(clock);
    mesh(clock, boxUV(0.42, 0.48, 0.2), woodDark, 0, 0, 0);
    const clockRoof = mesh(clock, gableRoof(0.22, 0.42, 0.18, 0.05), woodDark, 0, 0.24, 0); clockRoof.rotation.y = Math.PI / 2;
    mesh(clock, new THREE.CylinderGeometry(0.11, 0.11, 0.02, 20).rotateX(Math.PI / 2), solid('#f3efe6'), 0, -0.06, 0.105);
    const bird = new THREE.Group(); bird.position.set(0, 0.14, 0.06); clock.add(bird);
    mesh(bird, new THREE.SphereGeometry(0.05, 12, 8), solid('#e0b33a', { roughness: 0.6 }), 0, 0, 0);
    mesh(bird, new THREE.ConeGeometry(0.02, 0.05, 8).rotateX(Math.PI / 2), solid('#c2410c'), 0, 0, 0.06);
    // adhérents : sur leur tapis, téléphone posé à côté
    const gymPhones: THREE.Group[] = [];
    const gym = [0, 1, 2].map((i) => {
      const p = person(pick(['#2f5d50', '#7b3a35', '#14306a', '#6b4a6b']), '#1f2a38', false, [[7, 3, 2], [1], [0]][i]);
      people[people.length - 1].run = true;
      p.g.position.set(-2.4 + i * 1.6, 0.12, -0.7); group.add(p.g);
      const ph = device(group, 0.075, 0.155, 0.009, screens.coucouMini, 0.004);
      ph.g.position.set(-2.0 + i * 1.6, 0.13, 0.55); ph.g.rotation.x = -Math.PI / 2; gymPhones.push(ph.g);
      return p;
    });
    finish(group, b);
    // Lucie (lucie.ts) : elle traverse tout le quartier, téléphone en main ; ici, sa pose d'arrêt
    const passer = person('#c6a64a', '#2c3e50', false, 4);
    people[people.length - 1].lead = true;
    // bonnet jade, l'accent du site : on la reconnaît de loin et de dos
    const knit = cloth('#5cc491');
    const cap = new THREE.Group(); cap.userData.onHead = -0.075; cap.userData.hat = true; cap.position.y = 1.66; passer.g.add(cap);
    mesh(cap, new THREE.SphereGeometry(0.128, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.95, 1.1, 1.08), knit, 0, 0, 0);
    mesh(cap, new THREE.TorusGeometry(0.118, 0.022, 8, 24).rotateX(Math.PI / 2).scale(0.97, 1.5, 1.1), knit, 0, 0.0, 0);
    mesh(cap, new THREE.SphereGeometry(0.042, 12, 8), cloth('#dff3e8'), 0, 0.17, 0);
    // au milieu du trottoir intérieur, que les marcheurs laissent aux scènes
    passer.g.position.set(16.3, 0.2, 7.4); passer.g.rotation.y = Math.PI; scene.add(passer.g);
    passer.armR.rotation.x = -1.1; passer.armR.rotation.z = 0.25;
    const ph = device(passer.g, 0.075, 0.155, 0.009, screens.coucou, 0.004);
    // tenu devant soi : écran tourné vers le visage, haut du téléphone incliné vers l'avant
    ph.g.position.set(0.17, 1.3, 0.36); ph.g.rotation.set(-0.6435, Math.PI, 0, 'YXZ');
    // modélisé, il le tient vraiment : main gauche (côté +x), coude vers le bas et l'extérieur
    people[people.length - 1].hold = { side: 'l', obj: ph.g, w: 0.075, h: 0.155, d: 0.009, pole: new THREE.Vector3(0.7, -1, -0.2) };
    return {
      kb: { group, chimney: clock, x: K.x, z: K.z, light: world(group, 0, 3.4, 0.5), tag: world(group, 0, H + 3.2, 0) },
      passerFocus: focusOf(ph.screen, 0.145), passer, gym, bird,
      adopt: adoptModel(group, new Set<THREE.Object3D>([clock, ...gym.map((p) => p.g), ...gymPhones])),
    };
  })();

  // ================================================================ salle des fêtes (Ecran Vagabond)
  const cinema = (() => {
    const K = KEYS.cinema, { d } = K, t = 0.25, HL = 3.8, HH = 5.5, XP = -1.8;
    const { group, b } = begin(K);
    const wall = surfaceMat(tex.plaster, '#e7d9c3');
    const brick = surfaceMat(tex.brick, '#ffffff');
    const shutterB = plain('#2f5a4a', { roughness: 0.55 });
    const zf = d / 2 - t / 2;
    // foyer (x de -6 à -1,8), en brique ; salle (x de -1,8 à 6), enduite et voûtée.
    // Version de secours : le modèle de tools/quartier/salle_des_fetes.py la remplace (mêmes cotes).
    const fw = XP + 6, fc = (XP - 6) / 2, hw = 6 - XP, hc = (6 + XP) / 2;
    frontWall(b, brick, fw, HL, t, fc, zf, [[-5.1, -3.3, 0, 2.7]]);
    frontWall(b, wall, hw, HH, t, hc, zf, [[-1.5, -0.4, 0, 2.3], [0.45, 1.35, 2.0, 4.3], [2.45, 3.35, 2.0, 4.3], [4.45, 5.35, 2.0, 4.3]], M.stone);
    b.box(ID, brick, fw, HL, t, fc, HL / 2, -d / 2 + t / 2);
    b.box(ID, wall, hw, HH, t, hc, HH / 2, -d / 2 + t / 2);
    sideWall(b, brick, d - 2 * t, HL, t, -6 + t / 2);
    sideWall(b, wall, d - 2 * t, HH, t, 6 - t / 2);
    sideWall(b, wall, d - 2 * t, HH, t, XP, [[-0.8, 0.8, 0, 2.4]]);
    [0.9, 2.9, 4.9].forEach((x) => b.box(ID, shutterB, 1.0, 2.4, 0.05, x, 3.15, d / 2 + 0.04));
    b.box(ID, M.concrete, fw + 0.3, 0.25, d + 0.3, fc, HL + 0.12, 0);
    b.box(ID, brick, fw + 0.2, 0.8, 0.34, fc, HL + 0.55, d / 2 + 0.02);
    b.box(ID, plain('#efe9dc'), fw - t - 0.02, 0.1, d - 2 * t - 0.02, fc + t / 2, HL - 0.06, 0, false);
    b.box(ID, plain('#d9d2c4'), hw - t - 0.06, 0.1, d - 2 * t - 0.02, hc, HH - 0.12, 0, false);
    const r = (d + 0.5) / 2;
    const vault = new THREE.CylinderGeometry(r, r, hw + 0.4, 28, 1, true, 0, Math.PI); vault.rotateZ(Math.PI / 2); vault.scale(1, 0.42, 1);
    b.add(vault, M.zinc, place(hc, HH, 0));
    const gable = new THREE.CircleGeometry(r, 28, 0, Math.PI); gable.scale(1, 0.42, 1);
    b.add(gable.clone().rotateY(Math.PI / 2), wall, place(6.0, HH, 0), false);
    b.add(gable.clone().rotateY(-Math.PI / 2), wall, place(XP, HH, 0), false);
    b.box(ID, M.stone, hw + 0.1, 0.2, d + 0.3, hc, HH, 0);
    // portes : celle du foyer s'ouvre vers l'intérieur, la sortie de secours vers la rue
    leaf(b, woodDark, -3.3, zf, 1.76, 2.6, -1);
    leaf(b, plain('#2f5d50', { roughness: 0.5 }), -0.4, zf, 1.06, 2.25, -1, true);
    sign(group, 'Salle des fêtes', '#13306f', 2.4, fc, HL + 0.55, d / 2 + 0.2);
    sign(group, 'Ecran Vagabond · ce soir 20 h 30', '#8a2a1f', 4.6, 3.1, 4.88, d / 2 + 0.05, 1024, 64);
    // vivants, gardés quand le modèle arrive : panneau de sortie et affiches
    // positions calées sur le modèle (murs de 30 cm : faces intérieures à x = ±5,7 et z = ±3,2)
    const exitSign = sign(group, 'Sortie', '#1f7a3a', 0.6, -0.95, 2.6, 3.17, 640, 96); exitSign.rotation.y = Math.PI;
    const posters: THREE.Object3D[] = [exitSign];
    ([[-2.5, 1.55, 3.592, 0, 0.7, 1.0, 0], [-5.655, 1.75, 1.6, Math.PI / 2, 0.74, 1.04, 1], [-5.655, 1.75, 2.6, Math.PI / 2, 0.74, 1.04, 2],
      [-2.9, 1.75, -3.115, 0, 0.56, 0.82, 3], [-2.2, 1.75, -3.115, 0, 0.56, 0.82, 0]] as const).forEach(([x, y, z, ry, w2, h2, v]) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), new THREE.MeshBasicMaterial({ map: posterTexture(v), toneMapped: false }));
      p.position.set(x, y, z); p.rotation.y = ry; group.add(p); posters.push(p);
    });
    // foyer : carrelage, billetterie, télévision qui montre le site
    b.box(ID, solid('#b9b2a6', { roughness: 0.5 }), fw - t - 0.02, 0.08, d - 2 * t - 0.02, fc + t / 2, 0.04, 0, false);
    b.box(ID, woodDark, 2.0, 1.1, 0.7, -4.6, 0.55, -2.55);
    b.box(ID, solid('#e8e2d6', { roughness: 0.3 }), 2.1, 0.05, 0.8, -4.6, 1.13, -2.55, false);
    b.box(ID, dark, 0.06, 0.75, 1.26, -5.72, 1.95, -0.6, false);
    const tvTex = new THREE.TextureLoader().load('/quartier/ecran-vagabond-site.jpg');
    tvTex.colorSpace = THREE.SRGBColorSpace; tvTex.anisotropy = 4;
    tvTex.repeat.set(1, 1 / 3); tvTex.offset.set(0, 2 / 3);
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.64), new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false, color: new THREE.Color(0.85, 0.85, 0.85) }));
    // en avant du mur, avec son propre boîtier : l'enduit du modèle exporté recouvrait l'écran et son cadre
    tv.position.set(-5.56, 1.95, -0.6); tv.rotation.y = Math.PI / 2; group.add(tv);
    const tvCase = mesh(group, new THREE.BoxGeometry(0.16, 0.7, 1.2), dark, -5.645, 1.95, -0.6);
    // salle : parquet, scène, écran, chaises et public, projecteur et son faisceau
    b.box(ID, solid('#9b7653', { roughness: 0.6 }), hw - 2 * t, 0.08, d - 2 * t, hc, 0.04, 0, false);
    b.box(ID, solid('#5a3d2b', { roughness: 0.7 }), 0.95, 0.4, d - 2 * t, 5.27, 0.2, 0);
    b.box(ID, dark, 0.05, 2.9, 5.0, 5.74, 2.45, 0, false);
    const film = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.7), screens.film.material);
    film.position.set(5.665, 2.45, 0); film.rotation.y = -Math.PI / 2; group.add(film);
    b.box(ID, dark, 0.5, 1.3, 0.5, -1.25, 0.65, 1.4);
    b.box(ID, dark, 0.4, 0.22, 0.35, -1.25, 1.41, 1.4);
    const seatM = solid('#7b2a2a', { roughness: 0.6 });
    const rows = [3.6, 2.6, 1.6, 0.6, -0.4], cols = [-2.25, -1.4, -0.55, 0.55, 1.4, 2.25];
    const seats: THREE.Matrix4[] = [], backs: THREE.Matrix4[] = [], torsos: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [];
    const tops: THREE.Color[] = [], skins: THREE.Color[] = [];
    const tint = ['#2c3e50', '#7b3a35', '#2f5d50', '#d9d6cf', '#14306a', '#6b4a6b', '#c6a64a', '#3b3b40'].map((c) => new THREE.Color(c));
    const skinC = ['#e8c6a6', '#c99a74', '#8d5f40', '#f0d2b8', '#a57250'].map((c) => new THREE.Color(c));
    rows.forEach((x) => cols.forEach((z) => {
      const S = new THREE.Matrix4().multiplyMatrices(group.matrixWorld, place(x, 0, z));
      seats.push(new THREE.Matrix4().multiplyMatrices(S, place(0, 0.45, 0)));
      backs.push(new THREE.Matrix4().multiplyMatrices(S, place(-0.22, 0.72, 0)));
      if (rnd() < 0.68) {
        torsos.push(new THREE.Matrix4().multiplyMatrices(S, place(-0.05, 0.86, 0)));
        heads.push(new THREE.Matrix4().multiplyMatrices(S, place(-0.03, 1.3, 0)));
        tops.push(tint[Math.floor(rnd() * tint.length)]); skins.push(skinC[Math.floor(rnd() * skinC.length)]);
      }
    }));
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], colors?: THREE.Color[]) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => { im.setMatrixAt(i, m); if (colors) im.setColorAt(i, colors[i]); });
      im.castShadow = quality === 'high'; im.receiveShadow = true; scene.add(im);
      return im;
    };
    inst(new THREE.BoxGeometry(0.45, 0.06, 0.45), seatM, seats);
    inst(new THREE.BoxGeometry(0.05, 0.5, 0.45), seatM, backs);
    // public : silhouettes simples, remplacées par des personnages assis à leur arrivée
    const simple = [
      inst(new THREE.CapsuleGeometry(0.17, 0.36, 4, 8), solid('#ffffff', { roughness: 0.9 }), torsos, tops),
      inst(new THREE.SphereGeometry(0.115, 12, 8), solid('#ffffff', { roughness: 0.7 }), heads, skins),
    ];
    const audience = { places: torsos.map((m) => new THREE.Matrix4().multiplyMatrices(m, place(0, -0.86, 0, Math.PI / 2))), simple, real: [] as THREE.InstancedMesh[] };
    // faisceau : une pyramide de lumière du projecteur aux coins de l'écran, douce : plus dense
    // près de l'objectif, évanouie sur ses bords (sinon on voit quatre panneaux plats)
    const lens = new THREE.Vector3(-1.0, 1.42, 1.4);
    const corners = [[2.4, 1.35], [-2.4, 1.35], [-2.4, -1.35], [2.4, -1.35]].map(([z, y]) => new THREE.Vector3(5.66, 2.45 + y, z));
    const pos: number[] = [], uvs: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], c = corners[(i + 1) % 4];
      pos.push(lens.x, lens.y, lens.z, a.x, a.y, a.z, c.x, c.y, c.z);
      uvs.push(0.5, 0, 0, 1, 1, 1);
    }
    const beamG = new THREE.BufferGeometry();
    beamG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    beamG.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const fade = document.createElement('canvas'); fade.width = 64; fade.height = 64;
    const fg = fade.getContext('2d');
    if (fg) {
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const v = y / 63, u = x / 63;
        // u : à travers la face (bords évanouis) ; v : de l'objectif (dense) à l'écran (léger)
        const a = Math.pow(Math.sin(Math.PI * u), 1.4) * (1 - 0.75 * v);
        fg.fillStyle = `rgb(${Math.round(a * 255)},${Math.round(a * 255)},${Math.round(a * 255)})`; fg.fillRect(x, y, 1, 1);
      }
    }
    const beamM = new THREE.MeshBasicMaterial({ color: '#fff1c8', alphaMap: new THREE.CanvasTexture(fade), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beam = new THREE.Mesh(beamG, beamM); beam.renderOrder = 2; group.add(beam);
    finish(group, b);
    return {
      kb: { group, chimney: group, x: K.x, z: K.z, light: world(group, fc, 3.2, 0.5), tag: world(group, 0, HH + 3.4, 0) },
      tv: focusOf(tv, 0.64), film: focusOf(film, 2.7), tvTex, beamM, audience,
      adopt: adoptModel(group, new Set<THREE.Object3D>([tv, tvCase, film, beam, ...posters])),
    };
  })();

  // ================================================================ maison des associations
  const asso = (() => {
    const K = KEYS.asso, { w, d } = K, t = 0.25, GF = 3.3, H = 6.3;
    const { group, b } = begin(K);
    const wall = surfaceMat(tex.plaster, '#e3d6c0');
    const stoneWall = surfaceMat(tex.stone, '#e9e2d4');
    const zf = d / 2 - t / 2;
    frontWall(b, stoneWall, w, GF, t, 0, zf, [[-0.75, 0.75, 0, 2.7], [-3.0, -1.8, 0.9, 2.6], [1.8, 3.0, 0.9, 2.6]]);
    b.box(ID, wall, w, H - GF, t, 0, GF + (H - GF) / 2, zf);
    b.box(ID, wall, w, H, t, 0, H / 2, -d / 2 + t / 2);
    sideWall(b, wall, d, H, t, -w / 2 + t / 2); sideWall(b, wall, d, H, t, w / 2 - t / 2);
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([a, c]) => b.box(ID, M.stone, 0.45, H, 0.45, a * (w / 2 - 0.2), H / 2, c * (d / 2 - 0.2)));
    b.box(ID, plain('#efe9dc'), w - 2 * t, 0.2, d - 2 * t, 0, GF, 0, false);
    b.box(ID, solid('#a07c5a', { roughness: 0.6 }), w - 2 * t, 0.08, d - 2 * t, 0, 0.04, 0, false);
    b.box(ID, M.stone, w + 0.1, 0.16, 0.12, 0, GF + 0.05, d / 2 + 0.03, false);
    b.box(ID, M.stone, w + 0.35, 0.28, d + 0.35, 0, H + 0.14, 0);
    // toit en pavillon : une pyramide d'ardoise à base rectangulaire
    const hip = new THREE.ConeGeometry(1, 1, 4, 1); hip.rotateY(Math.PI / 4); hip.translate(0, 0.5, 0);
    hip.scale((w + 0.7) / Math.SQRT2, 2.6, (d + 0.7) / Math.SQRT2);
    b.add(hip, M.slate, place(0, H + 0.26, 0));
    const shutter = plain('#3e5a6e', { roughness: 0.55 });
    [-2.4, 0, 2.4].forEach((x) => windowOn(b, x, GF + 1.45, d / 2, 0.95, 1.45, shutter));
    [-2.4, 2.4].forEach((x) => { b.box(ID, clearGlass, 1.2, 1.7, 0.03, x, 1.75, d / 2 - 0.12, false); b.box(ID, frame, 1.24, 0.08, 0.1, x, 1.75, d / 2 - 0.1, false); });
    leaf(b, shutter, -0.75, zf, 0.74, 2.6, 1); leaf(b, shutter, 0.75, zf, 0.74, 2.6, -1);
    b.box(ID, M.stone, 2.4, 0.16, 0.6, 0, 0.08, d / 2 + 0.3);
    b.box(ID, solid('#b08a5a', { roughness: 1 }), 0.8, 0.7, 0.04, 1.28, 1.55, d / 2 + 0.02, false);
    sign(group, 'Maison des associations', '#3e5a6e', 2.8, 0, 3.0, d / 2 + 0.04, 1024, 64);
    // Deux associations dans la même maison, la même messagerie :
    //   la grande table : Akhilleus, sur l'ordinateur de bureau, et les téléphones du club qui envoient ;
    //   le bureau contre le mur est : ALHPI, sur un portable et un téléphone ouverts sur la même conversation.
    b.box(ID, woodDark, 3.0, 0.06, 1.3, 0, 0.83, -0.45);
    [[-1.4, -1.0], [1.4, -1.0], [-1.4, 0.1], [1.4, 0.1]].forEach(([x, z]) => b.box(ID, M.iron, 0.06, 0.8, 0.06, x, 0.4, z, false));
    [[-1.9, -0.45], [0.3, -1.6]].forEach(([x, z]) => { b.box(ID, woodDark, 0.45, 0.05, 0.45, x, 0.46, z); b.box(ID, woodDark, 0.45, 0.5, 0.05, x, 0.72, z - 0.2); });
    b.box(ID, solid('#c9a88a', { roughness: 1 }), 2.4, 1.4, 0.05, 0, 1.9, -d / 2 + t + 0.03, false);
    b.box(ID, woodDark, 1.4, 2.0, 0.4, -w / 2 + t + 0.9, 1.0, -d / 2 + t + 0.25);
    // téléphones du club sur leur pupitre : ils émettent les SMS d'Akhilleus (écrans éteints : on n'invente pas leur interface)
    b.box(ID, dark, 0.8, 0.05, 0.13, 0.68, 0.885, 0.04, false);
    const dock = [0.45, 0.68, 0.91].map((x) => { const p = device(group, 0.075, 0.155, 0.009, screens.smsMini, 0.004); p.g.position.set(x, 0.97, 0.06); p.g.rotation.x = -0.35; return p.g; });
    // ordinateur de bureau d'Akhilleus : écran 16:10 tourné vers la porte, clavier devant
    const plast = solid('#1c1e21', { roughness: 0.45, metalness: 0.2 });
    b.box(ID, plast, 0.2, 0.02, 0.16, -0.6, 0.87, -0.78, false);
    b.box(ID, plast, 0.05, 0.22, 0.04, -0.6, 0.97, -0.8, false);
    b.box(ID, plast, 0.46, 0.02, 0.15, -0.6, 0.87, -0.35, false);
    const monitor = new THREE.Group(); monitor.position.set(-0.6, 1.24, -0.76); monitor.rotation.x = -0.08; group.add(monitor);
    mesh(monitor, new THREE.BoxGeometry(0.6, 0.39, 0.03), plast, 0, 0, 0);
    const akhScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.576, 0.36), screens.akh.material); akhScreen.position.z = 0.0155; monitor.add(akhScreen);
    const volunteer = person('#6b4a6b', '#1f2a38', true, 5);
    volunteer.g.position.set(-1.25, 0.06, -0.25); volunteer.g.rotation.y = 0.9; group.add(volunteer.g);
    volunteer.armL.rotation.x = volunteer.armR.rotation.x = -1.2;
    // bureau d'ALHPI, contre le mur est : portable et téléphone tournés vers la pièce
    const dx = w / 2 - t - 0.4;
    b.box(ID, woodDark, 0.75, 0.04, 1.6, dx, 0.74, 0.8);
    [[-0.3, 0.1], [0.3, 0.1], [-0.3, 1.5], [0.3, 1.5]].forEach(([x, z]) => b.box(ID, M.iron, 0.04, 0.72, 0.04, dx + x, 0.36, z, false));
    b.box(ID, woodDark, 0.45, 0.05, 0.45, dx - 0.65, 0.46, 0.9); b.box(ID, woodDark, 0.05, 0.5, 0.45, dx - 0.87, 0.72, 0.9);
    b.box(ID, plast, 0.24, 0.018, 0.36, dx + 0.02, 0.769, 0.95, false);
    const laptop = new THREE.Group(); laptop.position.set(dx + 0.14, 0.775, 0.95); laptop.rotation.set(0, -Math.PI / 2, 0); group.add(laptop);
    const lidG = new THREE.Group(); lidG.rotation.x = -0.28; laptop.add(lidG);
    mesh(lidG, new THREE.BoxGeometry(0.36, 0.235, 0.01), plast, 0, 0.118, 0);
    const alhpiScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.336, 0.21), screens.alhpi.material); alhpiScreen.position.set(0, 0.118, 0.0055); lidG.add(alhpiScreen);
    b.box(ID, plast, 0.06, 0.03, 0.05, dx - 0.02, 0.775, 0.6, false);
    const phoneB = device(group, 0.075, 0.155, 0.009, screens.alhpiPhone, 0.004);
    phoneB.g.position.set(dx - 0.02, 0.85, 0.6); phoneB.g.rotation.set(-0.45, -Math.PI / 2, 0, 'YXZ');
    finish(group, b);
    return {
      kb: { group, chimney: group, x: K.x, z: K.z, light: world(group, 0, 2.9, 0.4), tag: world(group, 0, H + 3.4, 0) },
      akh: focusOf(akhScreen, 0.36), alhpi: focusOf(alhpiScreen, 0.21), alhpiPhone: focusOf(phoneB.screen, 0.145), volunteer,
      adopt: adoptModel(group, new Set<THREE.Object3D>([monitor, laptop, phoneB.g, volunteer.g, ...dock])),
    };
  })();

  function pick<T>(a: T[]): T { return a[Math.floor(rnd() * a.length)]; }

  let lastDraw = -1;
  const LUCIE_CYCLE = cycleLength(1.25, 1.66);
  const gx = new THREE.Vector3(), gy = new THREE.Vector3(), gz = new THREE.Vector3(), gd = new THREE.Vector3(), gf = new THREE.Vector3(), ga = new THREE.Vector3();
  const pose = { upperarm_l: new THREE.Vector3(), upperarm_r: new THREE.Vector3(), thigh_l: new THREE.Vector3(), thigh_r: new THREE.Vector3(), calf_l: new THREE.Vector3(), calf_r: new THREE.Vector3() };
  return {
    buildings: { bakery: bakery.kb, sport: sport.kb, cinema: cinema.kb, asso: asso.kb },
    adopt: { bakery: bakery.adopt, cinema: cinema.adopt, sport: sport.adopt, asso: asso.adopt },
    focus: { tablet: bakery.tablet, passer: sport.passerFocus, tv: cinema.tv, film: cinema.film, akh: asso.akh, alhpi: asso.alhpi, alhpiPhone: asso.alhpiPhone },
    adoptPeople(templates, parent) {
      // modèle choisi par son nom (passants.py) : le premier préféré présent et libre ; sinon un autre libre
      const byName = new Map(templates.map((t) => [t.name, t]));
      const used = new Set<THREE.Object3D>();
      // Lucie garde toujours son modèle, les autres se partagent le reste
      people.filter((e) => e.lead).forEach((e) => { const t = byName.get(`passant_${e.model[0]}`); if (t) used.add(t); });
      const made = people.map((e) => {
        const own = e.lead ? byName.get(`passant_${e.model[0]}`) : undefined;
        const t = own ?? e.model.map((n) => byName.get(`passant_${n}`)).find((x) => x && !used.has(x))
          ?? e.model.map((n) => byName.get(`passant_${n}`)).find((x) => x) ?? templates.find((x) => !used.has(x)) ?? templates[e.model[0] % templates.length];
        used.add(t);
        return makeBody(t);
      });
      made.forEach((b) => parent.add(b.root));
      // le public : chaque modèle assis une fois pour toutes, instancié sur les sièges occupés
      const { audience } = cinema, cast = templates.filter((t) => t.name !== 'passant_4');
      cast.forEach((t, k) => {
        const seats = audience.places.filter((_, i) => (i * 5 + Math.floor(i / 6)) % cast.length === k);
        if (!seats.length) return;
        const b = makeBody(t), lap = (x: number) => new THREE.Vector3(x, -0.35, 0.85).normalize();
        b.pose({ upperarm_l: limbDir(-0.18, 0.12), upperarm_r: limbDir(-0.22, -0.12), lowerarm_l: lap(-0.35), lowerarm_r: lap(0.35), thigh_l: limbDir(-1.5, 0.1), thigh_r: limbDir(-1.5, -0.1), calf_l: limbDir(-0.12, 0.02), calf_r: limbDir(-0.05, -0.02), headPitch: -0.06 });
        const { geometry, material } = freeze(b), im = new THREE.InstancedMesh(geometry, material, seats.length), M = new THREE.Matrix4();
        seats.forEach((m, i) => im.setMatrixAt(i, M.multiplyMatrices(m, place(0, 0.53 - b.hipY, -0.1))));
        im.computeBoundingSphere(); im.receiveShadow = true;
        parent.add(im); audience.real.push(im);
      });
      return () => people.forEach((e, i) => {
        const b = made[i];
        // assis : hanches à la hauteur de celles de la silhouette (0,5 m), au bord de la chaise
        if (e.seated) b.root.position.y = 0.5 - b.hipY;
        e.p.g.add(b.root);
        e.p.g.children.forEach((c) => {
          if ((c as THREE.Mesh).isMesh && silhouette.has((c as THREE.Mesh).geometry)) c.visible = false;
          // le modèle de Lucie porte déjà son bonnet de laine
          if (c.userData.hat && e.lead) c.visible = false;
          if (typeof c.userData.onHead === 'number') c.position.y = b.headTop + c.userData.onHead;
        });
        e.body = b;
      });
    },
    update(s, time, dt, T) {
      bakery.baker.g.rotation.y = Math.sin(time * 0.7) * 0.6;
      bakery.baker.armR.rotation.x = -0.6 - Math.abs(Math.sin(time * 1.3)) * 0.4;

      // Lucie marche devant la caméra ; ses pas suivent la distance parcourue, donc le défilement
      // le public n'existe en détail que lorsqu'on est dans la salle
      const inHall = cinema.audience.real.length > 0 && s > 4.0 && s < 5.0;
      cinema.audience.real.forEach((m) => { m.visible = inHall; }); cinema.audience.simple.forEach((m) => { m.visible = !inHall; });
      const L = lucieAt(s);
      sport.passer.g.visible = L.visible;
      sport.passer.g.position.x = L.x; sport.passer.g.position.z = L.z; sport.passer.g.rotation.y = L.yaw;
      const stride = L.moving ? Math.sin((L.dist / LUCIE_CYCLE) * Math.PI * 2) * 0.45 : 0;
      sport.passer.legL.rotation.x = stride; sport.passer.legR.rotation.x = -stride;
      sport.passer.armL.rotation.x = -stride * 0.6;
      // tête penchée sur l'écran quand elle écrit (rue du Four) et quand il sonne
      sport.passer.head.rotation.x = Math.max(s < 2.1 ? 0.3 : 0, s < 3.9 ? 0.35 * ease(T.coucou / 0.5) : 0);
      // dans la salle : le coucou sort, les adhérents lancent l'exercice
      const go = ease(T.gym / 0.6);
      sport.bird.position.z = 0.06 + go * 0.16 * (0.75 + 0.25 * Math.sin(time * 9));
      sport.gym.forEach((p, i) => {
        const ph = time * 5 + i * 1.3;
        const knee = go * Math.max(0, Math.sin(ph)) * 1.3, knee2 = go * Math.max(0, -Math.sin(ph)) * 1.3;
        p.legL.rotation.x = -knee; p.legR.rotation.x = -knee2;
        // course sur place : chaque bras avance avec la jambe opposée
        p.armL.rotation.x = -go * Math.sin(ph + Math.PI) * 0.55; p.armR.rotation.x = -go * Math.sin(ph) * 0.55;
        p.g.position.y = 0.12 + go * Math.abs(Math.sin(ph)) * 0.05;
      });

      // l'écran du hall fait défiler la page d'accueil du site
      cinema.tvTex.offset.y = (2 / 3) * (1 - ease(T.tv / 7));
      cinema.beamM.opacity = 0.014 * ease(T.film / 0.8);
      asso.volunteer.armR.rotation.x = -1.2 + Math.max(0, Math.sin(time * 6)) * 0.12 * (T.sms > 0 && T.sms < 0.6 ? 1 : 0);

      // personnages MakeHuman : les membres des silhouettes (masquées) orientent les os.
      // Silhouette : bras « R » et jambe « R » en +x, côté gauche anatomique (os `_l`).
      for (const e of people) {
        if (!e.body) continue;
        const { armL, armR, legL, legR, head } = e.p;
        const tl = limbDir(legR.rotation.x, legR.rotation.z, pose.thigh_l), tr = limbDir(legL.rotation.x, legL.rotation.z, pose.thigh_r);
        const pp: Pose = {
          upperarm_l: limbDir(armR.rotation.x, armR.rotation.z + 0.1, pose.upperarm_l),
          upperarm_r: limbDir(armL.rotation.x, armL.rotation.z - 0.1, pose.upperarm_r),
          thigh_l: tl, thigh_r: tr, calf_l: shinDir(tl, pose.calf_l), calf_r: shinDir(tr, pose.calf_r),
          headPitch: head.rotation.x,
        };
        if (e.run) {
          const g0 = ease(T.gym / 0.6);
          pp.lowerarm_l = limbDir(armR.rotation.x - 0.25 - 1.35 * g0, 0.05); pp.lowerarm_r = limbDir(armL.rotation.x - 0.25 - 1.35 * g0, -0.05);
        }
        if (e.lead) {
          // Lucie marche vraiment : pas liés à la distance parcourue, pied planté pendant l'appui
          const lift = walkPose(e.body, L.dist / LUCIE_CYCLE, LUCIE_CYCLE, Math.min(1, L.dist / 0.4, L.left / 0.4), pp, false);
          const w = Math.sin((L.dist / LUCIE_CYCLE + 0.22) * Math.PI * 2) * 0.3 * (L.moving ? 1 : 0);
          pp.upperarm_r = limbDir(-w + 0.04, -0.12); pp.lowerarm_r = limbDir(-w - 0.24, -0.03);
          e.body.root.position.y = lift;
        }
        if (e.hold) {
          // repère du téléphone : x en largeur, y en longueur, z sort de l'écran (vers le visage)
          const { obj, w, h, d, side } = e.hold;
          const ax = gx.set(1, 0, 0).applyQuaternion(obj.quaternion), ay = gy.set(0, 1, 0).applyQuaternion(obj.quaternion);
          const az = gz.set(0, 0, 1).applyQuaternion(obj.quaternion);
          // paume contre le dos, un peu au-delà du milieu : les jointures arrivent sur la tranche opposée
          // à l'épaule et les doigts la contournent, sans passer devant l'écran (mesuré : main_pos)
          const across = gd.copy(ax).multiplyScalar((ax.x > 0) === (side === 'l') ? -1 : 1);
          const fingers = gf.copy(across).multiplyScalar(0.8).addScaledVector(ay, 0.45).normalize();
          const at = ga.copy(obj.position).addScaledVector(az, -(d / 2 + 0.008)).addScaledVector(ay, -h * 0.15).addScaledVector(across, w * 0.08);
          e.body.grip(side, at, fingers, az, e.hold.pole, 0.65, pp);
        }
        e.body.pose(pp);
      }

      // écrans : redessinés seulement près de leur chapitre, 24 fois par seconde au plus
      if (dt > 0 && time - lastDraw < 1 / 24) return;
      lastDraw = time;
      if (s > 1.7 && s < 3.0) screens.ordely.draw(T.order, time);
      if (s > 2.9 && s < 4.0) { screens.coucou.draw(T.coucou, time); screens.coucouMini.draw(T.gym, time); }
      if (s > 3.9 && s < 5.0) screens.film.draw(T.film, time);
      if (s > 4.9 && s < 6.0) screens.akh.draw(T.sms, time);
    },
  };
}

/** Affiche de séance, peinte : un ciel, une montagne, un titre. */
/** Affiches de séance du foyer, peintes : quatre programmes (aucune vraie affiche de film). */
function posterTexture(v = 0): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 280; c.height = 400;
  const g = c.getContext('2d');
  const P = [
    { sky: ['#1d3557', '#e9a15b', '#f4d6a0'], land: '#2b3a2e', t1: 'CINÉ', t2: 'AU VILLAGE', t3: 'ce soir · 20 h 30' },
    { sky: ['#0f2a3a', '#2f6f8a', '#a8d0dc'], land: '#123040', t1: 'SÉANCE', t2: 'PLEIN AIR', t3: 'samedi · à la tombée de la nuit' },
    { sky: ['#3a1f2b', '#b04a3a', '#f0b37a'], land: '#2a1a14', t1: 'COURTS', t2: 'MÉTRAGES', t3: 'jeudi · 18 h 30' },
    { sky: ['#20302a', '#6f8f4e', '#e8e2b0'], land: '#1f2a1c', t1: 'CINÉ', t2: 'DES ENFANTS', t3: 'mercredi · 15 h' },
  ][v % 4];
  if (g) {
    const sky = g.createLinearGradient(0, 0, 0, 400);
    sky.addColorStop(0, P.sky[0]); sky.addColorStop(0.6, P.sky[1]); sky.addColorStop(1, P.sky[2]);
    g.fillStyle = sky; g.fillRect(0, 0, 280, 400);
    g.fillStyle = P.land; g.beginPath(); g.moveTo(0, 330); g.lineTo(90, 250); g.lineTo(120, 262); g.lineTo(130, 205); g.lineTo(175, 205); g.lineTo(185, 262); g.lineTo(280, 320); g.lineTo(280, 400); g.lineTo(0, 400); g.fill();
    g.fillStyle = '#fff7e6'; g.textAlign = 'center';
    g.font = '800 30px system-ui, sans-serif'; g.fillText(P.t1, 140, 70); g.fillText(P.t2, 140, 104);
    g.font = '600 16px system-ui, sans-serif'; g.fillText(P.t3, 140, 140);
    g.strokeStyle = 'rgba(255,247,230,.7)'; g.lineWidth = 3; g.strokeRect(10, 10, 260, 380);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Arbres et mobilier urbain modélisés (tools/quartier/arbres.py et mobilier.py) :
 * chargés après la première image, instanciés aux places notées par `city.ts`,
 * ils remplacent les volumes procéduraux (qu'on masque alors).
 *
 * Une instance par arbre, lampadaire, borne ou banc : un appel de dessin par
 * pièce de modèle (écorce, feuillage, fonte…), quel que soit leur nombre.
 */

export interface Props {
  trees: { x: number; z: number; s: number; street: boolean }[];
  lamps: { x: number; z: number }[];
  bollards: { x: number; z: number }[];
  benches: { x: number; z: number; ry: number }[];
  /** Mobilier scanné (tools/quartier/rue.py), par nom d'objet. */
  street: { kind: 'jardiniere' | 'terrasse' | 'corbeille' | 'armoire' | 'regard' | 'arbuste'; x: number; y: number; z: number; ry: number; s: number }[];
  /** Version procédurale, masquée quand les modèles sont là. */
  group: THREE.Group;
}

export const PROP_MODELS = {
  trees: { high: '/quartier/arbres.glb', low: '/quartier/arbres-basse.glb' },
  street: '/quartier/rue.glb',
  kit: { high: '/quartier/mobilier.glb', low: '/quartier/mobilier-basse.glb' },
} as const;

export type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };

/**
 * Pièces (géométrie + matériau + transformation) de l'objet nommé. Les objets
 * sont modélisés à l'origine ; leur transformation porte aussi l'échelle de
 * déquantification de meshopt : les positions sont stockées en entiers
 * normalisés (entre -1 et 1). On ne l'applique donc JAMAIS à la géométrie,
 * qui écrêterait tout au-delà d'un mètre : elle entre dans la matrice de
 * chaque instance.
 */
export function parts(root: THREE.Object3D, name: string): Part[] {
  let node = root.getObjectByName(name);
  if (!node) return [];
  // un objet à plusieurs matériaux devient un groupe de maillages ; si le nom désigne l'une
  // de ses pièces, on remonte au groupe pour les avoir toutes
  if ((node as THREE.Mesh).isMesh && node.parent && node.parent !== root && node.parent.children.every((c) => (c as THREE.Mesh).isMesh)) node = node.parent;
  const out: Part[] = [];
  root.updateMatrixWorld(true);
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    out.push({ geometry: m.geometry, material: m.material as THREE.Material, local: m.matrixWorld.clone() });
  });
  return out;
}

export async function loadProps(parent: THREE.Object3D, props: Props, gltf: GLTFLoader, quality: 'high' | 'low',
  onMaterial: (m: THREE.Material) => void, alive: () => boolean): Promise<void> {
  const high = quality === 'high';
  const [trees, kit, street] = await Promise.all([gltf.loadAsync(PROP_MODELS.trees[quality]), gltf.loadAsync(PROP_MODELS.kit[quality]), gltf.loadAsync(PROP_MODELS.street)]);
  if (!alive()) return;
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  // tirage déterministe : la même ville à chaque visite
  let seed = 97;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  const instance = (list: Part[], matrices: THREE.Matrix4[], shadows: boolean) => {
    if (!list.length || !matrices.length) return;
    for (const p of list) {
      const im = new THREE.InstancedMesh(p.geometry, p.material, matrices.length);
      const tmp = new THREE.Matrix4();
      matrices.forEach((m, i) => im.setMatrixAt(i, tmp.multiplyMatrices(m, p.local)));
      im.castShadow = shadows; im.receiveShadow = true;
      im.computeBoundingSphere();
      parent.add(im);
      onMaterial(p.material);
    }
  };
  const at = (x: number, z: number, ry: number, s: number) => new THREE.Matrix4().compose(pos.set(x, 0, z), q.setFromAxisAngle(up, ry), scl.setScalar(s));

  // arbres : trois variantes réparties, tournées et un peu redimensionnées au hasard ;
  // en qualité basse, on garde les arbres des rues et la moitié des autres
  const variants = ['arbre_1', 'arbre_2', 'arbre_3'].map((n) => parts(trees.scene, n));
  const byVariant: THREE.Matrix4[][] = [[], [], []];
  props.trees.forEach((t, i) => {
    if (!high && !t.street && i % 2) return;
    byVariant[i % 3].push(at(t.x, t.z, rnd() * Math.PI * 2, t.s * 0.9));
  });
  variants.forEach((v, k) => instance(v, byVariant[k], true));

  instance(parts(kit.scene, 'lampadaire'), props.lamps.map((l) => at(l.x, l.z, 0, 1)), high);
  instance(parts(kit.scene, 'borne'), props.bollards.map((b) => at(b.x, b.z, 0, 1)), false);
  for (const kind of ['jardiniere', 'terrasse', 'corbeille', 'armoire', 'regard', 'arbuste'] as const) {
    const l = props.street.filter((o) => o.kind === kind && (high || kind !== 'arbuste' || o.y > 0));
    const p = parts(street.scene, kind);
    p.forEach((q) => { const m = q.material as THREE.MeshStandardMaterial; if (m.transparent) { m.transparent = false; m.alphaTest = 0.4; m.depthWrite = true; } });
    instance(p, l.map((o) => at(o.x, o.z, o.ry, o.s).setPosition(o.x, o.y, o.z)), high && kind !== 'regard');
  }
  instance(parts(kit.scene, 'banc'), props.benches.map((b) => at(b.x, b.z, b.ry, 1)), high);
}

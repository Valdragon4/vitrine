import * as THREE from 'three';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { Surface, Textures } from './textures';

/**
 * Matériaux photographiques de toute la ville (Poly Haven, CC0 ; fabriqués par
 * tools/quartier/pbr.sh). Ils remplacent, surface par surface, les textures
 * peintes de `textures.ts` sur les matériaux déjà en place : la ville
 * s'affiche d'abord avec ses canevas, puis prend ses vraies matières sans être
 * reconstruite.
 *
 * Chaque surface déclare la taille réelle de son motif (en mètres), comme les
 * textures peintes : les UV de la ville sont en mètres.
 */
export const SURFACES: Partial<Record<keyof Textures, [number, number]>> = {
  plaster: [2, 2],
  brick: [1, 1],
  stone: [2, 2],
  tiles: [2.5, 2.5],
  slate: [3, 3],
  zinc: [0.5, 0.5],
  asphalt: [3, 3],
  pavement: [1.8, 1.8],
  cobbles: [1.5, 1.5],
  grass: [2, 2],
  concrete: [2, 2],
  wood: [1, 0.5],
};

/** Matériaux qui utilisent chaque surface (rempli par `city.ts` à la construction). */
export type SurfaceUsers = Map<Surface, THREE.MeshStandardMaterial[]>;

interface Loaders { ktx2: KTX2Loader; image: THREE.TextureLoader }

/** Textures déjà chargées, pour les matériaux qui arrivent après (bâtiments modélisés). */
const loaded = new Map<string, { diff: THREE.Texture; nor: THREE.Texture; arm: THREE.Texture }>();

function dress(m: THREE.MeshStandardMaterial, name: string, t: { diff: THREE.Texture; nor: THREE.Texture; arm: THREE.Texture }) {
  // l'herbe photographiée est jonchée de feuilles mortes : on la ramène vers le vert
  if (name === 'grass') m.color.set('#a9c98a');
  m.map = t.diff;
  m.normalMap = t.nor;
  m.normalScale.set(1, 1);
  // ARM : occlusion (R), rugosité (G), métal (B) ; une occlusion cuite (bâtiment modélisé) reste en place
  if (!m.userData.bakedAo) { m.aoMap = t.arm; m.aoMapIntensity = 0.8; }
  m.roughnessMap = t.arm; m.roughness = 1;
  m.metalnessMap = t.arm;
  m.bumpMap = null;
  m.needsUpdate = true;
}

/** Habille tout de suite un matériau arrivé après le chargement ; sinon, `applyPbr` s'en chargera. */
export function dressLate(m: THREE.MeshStandardMaterial, name: string): boolean {
  const t = loaded.get(name);
  if (t) dress(m, name, t);
  return !!t;
}

export async function applyPbr(tex: Textures, users: SurfaceUsers, loaders: Loaders, quality: 'high' | 'low', aniso: number, alive: () => boolean): Promise<void> {
  const high = quality === 'high';
  const base = high ? '/quartier/pbr/' : '/quartier/pbr/basse/';
  const ext = high ? '.ktx2' : '.jpg';
  const load = async (name: string, kind: 'diff' | 'nor' | 'arm', metres: [number, number]): Promise<THREE.Texture> => {
    const url = `${base}${name}_${kind}${ext}`;
    const t: THREE.Texture = high ? await loaders.ktx2.loadAsync(url) : await loaders.image.loadAsync(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metres[0], 1 / metres[1]);
    t.anisotropy = aniso;
    if (!high) t.colorSpace = kind === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  // une surface après l'autre, dans l'ordre de ce qui occupe le plus l'écran
  for (const name of ['plaster', 'asphalt', 'pavement', 'tiles', 'slate', 'stone', 'brick', 'grass', 'cobbles', 'concrete', 'wood', 'zinc'] as const) {
    const metres = SURFACES[name];
    const surface = tex[name] as Surface | undefined;
    const mats = surface ? users.get(surface) : undefined;
    if (!metres || !mats?.length) continue;
    try {
      const [diff, nor, arm] = await Promise.all([load(name, 'diff', metres), load(name, 'nor', metres), load(name, 'arm', metres)]);
      if (!alive()) { [diff, nor, arm].forEach((t) => t.dispose()); return; }
      const t = { diff, nor, arm };
      loaded.set(name, t);
      // on relit la liste maintenant : des bâtiments modélisés ont pu s'y ajouter pendant le chargement
      for (const m of users.get(surface!) ?? mats) dress(m, name, t);
    } catch (err) {
      console.warn(`Quartier : matière « ${name} » indisponible, texture peinte gardée`, err);
    }
  }
}

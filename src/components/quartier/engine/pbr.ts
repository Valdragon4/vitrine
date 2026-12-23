import * as THREE from 'three';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { Surface, Textures } from './textures';
import { variant } from './warmup';
import { patchShader } from './shaders';

/**
 * Matériaux photographiques de toute la ville (Poly Haven, CC0 ; fabriqués par
 * tools/quartier/pbr.mjs). Ils remplacent, surface par surface, les textures
 * peintes de `textures.ts` sur les matériaux déjà en place : la ville
 * s'affiche d'abord avec ses canevas, puis prend ses vraies matières sans être
 * reconstruite.
 *
 * Chaque surface déclare la taille réelle de son motif (en mètres), comme les
 * textures peintes : les UV de la ville sont en mètres.
 */
export const SURFACES: Partial<Record<keyof Textures, [number, number]>> = {
  plaster: [1.8, 1.8],
  brick: [1.4, 1.4],
  stone: [2, 2],
  tiles: [2.6, 2.6],
  slate: [3, 3],
  zinc: [3.2, 3.2],
  asphalt: [4, 4],
  pavement: [2, 2],
  cobbles: [2, 2],
  grass: [2.5, 2.5],
  concrete: [2, 2],
  wood: [1, 0.5],
};

/**
 * Luminance moyenne (linéaire) de chaque photo, mesurée sur les textures basses. Les matières
 * teintées des modèles Blender (`surface:wood:#7a2c22`) n'en gardent que le grain : la photo
 * rapportée à sa moyenne, multipliée par la teinte. La teinte est ainsi la couleur moyenne vue,
 * comme dans Blender ; multipliée par la photo (bois presque sans bleu, moyenne 0,035),
 * elle donnait un bois noir.
 */
const MEAN: Partial<Record<keyof Textures, number>> = {
  plaster: 0.419, brick: 0.1632, stone: 0.3912, tiles: 0.1286, slate: 0.1618, zinc: 0.2569,
  asphalt: 0.2246, pavement: 0.1006, cobbles: 0.2753, grass: 0.2445, concrete: 0.1646, wood: 0.0433,
};

/** Part du grain gardée : une peinture sur bois n'en laisse voir que la moitié. */
const GRAIN: Partial<Record<keyof Textures, number>> = { wood: 0.5 };

function grain(m: THREE.MeshStandardMaterial, name: string) {
  // un seul programme pour toutes les matières teintées : moyenne et part du grain en uniformes
  patchShader(m, { grain: { mean: { value: MEAN[name as keyof Textures] ?? 0.25 }, amount: { value: GRAIN[name as keyof Textures] ?? 1 } } });
}

/** Matériaux qui utilisent chaque surface (rempli par `city.ts` à la construction). */
export type SurfaceUsers = Map<Surface, THREE.MeshStandardMaterial[]>;

interface Loaders { ktx2: KTX2Loader; image: THREE.TextureLoader }

/** Textures déjà chargées, pour les matériaux qui arrivent après (bâtiments modélisés). */
const loaded = new Map<string, { diff: THREE.Texture; nor: THREE.Texture; arm: THREE.Texture }>();

function dress(m: THREE.MeshStandardMaterial, name: string, t: { diff: THREE.Texture; nor: THREE.Texture; arm: THREE.Texture }) {
  // l'herbe photographiée est jonchée de feuilles mortes : on la ramène vers le vert
  if (name === 'grass') m.color.set('#9fb07a');
  m.map = t.diff;
  m.normalMap = t.nor;
  // l'enduit photographié est un crépi serré : à pleine force, il passait pour de la roche
  const k = name === 'plaster' ? 0.55 : name === 'brick' ? 0.8 : 1;
  m.normalScale.set(k, k);
  // ARM : occlusion (R), rugosité (G), métal (B) ; une occlusion cuite (bâtiment modélisé) reste en place
  if (!m.userData.bakedAo) { m.aoMap = t.arm; m.aoMapIntensity = 0.8; }
  m.roughnessMap = t.arm; m.roughness = 1;
  m.metalnessMap = t.arm;
  m.bumpMap = null;
  if (m.userData.tinted) grain(m, name);
  m.needsUpdate = true;
}

/** Habille tout de suite un matériau arrivé après le chargement ; sinon, `applyPbr` s'en chargera. */
export function dressLate(m: THREE.MeshStandardMaterial, name: string): boolean {
  const t = loaded.get(name);
  if (t) dress(m, name, t);
  return !!t;
}

/** Prépare (compile) les matières sous leur forme habillée avant qu'on les change : voir `warmup.ts`. */
export type PrepareSwap = (swap: Map<THREE.Material, THREE.Material>) => Promise<void>;

export async function applyPbr(tex: Textures, users: SurfaceUsers, loaders: Loaders, quality: 'high' | 'low', aniso: number, alive: () => boolean,
  prepare?: PrepareSwap): Promise<void> {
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
      // les programmes de la forme habillée se compilent pendant que la ville garde l'ancienne
      if (prepare) {
        const swap = new Map<THREE.Material, THREE.Material>();
        for (const m of users.get(surface!) ?? mats) swap.set(m, variant(m, (c) => dress(c, name, t)));
        await prepare(swap);
        if (!alive()) return;
      }
      loaded.set(name, t);
      // on relit la liste maintenant : des bâtiments modélisés ont pu s'y ajouter pendant le chargement
      for (const m of users.get(surface!) ?? mats) dress(m, name, t);
    } catch (err) {
      console.warn(`Quartier : matière « ${name} » indisponible, texture peinte gardée`, err);
    }
  }
}

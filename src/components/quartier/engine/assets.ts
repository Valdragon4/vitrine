import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Ressources fabriquées hors du moteur (tools/quartier/) : le ciel HDR et les
 * bâtiments modélisés dans Blender (glTF compressé meshopt + textures KTX2).
 *
 * La ville procédurale s'affiche d'abord ; les modèles arrivent ensuite et
 * remplacent l'enveloppe de leur bâtiment (`keys.adopt`). Si un fichier
 * manque ou ne se décode pas, la version procédurale reste en place.
 */

/** Ciel : HDRI Poly Haven écrêtée (tools/quartier/ciel.py). */
export const SKY = {
  url: '/quartier/ciel.hdr',
  /** Position du soleil dans l'image (sortie de ciel.py) : u équirectangulaire, élévation en degrés. */
  sunU: 0.6011,
  sunElevation: 29,
};

/** Passants MakeHuman (tools/quartier/passants.py), selon la qualité : un squelette `passant_<n>` par personnage. */
export const PEOPLE = { high: '/quartier/passants.glb', low: '/quartier/passants-basse.glb' } as const;

/** Modèle d'un bâtiment, selon la qualité. */
export const MODELS = {
  bakery: { high: '/quartier/boulangerie.glb', low: '/quartier/boulangerie-basse.glb' },
  cinema: { high: '/quartier/salle-des-fetes.glb', low: '/quartier/salle-des-fetes-basse.glb' },
  sport: { high: '/quartier/sport-sante.glb', low: '/quartier/sport-sante-basse.glb' },
  asso: { high: '/quartier/maison-associations.glb', low: '/quartier/maison-associations-basse.glb' },
} as const;

export function makeLoaders(renderer: THREE.WebGLRenderer) {
  const ktx2 = new KTX2Loader().setTranscoderPath('/quartier/basis/').detectSupport(renderer);
  const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const hdr = new HDRLoader();
  return { gltf, hdr, ktx2, image: new THREE.TextureLoader(), dispose() { ktx2.dispose(); } };
}

/**
 * Rotation (autour de y) à donner au ciel pour que son soleil tombe dans la
 * direction de la lumière du moteur. three lit l'environnement avec la
 * transposée de cette rotation : r = angle du soleil dans l'image - angle voulu.
 */
export function skyRotation(sunDir: THREE.Vector3): number {
  const inImage = (SKY.sunU - 0.5) * Math.PI * 2;
  return inImage - Math.atan2(sunDir.z, sunDir.x);
}

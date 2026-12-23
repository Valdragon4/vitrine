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

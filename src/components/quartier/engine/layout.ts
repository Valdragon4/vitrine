import * as THREE from 'three';

/**
 * Emplacement des bâtiments qu'on visite. La ville (`city.ts`, `keys.ts`) et
 * le trajet de la caméra (`path.ts`) lisent tous deux ce fichier : déplacer un
 * bâtiment ici déplace aussi le chemin qui y entre.
 *
 * Repère local d'un bâtiment : x le long de la façade, z vers la rue (la
 * façade est en z = d/2), y vers le haut. `theta` tourne le bâtiment autour
 * de y, comme `Object3D.rotation.y`.
 */
export interface Footprint { x: number; z: number; theta: number; w: number; d: number }

export const KEYS = {
  /** Rue du Four, façade au sud. */
  bakery: { x: -10, z: 8.4, theta: 0, w: 7.4, d: 6.2 },
  /** Avenue des Sports, façade à l'est. */
  // 6,8 m le long de la rue du Four : il tient dans son îlot (à 7,6 m, il débordait sur le trottoir)
  sport: { x: 12.4, z: 8.0, theta: Math.PI / 2, w: 6.8, d: 6.2 },
  /** Rue des Associations, façade au nord : la salle des fêtes où passe l'Ecran Vagabond. */
  cinema: { x: 9, z: -8, theta: Math.PI, w: 12, d: 7 },
  /** Rue des Associations, façade au nord : la maison des associations. */
  asso: { x: -12, z: -8.4, theta: Math.PI, w: 7.2, d: 6.2 },
} satisfies Record<string, Footprint>;

export type KeyName = keyof typeof KEYS;

/** Point du repère local d'un bâtiment, exprimé dans le monde. */
export function toWorld(k: Footprint, x: number, y: number, z: number): THREE.Vector3 {
  const c = Math.cos(k.theta), s = Math.sin(k.theta);
  return new THREE.Vector3(k.x + x * c + z * s, y, k.z - x * s + z * c);
}

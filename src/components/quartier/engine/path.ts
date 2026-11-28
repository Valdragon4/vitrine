import { Vector3 } from 'three';

/**
 * Trajet de la caméra : une suite de points de vue (p) et de points visés (l).
 * Les arrêts (STOPS) correspondent aux chapitres du texte ; entre deux arrêts,
 * la caméra passe par des points intermédiaires qui dessinent les virages.
 * Dans les rues, la caméra reste basse et vise loin : on voit la rue filer
 * jusqu'à l'horizon.
 */
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const STATIONS = [
  { p: V(128, 74, 146), l: V(-26, 0, 4) },        // 0  ouverture : la ville jusqu'aux collines
  { p: V(-92, 58, 86), l: V(0, 0, -4) },          // 1  vue d'ensemble
  { p: V(-26.4, 3.6, 15.4), l: V(40, 3.5, 16) },  // 2  entrée dans la rue du Four, au ras du trottoir
  { p: V(-10, 10.5, 19.2), l: V(-10, 1.2, 7.6) },  // 3  la boulangerie, toit soulevé
  { p: V(5, 3.6, 17.6), l: V(45, 3.6, 16) },      // 4  la rue du Four, vers l'est
  { p: V(16.8, 4.2, 14.6), l: V(20, 4.2, -12) },  // 5  virage à gauche
  { p: V(23.4, 10.5, 8.6), l: V(11.6, 1.2, 8.6) },// 6  la maison sport-santé
  { p: V(21.6, 3.6, -3), l: V(20, 3.6, -45) },    // 7  l'avenue, vers le nord
  { p: V(18.3, 4.2, -14.2), l: V(-25, 4.2, -16) },// 8  virage à gauche
  { p: V(-12, 10.5, -19.6), l: V(-12, 1.2, -7.6) }, // 9  l'association
  { p: V(-6, 4, -20), l: V(-12, -3, -25) },       // 10 au-dessus de la place, on plonge
  { p: V(-3, -4.3, -15.5), l: V(-12, -6.2, -27.5) }, // 11 la salle des machines
  { p: V(8, 36, -32), l: V(28, 0, -8) },          // 12 remontée
  { p: V(62, 24, 14), l: V(28, 7, -8) },          // 13 le chantier, la grue, l'horizon
];

/** Index de station pour chaque chapitre du texte. */
export const STOPS = [0, 1, 3, 6, 9, 11, 13];

/** Chapitre (en unités de chapitre) où chaque toit est soulevé. */
export const ROOF_STOP = { bakery: 2, sport: 3, asso: 4 } as const;

/** Chapitre du sous-sol : la terre y devient transparente. */
export const UNDERGROUND_STOP = 5;

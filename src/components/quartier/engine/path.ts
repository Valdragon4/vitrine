import * as THREE from 'three';
import { KEYS, toWorld } from './layout';
import type { Focus, Keys, Timers } from './keys';

/**
 * Trajet de la caméra. Chaque image clé porte une position (p), un point visé
 * (l) et l'instant où on l'atteint (`at`, en chapitres : 2,5 = la moitié du
 * chapitre 2). `hold` immobilise la caméra sur l'image clé pendant une partie
 * du défilement : c'est là qu'on lit le texte ou qu'on regarde un écran.
 *
 * `fov` élargit le champ dans les pièces ; `focus` (0 à 1) décale l'image pour
 * que l'objet regardé ne passe pas sous le texte (voir `index.ts`).
 *
 * Dans les rues, la caméra se tient sur les trottoirs ; quand elle traverse la
 * chaussée, elle passe au-dessus du toit des voitures (plus de 3 m).
 *
 * Les gros plans sont calculés depuis la position réelle des écrans
 * (`keys.focus`) : déplacer une tablette dans `keys.ts` déplace aussi la caméra.
 */
export interface Key { at: number; p: THREE.Vector3; l: THREE.Vector3; hold?: number; fov?: number; focus?: number; stop?: boolean }

/** Chapitres du texte (`story.ts`), dans l'ordre. */
export const CH = { open: 0, overview: 1, bakery: 2, sport: 3, cinema: 4, asso: 5, hosting: 6, plot: 7 } as const;

/** Déclencheurs des scènes : quand le défilement passe ce point, le chronomètre de la scène démarre. */
export const TRIGGERS: Record<keyof Timers, number> = { order: 2.3, coucou: 3.22, gym: 3.5, tv: 4.33, film: 4.56, sms: 5.24 };

/** Bandes de défilement où l'on est dans une pièce (lumière intérieure) ; `DARK` = salle obscure. */
export const INSIDE = {
  bakery: [2.08, 2.18, 2.66, 2.76],
  sport: [3.48, 3.56, 3.74, 3.82],
  cinema: [4.18, 4.26, 4.80, 4.88],
  asso: [5.12, 5.2, 5.72, 5.8],
} as const;
export const DARK = [4.48, 4.58, 4.76, 4.84] as const;
/** Sous la place : la terre devient transparente. */
export const UNDERGROUND = [5.8, 6.0, 6.5, 6.72] as const;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Gros plan sur un écran : on le regarde de face, assez près pour qu'il
 * occupe la part `fill` de la hauteur de l'image (un écran large, moins : il
 * doit tenir à côté du texte).
 */
function closeUp(f: Focus, at: number, hold: number, fov = 40, side = 0, fill = 0.55): Key {
  const dist = f.h / (fill * 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
  const p = f.pos.clone().addScaledVector(f.normal, dist).addScaledVector(f.side, side);
  p.y += dist * 0.08;
  return { at, p, l: f.pos.clone(), hold, fov, focus: 1 };
}

export function makePath(keys: Keys): Key[] {
  const B = KEYS.bakery, S = KEYS.sport, C = KEYS.cinema, A = KEYS.asso;
  const F = keys.focus;
  return [
    // ouverture et vue d'ensemble
    // ouverture : bas sur les toits, face au soleil, la ville à contre-jour jusqu'aux collines
    { at: 0, p: V(-104, 27, 34), l: V(20, 9, -4), hold: 0.3, fov: 36 },
    // vue d'ensemble : le quartier se décale à côté du texte (focus), les épingles s'y lisent
    { at: 1.0, p: V(-80, 52, 76), l: V(0, 0, -4), hold: 0.4, focus: 0.8 },
    // rue du Four : on descend au ras du trottoir, on entre dans la boulangerie
    { at: 1.72, p: V(-26.4, 3.6, 15.4), l: V(40, 3.5, 16) },
    { at: 1.9, p: V(-14, 2.4, 18.9), l: toWorld(B, 1.0, 1.8, 3.1) },
    { at: 2.04, p: toWorld(B, 2.0, 1.65, 4.6), l: toWorld(B, 1.8, 1.45, 0), stop: true },
    { at: 2.15, p: toWorld(B, 2.0, 1.6, 2.7), l: toWorld(B, 0.8, 1.25, 0.2), fov: 50 },
    closeUp(F.tablet, 2.26, 0.34, 40),
    { at: 2.7, p: toWorld(B, 1.9, 1.6, 2.4), l: toWorld(B, 2.1, 1.6, 7), fov: 50 },
    { at: 2.8, p: toWorld(B, 2.0, 2.2, 4.7), l: V(20, 2.6, 15.5) },
    // avenue des Sports : un passant reçoit son coucou, puis la salle entière
    { at: 2.96, p: V(5, 3.6, 16.0), l: V(45, 3.4, 16) },
    { at: 3.08, p: V(16.6, 3.2, 13.4), l: V(17.5, 2.4, -6) },
    { at: 3.18, p: V(16.6, 2.0, 12.2), l: V(16.3, 1.3, 7.6) },
    closeUp(F.passer, 3.29, 0.16, 40, -0.12, 0.62),
    { at: 3.47, p: V(16.9, 1.75, toWorld(S, 2.5, 0, 0).z), l: toWorld(S, 2.5, 1.3, -1), stop: true },
    { at: 3.57, p: toWorld(S, 2.5, 1.8, 1.7), l: toWorld(S, -0.6, 0.7, -0.9), hold: 0.13, fov: 54, focus: 0.6 },
    { at: 3.79, p: toWorld(S, 2.5, 1.75, 2.9), l: toWorld(S, 2.5, 1.8, 8) },
    { at: 3.9, p: V(16.8, 3.2, 4.0), l: V(18, 3, -18) },
    // rue des Associations, salle des fêtes : le site sur la télé du hall, puis la séance
    { at: 4.02, p: V(16.8, 3.6, -10.5), l: V(14, 3, -20) },
    { at: 4.09, p: V(16.0, 2.6, -12.4), l: V(0, 2.4, -13) },
    // la salle des fêtes vue du trottoir d'en face : la façade, la bannière, la marquise
    { at: 4.13, p: toWorld(C, 0.4, 2.4, 11.3), l: toWorld(C, 0.4, 3.2, 0), stop: true, fov: 50 },
    { at: 4.17, p: toWorld(C, -4.2, 1.85, 4.6), l: toWorld(C, -4.2, 1.6, 0), stop: true },
    { at: 4.25, p: toWorld(C, -4.0, 1.7, 2.6), l: toWorld(C, -5.2, 1.8, -0.4), fov: 50 },
    closeUp(F.tv, 4.33, 0.13, 42, 0, 0.36),
    { at: 4.52, p: toWorld(C, -2.9, 1.75, 0.15), l: toWorld(C, 2, 1.9, -0.2), fov: 52 },
    { at: 4.57, p: toWorld(C, -1.5, 1.95, 0), l: toWorld(C, 3, 2.2, -0.4), fov: 54 },
    { at: 4.63, p: toWorld(C, -0.9, 2.45, -1.5), l: toWorld(C, 5.7, 2.3, 0.3), hold: 0.13, fov: 54, focus: 0.5 },
    { at: 4.82, p: toWorld(C, -0.95, 1.75, 2.4), l: toWorld(C, -0.95, 1.6, 8), fov: 50 },
    { at: 4.9, p: toWorld(C, -0.95, 2.1, 4.5), l: V(-20, 2, -12.5) },
    // maison des associations : un SMS part vers les adhérents
    { at: 5.02, p: V(1.5, 2.4, -12.5), l: toWorld(A, 0, 1.6, 3.1) },
    { at: 5.1, p: toWorld(A, 0, 1.7, 4.4), l: toWorld(A, 0, 1.4, 0), stop: true },
    { at: 5.17, p: toWorld(A, 0, 1.6, 2.7), l: toWorld(A, -0.6, 1.2, -0.7), fov: 50 },
    // Akhilleus, à l'ordinateur de la grande table
    closeUp(F.akh, 5.24, 0.15, 40, 0, 0.55),
    // ALHPI, au bureau contre le mur : le portable, puis le téléphone, sur la même conversation
    closeUp(F.alhpi, 5.46, 0.09, 40, 0, 0.55),
    closeUp(F.alhpiPhone, 5.61, 0.07, 40, 0, 0.6),
    { at: 5.74, p: toWorld(A, 0, 1.6, 2.4), l: toWorld(A, 0, 1.6, 7), fov: 50 },
    { at: 5.82, p: toWorld(A, 0, 3.8, 6.9), l: V(-12, 0, -25) },
    // sous la place, puis le chantier
    { at: 5.94, p: V(-6, 4, -20), l: V(-12, -3, -25) },
    { at: 6.1, p: V(-3, -4.3, -15.5), l: V(-12, -6.2, -27.5), hold: 0.38 },
    // on remonte au-dessus de la place : la ville allumée, le ciel ; puis on la longe jusqu'au chantier
    { at: 6.72, p: V(-6, 22, -55), l: V(-6, 10, 6), hold: 0.1, fov: 46, focus: 0.35 },
    { at: 6.93, p: V(40, 24, -36), l: V(22, 5, -4) },
    { at: 7.0, p: V(56, 19, 12), l: V(28, 5, -8), hold: 0.18, focus: 0.7 },
    // on recule : tout le quartier allumé, la parcelle vide au premier plan
    { at: 7.56, p: V(92, 38, 44), l: V(2, 15, -8), hold: 1, focus: 0.75, fov: 42 },
  ];
}

/** Rampe 0 → 1 → 0 sur [a, b, c, d] : monte de a à b, reste à 1 jusqu'à c, redescend jusqu'à d. */
export function band(s: number, [a, b, c, d]: readonly number[]): number {
  if (s <= a || s >= d) return 0;
  if (s < b) { const t = (s - a) / (b - a); return t * t * (3 - 2 * t); }
  if (s <= c) return 1;
  const t = (d - s) / (d - c); return t * t * (3 - 2 * t);
}

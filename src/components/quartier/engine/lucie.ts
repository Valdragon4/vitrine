import * as THREE from 'three';

/**
 * Le chemin de Lucie. Elle marche devant la caméra d'un lieu à l'autre : c'est
 * elle qu'on suit. Sa position dépend de la lecture (`s`, en chapitres), pas du
 * temps : remonter la page la fait revenir sur ses pas. Entre deux tronçons,
 * elle est dans un bâtiment ou hors champ.
 *
 * Elle marche sur les trottoirs intérieurs, que les passants laissent libres.
 */
interface Leg { from: number; to: number; pts: [number, number][]; stay?: boolean }

const LEGS: Leg[] = [
  // rue du Four : elle écrit sa commande en marchant, ralentit devant la boulangerie
  { from: 1.5, to: 2.0, pts: [[-19.6, 12.35], [-11.6, 12.35]], stay: true },
  // vers l'avenue ; elle tourne au coin et s'arrête : son téléphone vient de sonner
  { from: 2.6, to: 3.16, pts: [[-5.4, 12.35], [14.9, 12.35], [16.0, 11.9], [16.3, 10.8], [16.3, 7.4]], stay: true },
  // la salle des fêtes : elle remonte l'avenue et entre par la porte du foyer
  { from: 3.8, to: 4.19, pts: [[16.3, 1.2], [16.3, -11.2], [15.7, -12.2], [13.6, -12.5], [13.2, -12.0], [13.2, -10.6]] },
  // après la séance, de nuit : vers la place, puis chez elle
  { from: 4.84, to: 5.06, pts: [[6.5, -12.4], [-20, -12.4]] },
];

const PATHS = LEGS.map((l) => {
  const c = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < l.pts.length - 1; i++) c.add(new THREE.LineCurve3(new THREE.Vector3(l.pts[i][0], 0, l.pts[i][1]), new THREE.Vector3(l.pts[i + 1][0], 0, l.pts[i + 1][1])));
  return { ...l, c, len: c.getLength() };
});

export interface Step { visible: boolean; moving: boolean; x: number; z: number; yaw: number; dist: number; left: number }
const pos = new THREE.Vector3(), ahead = new THREE.Vector3();
const out: Step = { visible: false, moving: false, x: -19.6, z: 12.35, yaw: 0, dist: 0, left: 0 };

export function lucieAt(s: number): Step {
  let k = -1;
  PATHS.forEach((p, i) => { if (s >= p.from) k = i; });
  if (k < 0) { out.visible = false; return out; }
  const p = PATHS[k], next = PATHS[k + 1];
  const raw = (s - p.from) / (p.to - p.from), t = THREE.MathUtils.clamp(raw, 0, 1);
  // départ franc, arrivée en douceur quand elle s'arrête en chemin
  const e = p.stay ? 1 - (1 - t) * (1 - t) * (1 + t * 0.4) : t;
  p.c.getPointAt(Math.min(1, e), pos);
  p.c.getPointAt(Math.min(1, e + 0.6 / p.len), ahead);
  out.visible = raw <= 1 || (!!p.stay && s < (next ? next.from : 99) - 0.02);
  out.moving = raw < 0.985;
  out.dist = e * p.len; out.left = p.stay ? (1 - e) * p.len : 9; out.x = pos.x; out.z = pos.z;
  if (ahead.distanceToSquared(pos) > 1e-3) out.yaw = Math.atan2(ahead.x - pos.x, ahead.z - pos.z);
  else { const n = p.pts.length, a = p.pts[n - 2], b = p.pts[n - 1]; out.yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); }
  return out;
}

import * as THREE from 'three';

/**
 * Voie de circulation : un tour de rectangle dont les virages sont de vrais virages de voiture.
 *
 * Le rayon ne change pas d'un coup : la courbure monte, tient, redescend (`ramp` mètres de chaque
 * côté), comme lorsqu'on tourne le volant. La voie est rangée dans une table tous les 10 cm
 * (position, cap, courbure, vitesse permise) : une voiture la lit sans calcul de spline.
 *
 * C'est l'essieu ARRIÈRE qui suit la voie. Il ne peut avancer que dans l'axe de la voiture : la
 * caisse est donc orientée par la tangente en ce point, l'essieu avant s'en déduit, et l'angle des
 * roues aussi (`steer`). Aucune roue ne dérape, par construction. Le nez balaie plus large que
 * l'arrière ; les rayons ci-dessous en tiennent compte (vérifiés : ni trottoir mordu, ni voiture
 * d'en face touchée, pour les quatre modèles).
 */
export interface Turn { radius: number; ramp: number }
/** Voie intérieure (au ras des îlots) et voie extérieure ; `off` : distance à l'axe de la rue. */
export const LANES = { inner: { off: 1.55, radius: 5.5, ramp: 2.6 }, outer: { off: 1.35, radius: 7, ramp: 3 } };
/** Arrondi des trottoirs aux angles des îlots, depuis leur bordure. */
export const KERB_RADIUS = 3.2;

const STEP = 0.1;
/** Accélération latérale et freinage qu'un conducteur tranquille s'autorise, en m/s². */
const LATERAL = 2.1, BRAKE = 1.7;

export class Track {
  readonly len: number;
  /** Début et fin de chaque virage, en mètres dans le sens de la marche ; même ordre d'angles pour toutes les voies. */
  readonly turns: [number, number][] = [];
  private readonly n: number;
  private readonly x: Float32Array; private readonly z: Float32Array;
  private readonly tx: Float32Array; private readonly tz: Float32Array;
  private readonly k: Float32Array; private readonly v: Float32Array;

  constructor(x0: number, z0: number, x1: number, z1: number, turn: Turn, readonly dir: 1 | -1) {
    const { radius, ramp } = turn, hold = (Math.PI / 2) * radius - ramp, L = hold + 2 * ramp;
    // courbure du virage le long de la route, puis son emprise (la même sur les deux côtés)
    const curv = (s: number) => { const f = Math.min(1, Math.max(0, Math.min(s, L - s) / ramp)); return (f * f * (3 - 2 * f)) / radius; };
    let ext = 0;
    { let a = 0; const m = 2000, h = L / m; for (let i = 0; i < m; i++) { const am = a + (curv((i + 0.5) * h) * h) / 2; ext += Math.cos(am) * h; a += curv((i + 0.5) * h) * h; } }
    const W = x1 - x0, D = z1 - z0, sides = [W - 2 * ext, D - 2 * ext, W - 2 * ext, D - 2 * ext];
    const total = sides.reduce((p, q) => p + q, 0) + 4 * L;
    this.len = total; this.n = Math.round(total / STEP);
    { let s = 0; for (const side of sides) { s += side; this.turns.push(dir > 0 ? [s, s + L] : [total - s - L, total - s]); s += L; } }
    const n = this.n, h = total / n, sub = 8;
    const arr = () => new Float32Array(n);
    this.x = arr(); this.z = arr(); this.tx = arr(); this.tz = arr(); this.k = arr(); this.v = arr();
    const kAt = (s: number) => { for (const side of sides) { if (s < side) return 0; s -= side; if (s < L) return curv(s); s -= L; } return 0; };
    let px = x0 + ext, pz = z0, a = 0;
    for (let i = 0; i < n; i++) {
      this.x[i] = px; this.z[i] = pz; this.tx[i] = Math.cos(a) * dir; this.tz[i] = Math.sin(a) * dir; this.k[i] = kAt(i * h) * dir;
      for (let j = 0; j < sub; j++) { const dk = (kAt((i + (j + 0.5) / sub) * h) * h) / sub; px += Math.cos(a + dk / 2) * (h / sub); pz += Math.sin(a + dk / 2) * (h / sub); a += dk; }
    }
    // vitesse permise : celle du virage, et celle qui laisse encore le temps de freiner avant lui
    for (let i = 0; i < n; i++) this.v[i] = Math.min(20, Math.sqrt(LATERAL / Math.max(1e-4, Math.abs(this.k[i]))));
    for (let i = 0; i < 2 * n; i++) { const c = dir > 0 ? (2 * n - 1 - i) % n : i % n, next = (c + dir + n) % n; this.v[c] = Math.min(this.v[c], Math.sqrt(this.v[next] ** 2 + 2 * BRAKE * h)); }
  }

  /** Point à `d` mètres du départ dans le sens de la marche ; rend la courbure (signée, positive vers la droite). */
  at(d: number, pos: THREE.Vector3, tan?: THREE.Vector3): number {
    const u = this.cell(d), i = Math.floor(u) % this.n, j = (i + 1) % this.n, f = u - Math.floor(u), g = 1 - f;
    pos.set(this.x[i] * g + this.x[j] * f, 0, this.z[i] * g + this.z[j] * f);
    if (tan) tan.set(this.tx[i] * g + this.tx[j] * f, 0, this.tz[i] * g + this.tz[j] * f).normalize();
    return this.k[i] * g + this.k[j] * f;
  }
  speed(d: number): number { return this.v[Math.floor(this.cell(d)) % this.n]; }
  private cell(d: number): number {
    const a = this.dir > 0 ? d : this.len - d;
    return ((((a / this.len) % 1) + 1) % 1) * this.n;
  }
}

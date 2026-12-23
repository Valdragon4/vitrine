import * as THREE from 'three';
import { LANES, Track } from './route';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Rnd } from './textures';
import { parts, type Part } from './props';
import { cycleLength, makeBody, walkPose, type Body, type Pose } from './people';

/**
 * Silhouettes des voitures modélisées (tools/quartier/voitures.py) : longueur,
 * largeur, empattement, rayon de roue. Chaque voiture tient ses distances
 * selon SA longueur.
 */
export const CAR_TYPES = [
  { name: 'citadine', L: 3.95, W: 1.72, wb: 2.5, r: 0.3 },
  { name: 'berline', L: 4.62, W: 1.8, wb: 2.76, r: 0.32 },
  { name: 'break', L: 4.72, W: 1.8, wb: 2.76, r: 0.32 },
  { name: 'utilitaire', L: 4.3, W: 1.83, wb: 2.7, r: 0.32 },
] as const;

/**
 * Ce qui bouge : circulation, passants, oiseaux, fumée du fournil, nuages.
 * Tout avance avec `update(time, dt)` ; rien ne dépend du défilement.
 *
 * Circulation : les voitures font le tour du quartier, à droite de la chaussée,
 * une voie par sens. Sur sa voie, chaque voiture règle sa vitesse sur la distance
 * qui la sépare de celle qui la précède. Les virages (route.ts) sont ceux d'une
 * vraie voiture ; on ralentit avant, et deux voitures ne se croisent pas dans un
 * angle (`yieldAt`). Vérifié en simulation : ni contact, ni blocage, ni trottoir
 * mordu. Les traverses ont leurs voitures garées le long du trottoir.
 *
 * Essayé puis écarté : des boucles par les traverses, avec réservation des
 * carrefours. Les insertions après un virage se détectaient trop tard, et le
 * bus (11 m) ne tenait pas entre deux carrefours rapprochés : interblocages.
 *
 * Voitures et passants sont instanciés : quelques appels de dessin pour tous.
 */

const X0 = -24, X1 = 20, Z0 = -16, Z1 = 16, XM = -2, ZM = 0;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Boucle autour du rectangle [x0, x1] × [z0, z1], arrondie aux virages, décalée de `o` vers l'extérieur. */
function loop(x0: number, z0: number, x1: number, z1: number, o: number, r: number): THREE.CatmullRomCurve3 {
  const out: THREE.Vector3[] = [];
  // quarts de cercle échantillonnés, et des points de part et d'autre : la courbe ne déborde pas de l'arrondi
  const C = [[x1 + o - r, z0 - o + r], [x1 + o - r, z1 + o - r], [x0 - o + r, z1 + o - r], [x0 - o + r, z0 - o + r]];
  C.forEach(([cx, cz], k) => {
    const at = (a: number, along: number) => out.push(V(cx + r * Math.cos(a) - along * Math.sin(a), 0, cz + r * Math.sin(a) + along * Math.cos(a)));
    const a0 = ((k - 1) * Math.PI) / 2;
    at(a0, -2); at(a0, -0.4);
    for (let i = 0; i <= 6; i++) at(a0 + (i / 6) * (Math.PI / 2), 0);
    at(a0 + Math.PI / 2, 0.4); at(a0 + Math.PI / 2, 2);
  });
  return new THREE.CatmullRomCurve3(out, true, 'centripetal');
}

interface Route { c: THREE.CatmullRomCurve3; len: number; dir: 1 | -1 }

/**
 * Trottoirs extérieurs du tour du quartier : deux voies, une par sens de
 * marche, pour que les passants qui se croisent ne se traversent pas. Le
 * trottoir va de 3 à 4,5 m de l'axe de la rue ; `city.ts` s'en sert aussi pour
 * ne poser aucun lampadaire ni borne sur le chemin des passants.
 *
 * Les trottoirs intérieurs, devant les bâtiments qu'on visite, restent aux
 * personnages des scènes (le passant du Coucou, qui s'arrête sur sa
 * notification) : aucun marcheur ne les traverse ni ne frôle leurs vitrines.
 */
export function walkways(): Route[] {
  // angles serrés : le trottoir extérieur tourne à angle droit, un arrondi plus large passerait sur la chaussée
  const lane = (o: number, dir: 1 | -1, r: number): Route => { const c = loop(X0, Z0, X1, Z1, o, r); return { c, len: c.getLength(), dir }; };
  return [lane(3.32, 1, 0.4), lane(4.14, -1, 1.2)];
}
interface Vehicle { id: number; r: Track; d: number; v: number; v0: number; half: number; pos: THREE.Vector3; head: THREE.Vector3; spin: number; steer: number; pitch: number; roll: number; lean: number; type: number }

export function buildLife(scene: THREE.Scene, rnd: Rnd, cloudTex: THREE.Texture, chimney: THREE.Object3D, quality: 'high' | 'low') {
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
  const high = quality === 'high';

  // ---------------------------------------------------------------- itinéraires (on roule à droite)
  // Le sens +1 prend la voie intérieure, le sens -1 l'extérieure (virages : route.ts).
  const lane = (l: { off: number; radius: number; ramp: number }, side: 1 | -1, dir: 1 | -1) => new Track(X0 - side * l.off, Z0 - side * l.off, X1 + side * l.off, Z1 + side * l.off, l, dir);
  const lanes = [lane(LANES.inner, -1, 1), lane(LANES.outer, 1, -1)];
  const perLane = high ? 5 : 3;
  const vehicles: Vehicle[] = [];
  let id = 0;
  lanes.forEach((r) => {
    for (let i = 0; i < perLane; i++) {
      const type = [0, 1, 0, 2, 1, 3][id % 6];
      vehicles.push({ id: id++, r, d: (i / perLane) * r.len + rnd() * 4, v: 0, v0: 5.2 + rnd() * 1.6, half: CAR_TYPES[type].L / 2, pos: V(0, 0, 0), head: V(0, 0, 1), spin: 0, steer: 0, pitch: 0, roll: 0, lean: 0, type });
    }
  });
  // voitures garées sur les traverses (x, z, cap), du côté droit de leur sens
  const parked: [number, number, number][] = [[-14, 2.1, Math.PI / 2], [-8.5, 2.1, Math.PI / 2], [8, -2.1, -Math.PI / 2], [-4.1, -9, 0], [0.1, 8.5, Math.PI]];
  const parkedTypes = [2, 0, 3, 1, 0];
  const nCars = vehicles.length + parked.length;
  const paints = ['#d6d5d0', '#7c8185', '#1d2023', '#a9adb0', '#c4c5c4', '#23314a', '#4c5257', '#7a1f1d', '#2b2d30', '#8f959a', '#5b6b78'].map((c) => new THREE.Color(c));
  const W = 1.78, H = 0.72, L = 4.1;
  const paint = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.4, metalness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.15, envMapIntensity: 0.8 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#1a2228', roughness: 0.1, metalness: 0.1, clearcoat: 0.6, envMapIntensity: 0.7 });
  const tyre = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.3, metalness: 0.9 });
  const headM = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#fff2c0', emissiveIntensity: 0.8 });
  const tailM = new THREE.MeshStandardMaterial({ color: '#9a1f1f', emissive: '#c0392b', emissiveIntensity: 0.6 });
  const wheelG = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 20); wheelG.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(0.2, 0.2, 0.24, 12); rimG.rotateZ(Math.PI / 2);
  const lampG = new THREE.BoxGeometry(0.32, 0.12, 0.04);
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, cast: boolean) => {
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false;
    scene.add(im);
    return im;
  };
  const C = {
    body: part(new RoundedBoxGeometry(W, H, L, 3, 0.22), paint, nCars, true),
    cabin: part(new RoundedBoxGeometry(W * 0.86, 0.62, L * 0.52, 3, 0.2), glass, nCars, true),
    roof: part(new RoundedBoxGeometry(W * 0.84, 0.08, L * 0.42, 2, 0.04), paint, nCars, false),
    tyre: part(wheelG, tyre, nCars * 4, false),
    rim: part(rimG, rim, nCars * 4, false),
    head: part(lampG, headM, nCars * 2, false),
    tail: part(lampG, tailM, nCars * 2, false),
  };
  const carColors: THREE.Color[] = [];
  for (let i = 0; i < nCars; i++) { const c = pick(paints); carColors.push(c); C.body.setColorAt(i, c); C.roof.setColorAt(i, c); }
  const local = {
    body: new THREE.Matrix4().makeTranslation(0, 0.32 + H / 2, 0),
    cabin: new THREE.Matrix4().makeTranslation(0, 1.28, -0.15),
    roof: new THREE.Matrix4().makeTranslation(0, 1.6, -0.2),
    wheels: [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => V(a * (W / 2 - 0.08), 0.32, b * L * 0.32)),
    heads: [-1, 1].map((s) => new THREE.Matrix4().makeTranslation(s * W * 0.32, 0.72, L / 2 + 0.01)),
    tails: [-1, 1].map((s) => new THREE.Matrix4().makeTranslation(s * W * 0.32, 0.76, -L / 2 - 0.01)),
  };

  const probe = V(0, 0, 0);
  const UP = V(0, 1, 0);
  // L'essieu arrière suit la voie, la caisse est dans son axe, l'avant et le braquage s'en déduisent.
  const place = (o: Vehicle) => {
    const wb = CAR_TYPES[o.type].wb, k = o.r.at(o.d - wb / 2, o.pos, o.head);
    o.pos.addScaledVector(o.head, wb / 2);
    o.steer = -Math.atan(wb * k);
    // la caisse penche vers l'extérieur du virage
    o.lean = o.v * o.v * k * 0.011;
  };
  /** Ce qui se trouve sur la chaussée (Lucie qui traverse, la caméra) : on s'arrête avant, comme pour un piéton. */
  let blockers: { x: number; z: number }[] = [];
  const blocked = (i: Vehicle): number => {
    let gap = Infinity;
    for (const b of blockers) {
      if ((b.x - i.pos.x) ** 2 + (b.z - i.pos.z) ** 2 > 324) continue;
      for (let a = i.half + 0.4; a < i.half + 13; a += 0.9) {
        i.r.at(i.d + a, probe);
        if ((b.x - probe.x) ** 2 + (b.z - probe.z) ** 2 < 1.5) { gap = Math.min(gap, a - i.half - 0.9); break; }
      }
    }
    return gap;
  };
  /**
   * Aux angles, une voiture qui tourne balaie large : deux voitures ne s'y croisent pas. Chaque angle
   * se réserve : on y entre si personne ne le tient dans l'autre sens, et s'il reste assez de place
   * jusqu'à l'angle suivant pour en ressortir (sans quoi deux files se bloqueraient l'une l'autre).
   * Rend la distance jusqu'au point d'arrêt, avant le passage piéton.
   */
  const held = [0, 1, 2, 3].map(() => new Set<Vehicle>());
  const cornerStop = (i: Vehicle): number => {
    const L = i.r.len;
    const past = (k: number) => (((i.d + i.half - (i.r.turns[k][0] - 1.3)) % L) + L) % L; // avancée du nez depuis la ligne d'arrêt
    // d'abord rendre l'angle qu'on a quitté, même si l'on attend déjà au suivant
    for (let k = 0; k < 4; k++) if (held[k].has(i) && past(k) > i.r.turns[k][1] - i.r.turns[k][0] + 2 * i.half + 1 && L - past(k) > 14) held[k].delete(i);
    for (let k = 0; k < 4; k++) {
      if (held[k].has(i)) continue;
      const [a, b] = i.r.turns[k], into = past(k);
      const to = L - into;
      if (to > 14 || to > (i.v * i.v) / 4 + 1.5) { if (to < 14) return to; continue; }
      const span = Math.min(...i.r.turns.map(([n]) => (((n - b) % L) + L) % L)); // jusqu'à l'angle suivant
      let room = span - 2 * i.half - 1.5, free = true;
      for (const j of vehicles) if (j !== i && j.r === i.r && (((j.d - a) % L) + L) % L < b - a + span) room -= 2 * j.half + 1.5;
      for (const j of held[k]) if (j.r !== i.r) free = false;
      if (!free || room < 0) return to;
      held[k].add(i);
    }
    return Infinity;
  };
  function drive(dt: number) {
    for (const o of vehicles) place(o);
    for (const i of vehicles) {
      let gap = Infinity;
      for (const j of vehicles) {
        if (j === i || j.r !== i.r) continue;
        const ds = (((j.d - i.d) % i.r.len) + i.r.len) % i.r.len;
        gap = Math.min(gap, ds - i.half - j.half);
      }
      gap = Math.min(gap, blocked(i), cornerStop(i) + 1.1);
      // vitesse qui permet encore de s'arrêter avant la voiture de devant
      const room = Math.max(0, gap - 1.2), safe = Math.sqrt(2 * 6 * room);
      // d'ordinaire on freine bien plus doucement
      const want = Math.min(i.v0, i.r.speed(i.d), Math.sqrt(2 * 2.4 * room));
      i.v += THREE.MathUtils.clamp(want - i.v, -9 * dt, 2.2 * dt);
      const was = i.v;
      if (i.v > safe) i.v = safe;
      // la caisse plonge au freinage, se cabre à l'accélération
      const acc = THREE.MathUtils.clamp(want - was, -4, 2.2);
      i.roll += (i.lean - i.roll) * Math.min(1, dt * 5);
      i.pitch += (acc * 0.0035 - i.pitch) * Math.min(1, dt * 4);
    }
    for (const o of vehicles) { o.d = (o.d + o.v * dt) % o.r.len; o.spin += (o.v * dt) / CAR_TYPES[o.type].r; }
  }
  // On fait rouler la ville une vingtaine de secondes avant la première image :
  // les véhicules ont trouvé leurs distances quand on arrive.
  for (let k = 0; k < 400; k++) drive(0.05);

  const M = new THREE.Matrix4(), P = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = V(1, 1, 1), R = new THREE.Matrix4();
  const parkedPos = V(0, 0, 0);
  // voitures modélisées (une fois chargées) : un jeu d'instances par silhouette et par pièce
  let models: null | { byType: { part: Part; im: THREE.InstancedMesh }[][]; wheels: { part: Part; im: THREE.InstancedMesh }[]; slot: number[] } = null;
  const FIX = new THREE.Matrix4().makeRotationY(-Math.PI / 2); // modèles : avant vers +x ; moteur : vers +z
  const FLIP = new THREE.Matrix4().makeRotationY(Math.PI), SPIN = new THREE.Matrix4(), WP = new THREE.Matrix4(), WQ = new THREE.Matrix4();
  // phares : éteints ou en veilleuse le jour, allumés le soir ; leur lumière se pose sur la chaussée
  const optics: THREE.MeshStandardMaterial[] = [];
  const beamTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    if (g) for (const x of [21, 43]) { const r = g.createRadialGradient(x, 100, 2, x, 74, 60); r.addColorStop(0, 'rgba(255,255,255,.75)'); r.addColorStop(0.5, 'rgba(255,255,255,.22)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 128); }
    return new THREE.CanvasTexture(c);
  })();
  const beamM = new THREE.MeshBasicMaterial({ map: beamTex, color: '#ffdca8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 });
  const beams = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.4, 9).rotateX(-Math.PI / 2).rotateY(Math.PI), beamM, vehicles.length);
  beams.frustumCulled = false; beams.renderOrder = 2; scene.add(beams);
  const setLights = (k: number) => {
    optics.forEach((m) => { m.emissiveIntensity = m.name === 'phare' ? 0.25 + k * 3.2 : 0.12 + k * 1.3; });
    beamM.opacity = 0.17 * Math.max(0, (k - 0.3) / 0.7); beams.visible = k > 0.32;
  };
  function drawVehicles() {
    const n = vehicles.length;
    beams.instanceMatrix.needsUpdate = true;
    [...vehicles, ...parked].forEach((o, i) => {
      if (i < n) { const v = o as Vehicle; place(v); Q.setFromAxisAngle(UP, Math.atan2(v.head.x, v.head.z)); M.compose(v.pos.setY(0.1), Q, S1); }
      else { const [x, z, h] = o as [number, number, number]; Q.setFromAxisAngle(UP, h); M.compose(parkedPos.set(x, 0.1, z), Q, S1); }
      if (i < n) beams.setMatrixAt(i, P.makeTranslation(0, 0.02, CAR_TYPES[(o as Vehicle).type].L / 2 + 4.1).premultiply(M));
      const spin = i < n ? (o as Vehicle).spin : 0;
      if (models) {
        const type = i < n ? (o as Vehicle).type : parkedTypes[i - n];
        const t = CAR_TYPES[type], slot = models.slot[i];
        WQ.copy(M); if (i < n) WQ.multiply(P.makeRotationX(-(o as Vehicle).pitch)).multiply(P.makeRotationZ(-(o as Vehicle).roll)); WQ.multiply(FIX);
        for (const { part, im } of models.byType[type]) im.setMatrixAt(slot, P.multiplyMatrices(WQ, part.local));
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz], k) => {
          WP.makeTranslation(sx * (t.W / 2 - 0.115), t.r, sz * t.wb / 2).premultiply(M);
          if (sz > 0 && i < n) WP.multiply(P.makeRotationY((o as Vehicle).steer));
          // la roue de l'autre côté est retournée : elle tourne en sens inverse dans son repère
          SPIN.makeRotationZ(sx < 0 ? spin : -spin);
          if (sx < 0) WP.multiply(FLIP);
          WP.multiply(FIX).multiply(SPIN).multiply(P.makeScale(t.r / 0.312, t.r / 0.312, 1));
          for (const { part, im } of models!.wheels) im.setMatrixAt(i * 4 + k, P.multiplyMatrices(WP, part.local));
        });
        return;
      }
      C.body.setMatrixAt(i, P.multiplyMatrices(M, local.body));
      C.cabin.setMatrixAt(i, P.multiplyMatrices(M, local.cabin));
      C.roof.setMatrixAt(i, P.multiplyMatrices(M, local.roof));
      R.makeRotationX(spin);
      local.wheels.forEach((w, k) => {
        P.makeTranslation(w.x, w.y, w.z).multiply(R).premultiply(M);
        C.tyre.setMatrixAt(i * 4 + k, P); C.rim.setMatrixAt(i * 4 + k, P);
      });
      local.heads.forEach((h, k) => C.head.setMatrixAt(i * 2 + k, P.multiplyMatrices(M, h)));
      local.tails.forEach((h, k) => C.tail.setMatrixAt(i * 2 + k, P.multiplyMatrices(M, h)));
    });
    if (models) {
      models.byType.flat().concat(models.wheels).forEach(({ im }) => { im.instanceMatrix.needsUpdate = true; });
      return;
    }
    Object.values(C).forEach((im) => { im.instanceMatrix.needsUpdate = true; });
  }
  /**
   * Remplace les voitures simples par les modèles (glTF de tools/quartier/voitures.py). Les
   * instances vont dans `parent` (hors scène, le temps de compiler leurs shaders) ; le
   * remplacement n'a lieu qu'à l'appel de la fonction rendue.
   */
  function adoptCars(root: THREE.Object3D, parent: THREE.Object3D): () => void {
    const all = [...vehicles.map((v) => v.type), ...parkedTypes];
    const counts = CAR_TYPES.map((_, k) => all.filter((t) => t === k).length);
    const used = CAR_TYPES.map(() => 0);
    const slot = all.map((t) => used[t]++);
    const mk = (p: Part, count: number) => {
      const im = new THREE.InstancedMesh(p.geometry, p.material, count);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      parent.add(im);
      return { part: p, im };
    };
    const byType = CAR_TYPES.map((t, k) => parts(root, 'voiture_' + t.name).map((p) => {
      const e = mk(p, counts[k]);
      // peinture blanche dans le modèle : chaque voiture garde sa couleur
      if (p.material.name.startsWith('peinture')) all.forEach((tt, i) => { if (tt === k) e.im.setColorAt(slot[i], carColors[i]); });
      return e;
    }));
    const wheels = parts(root, 'roue').map((p) => mk(p, all.length * 4));
    if (!byType.every((l) => l.length) || !wheels.length) throw new Error('modèles de voitures incomplets');
    [...byType.flat(), ...wheels].forEach(({ part: p }) => { const m = p.material as THREE.MeshStandardMaterial; if (m.name === 'phare' || m.name === 'feu') optics.push(m); if (m.name === 'peinture') { m.metalness = 0.25; m.roughness = 0.45; (m as THREE.MeshPhysicalMaterial).clearcoatRoughness = 0.3; m.envMapIntensity = 0.9; } });
    return () => {
      models = { byType, wheels, slot };
      Object.values(C).forEach((im) => { im.visible = false; });
      drawVehicles();
    };
  }

  // ---------------------------------------------------------------- passants, instanciés
  const walks = walkways();
  const nPeds = high ? 28 : 14;
  const skinTones = ['#e8c6a6', '#c99a74', '#8d5f40', '#f0d2b8', '#a57250'].map((c) => new THREE.Color(c));
  const clothes = ['#2c3e50', '#7b3a35', '#2f5d50', '#d9d6cf', '#14306a', '#6b4a6b', '#c6a64a', '#3b3b40', '#9a1f1f'].map((c) => new THREE.Color(c));
  const trousersC = ['#1f2a38', '#3b3b40', '#5a4a3a', '#2c3e50'].map((c) => new THREE.Color(c));
  const legG = new THREE.CapsuleGeometry(0.075, 0.55, 3, 8); legG.translate(0, -0.33, 0);
  const pm = (c = '#ffffff', r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const PD = {
    torso: part(new THREE.CapsuleGeometry(0.17, 0.45, 4, 10), pm(), nPeds, true),
    head: part(new THREE.SphereGeometry(0.12, 14, 10), pm('#ffffff', 0.7), nPeds, true),
    leg: part(legG, pm(), nPeds * 2, true),
  };
  const peds = Array.from({ length: nPeds }, (_, i) => {
    PD.torso.setColorAt(i, pick(clothes)); PD.head.setColorAt(i, pick(skinTones));
    const tr = pick(trousersC); PD.leg.setColorAt(i * 2, tr); PD.leg.setColorAt(i * 2 + 1, tr);
    const r = walks[i % walks.length];
    // répartis sur tout le tour, à des allures proches : personne ne s'agglutine derrière un plus lent
    return { r, d: ((Math.floor(i / walks.length) + 0.15 + rnd() * 0.7) / Math.ceil(nPeds / walks.length)) * r.len, v: 0, v0: 1.18 + rnd() * 0.16, ph: rnd(), s: 0.92 + rnd() * 0.16, walk: 0 };
  });
  /** Comme les voitures : chacun règle son pas sur celui qui le précède, sur sa voie. */
  function walk(dt: number) {
    for (const i of peds) {
      let gap = Infinity;
      for (const j of peds) {
        if (j === i || j.r !== i.r) continue;
        gap = Math.min(gap, ((((j.d - i.d) % i.r.len) + i.r.len) % i.r.len) - 1.3);
      }
      const want = Math.min(i.v0, Math.max(0, gap * 1.5));
      i.v += THREE.MathUtils.clamp(want - i.v, -4 * dt, 1.5 * dt);
      if (gap < 0.05) i.v = 0;
    }
    for (const o of peds) { o.d = (o.d + o.v * dt) % o.r.len; o.walk += (o.v * dt) / cycleLength(o.v0, 1.7 * o.s); }
  }
  for (let k = 0; k < 300; k++) walk(0.05);
  const pPos = V(0, 0, 0), pTan = V(0, 0, 0), SC = V(1, 1, 1);
  const T = {
    torso: new THREE.Matrix4().makeTranslation(0, 1.12, 0),
    head: new THREE.Matrix4().makeTranslation(0, 1.58, 0),
  };
  /** Passants MakeHuman (people.ts), une fois chargés : remplacent les silhouettes instanciées. */
  let bodies: Body[] | null = null;
  const step: Pose = {};
  /**
   * Prépare un passant MakeHuman par marcheur (modèles en alternance), dans `parent` (hors scène, le
   * temps de compiler leurs shaders) ; l'échange a lieu à l'appel de la fonction rendue.
   */
  function adoptPeople(all: THREE.Object3D[], parent: THREE.Object3D): () => void {
    const templates = all.filter((t) => t.name !== 'passant_4'); // Lucie est unique
    const made = peds.map((_, i) => makeBody(templates[(i * 3 + Math.floor(i / templates.length)) % templates.length]));
    made.forEach((b) => parent.add(b.root));
    return () => {
      bodies = made;
      Object.values(PD).forEach((im) => { im.visible = false; });
      drawPeds(0, 0);
    };
  }
  function drawPeds(time: number, dt: number) {
    if (dt > 0) walk(dt);
    if (bodies) {
      peds.forEach((o, i) => {
        const a = o.r.dir > 0 ? o.d : o.r.len - o.d, u = (((a / o.r.len) % 1) + 1) % 1;
        o.r.c.getPointAt(u, pPos); o.r.c.getTangentAt(u, pTan);
        if (o.r.dir < 0) pTan.negate();
        const b = bodies![i];
        b.root.rotation.y = Math.atan2(pTan.x, pTan.z);
        b.root.scale.setScalar(o.s);
        const k = Math.min(1, o.v / 0.5), lift = walkPose(b, o.walk + o.ph, cycleLength(o.v0, 1.7 * o.s) / o.s, k, step);
        // léger balancement latéral vers la jambe d'appui
        const sway = Math.cos((o.walk + o.ph) * Math.PI * 2 - 1.9) * 0.018 * k;
        b.root.position.set(pPos.x + pTan.z * sway, 0.2 + lift * o.s, pPos.z - pTan.x * sway);
        b.pose(step);
      });
      return;
    }
    peds.forEach((o, i) => {
      const a = o.r.dir > 0 ? o.d : o.r.len - o.d, u = (((a / o.r.len) % 1) + 1) % 1;
      o.r.c.getPointAt(u, pPos); o.r.c.getTangentAt(u, pTan);
      if (o.r.dir < 0) pTan.negate();
      Q.setFromAxisAngle(UP, Math.atan2(pTan.x, pTan.z));
      pPos.y = 0.2 + Math.abs(Math.cos((o.walk + o.ph) * Math.PI * 2)) * 0.03 * Math.min(1, o.v);
      SC.setScalar(o.s);
      M.compose(pPos, Q, SC);
      PD.torso.setMatrixAt(i, P.multiplyMatrices(M, T.torso));
      PD.head.setMatrixAt(i, P.multiplyMatrices(M, T.head));
      const sw = Math.sin((o.walk + o.ph) * Math.PI * 2) * 0.45 * Math.min(1, o.v);
      [-0.09, 0.09].forEach((x, k) => {
        P.makeTranslation(x, 0.78, 0).multiply(R.makeRotationX(k ? -sw : sw)).premultiply(M);
        PD.leg.setMatrixAt(i * 2 + k, P);
      });
    });
    Object.values(PD).forEach((im) => { im.instanceMatrix.needsUpdate = true; });
  }

  // ---------------------------------------------------------------- oiseaux
  const birdM = new THREE.MeshStandardMaterial({ color: '#2a2d31', roughness: 0.8 });
  const birds = Array.from({ length: 11 }, () => {
    const g = new THREE.Group(); scene.add(g);
    const wingG = new THREE.BoxGeometry(0.45, 0.02, 0.16); wingG.translate(0.22, 0, 0);
    const wl = new THREE.Mesh(wingG, birdM); wl.rotation.y = Math.PI; g.add(wl);
    const wr = new THREE.Mesh(wingG, birdM); g.add(wr);
    g.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.18, 2, 6).rotateX(Math.PI / 2), birdM));
    return { g, wl, wr, r: 8 + rnd() * 10, h: 14 + rnd() * 6, ph: rnd() * 6, v: 0.22 + rnd() * 0.12 };
  });

  // ---------------------------------------------------------------- fumée
  const smokeG = new THREE.IcosahedronGeometry(0.35, 1);
  const smoke = Array.from({ length: 14 }, (_, i) => {
    const m = new THREE.Mesh(smokeG, new THREE.MeshStandardMaterial({ color: '#efece6', transparent: true, opacity: 0.4, roughness: 1, depthWrite: false }));
    scene.add(m);
    return { m, o: i / 14 };
  });

  // ---------------------------------------------------------------- nuages (panneaux face caméra)
  const clouds = Array.from({ length: high ? 16 : 8 }, () => {
    const mat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    const s = new THREE.Sprite(mat);
    const sc = 60 + rnd() * 80;
    s.scale.set(sc, sc * 0.45, 1);
    s.position.set((rnd() - 0.5) * 900, 110 + rnd() * 90, (rnd() - 0.5) * 900);
    scene.add(s);
    return { s, v: 1.5 + rnd() * 2 };
  });

  const chim = V(0, 0, 0);
  drawVehicles(); drawPeds(0, 0);
  function update(time: number, dt: number, onRoad: { x: number; z: number }[] = []) {
    blockers = onRoad;
    if (dt > 0) { drive(dt); drawVehicles(); drawPeds(time, dt); }
    for (const b of birds) {
      const a = time * b.v + b.ph;
      b.g.position.set(-12 + Math.cos(a) * b.r, b.h + Math.sin(a * 2) * 0.8, -16 + Math.sin(a) * b.r);
      b.g.rotation.y = -a;
      const f = Math.sin(time * 9 + b.ph) * 0.55;
      b.wl.rotation.z = -f; b.wr.rotation.z = f;
    }
    chimney.getWorldPosition(chim);
    for (const s of smoke) {
      const v = (time * 0.16 + s.o) % 1;
      s.m.position.set(chim.x + Math.sin(v * 6 + s.o * 9) * 0.5 + v * 2.2, chim.y + 1.3 + v * 7, chim.z + v * 1.2);
      s.m.scale.setScalar(0.6 + v * 3.2);
      (s.m.material as THREE.MeshStandardMaterial).opacity = 0.45 * (1 - v);
    }
    for (const c of clouds) { c.s.position.x += c.v * dt; if (c.s.position.x > 480) c.s.position.x = -480; }
  }
  /** Nuages : la couleur du ciel les teinte, la nuit les efface. */
  const tintClouds = (c: THREE.Color, opacity: number) => { for (const k of clouds) { k.s.material.color.copy(c); k.s.material.opacity = opacity; } };
  return { vehicles, update, adoptCars, adoptPeople, tintClouds, setLights };
}

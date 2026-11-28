import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Rnd } from './textures';

/**
 * Ce qui bouge : circulation, passants, oiseaux, fumée du fournil, nuages.
 * Tout avance avec `update(time, dt)` ; rien ne dépend du défilement.
 */

const X0 = -24, X1 = 20, Z0 = -16, Z1 = 16;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Boucle de rues arrondie aux virages, décalée de `o` vers l'extérieur. */
function loop(o: number): THREE.CatmullRomCurve3 {
  const r = 3.4, a = [X0 - o, Z0 - o], b = [X1 + o, Z1 + o];
  const P = [[a[0] + r, a[1]], [b[0] - r, a[1]], [b[0], a[1] + r], [b[0], b[1] - r], [b[0] - r, b[1]], [a[0] + r, b[1]], [a[0], b[1] - r], [a[0], a[1] + r]].map((p) => V(p[0], 0, p[1]));
  const out: THREE.Vector3[] = [];
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    out.push(p);
    if (i % 2 === 0) { out.push(p.clone().lerp(q, 0.33)); out.push(p.clone().lerp(q, 0.66)); }
  });
  return new THREE.CatmullRomCurve3(out, true, 'centripetal');
}

interface Mover { g: THREE.Object3D; c: THREE.Curve<THREE.Vector3>; u: number; v: number; dir: number; ph?: number; legs?: THREE.Object3D[]; wheels?: THREE.Object3D[] }

export function buildLife(scene: THREE.Scene, rnd: Rnd, cloudTex: THREE.Texture, chimney: THREE.Object3D, quality: 'high' | 'low') {
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
  const laneOut = loop(1.5), laneIn = loop(-1.5), walkOut = loop(3.9), walkIn = loop(-3.9);

  // ---------------------------------------------------------------- voitures
  const glass = new THREE.MeshPhysicalMaterial({ color: '#1a2228', roughness: 0.05, metalness: 0.2, clearcoat: 1, envMapIntensity: 1.6 });
  const tyre = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.3, metalness: 0.9 });
  const head = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#fff2c0', emissiveIntensity: 0.8 });
  const tail = new THREE.MeshStandardMaterial({ color: '#9a1f1f', emissive: '#c0392b', emissiveIntensity: 0.6 });
  const paints = ['#9a1f1f', '#f2f2f0', '#1e2a38', '#6f7a80', '#d9d6cf', '#2f4a3a', '#14306a', '#c6a64a', '#202022'];
  const wheelG = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 20); wheelG.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(0.2, 0.2, 0.24, 12); rimG.rotateZ(Math.PI / 2);
  function car(color: string, bus = false) {
    const g = new THREE.Group(); scene.add(g);
    const L = bus ? 11 : 4.1, W = bus ? 2.5 : 1.78, H = bus ? 2.6 : 0.72;
    const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, L, 3, bus ? 0.2 : 0.22), paint);
    body.position.y = 0.32 + H / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
    if (bus) {
      const win = new THREE.Mesh(new RoundedBoxGeometry(W + 0.02, 0.95, L - 1, 2, 0.1), glass); win.position.y = 2.1; g.add(win);
      const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.18, L - 0.4), new THREE.MeshStandardMaterial({ color: '#7ed3a8', roughness: 0.5 })); band.position.y = 1.0; g.add(band);
    } else {
      const cabin = new THREE.Mesh(new RoundedBoxGeometry(W * 0.86, 0.62, L * 0.52, 3, 0.2), glass); cabin.position.set(0, 1.28, -0.15); cabin.castShadow = true; g.add(cabin);
      const roof = new THREE.Mesh(new RoundedBoxGeometry(W * 0.84, 0.08, L * 0.42, 2, 0.04), paint); roof.position.set(0, 1.6, -0.2); g.add(roof);
    }
    const wheels: THREE.Object3D[] = [];
    const wx = W / 2 - 0.08, wz = L * (bus ? 0.36 : 0.32);
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => {
      const w = new THREE.Group(); w.position.set(a * wx, 0.32, b * wz); g.add(w);
      w.add(new THREE.Mesh(wheelG, tyre)); w.add(new THREE.Mesh(rimG, rim));
      wheels.push(w);
    });
    [-1, 1].forEach((s) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.04), head); h.position.set(s * W * 0.32, 0.72, L / 2 + 0.01); g.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.04), tail); t.position.set(s * W * 0.32, 0.76, -L / 2 - 0.01); g.add(t);
    });
    return { g, wheels };
  }
  const movers: Mover[] = [];
  const nOut = quality === 'high' ? 7 : 4, nIn = quality === 'high' ? 6 : 3;
  for (let i = 0; i < nOut; i++) { const c = car(pick(paints)); movers.push({ ...c, c: laneOut, u: i / nOut, v: 0.013 + rnd() * 0.004, dir: 1 }); }
  for (let i = 0; i < nIn; i++) { const c = car(pick(paints)); movers.push({ ...c, c: laneIn, u: i / nIn + 0.05, v: 0.014 + rnd() * 0.004, dir: -1 }); }
  { const c = car('#13306f', true); movers.push({ ...c, c: laneOut, u: 0.56, v: 0.009, dir: 1 }); }
  const cross: { g: THREE.Object3D; wheels: THREE.Object3D[]; x: number; lane: number; v: number }[] = [];
  for (let i = 0; i < 4; i++) { const c = car(pick(paints)); cross.push({ ...c, x: X0 + i * 11, lane: i % 2 ? 1.5 : -1.5, v: 3.5 + rnd() }); }

  // ---------------------------------------------------------------- passants
  const skinTones = ['#e8c6a6', '#c99a74', '#8d5f40', '#f0d2b8', '#a57250'];
  const clothes = ['#2c3e50', '#7b3a35', '#2f5d50', '#d9d6cf', '#14306a', '#6b4a6b', '#c6a64a', '#3b3b40', '#9a1f1f'];
  const legG = new THREE.CapsuleGeometry(0.075, 0.55, 3, 8); legG.translate(0, -0.33, 0);
  const torsoG = new THREE.CapsuleGeometry(0.17, 0.45, 4, 10);
  const headG = new THREE.SphereGeometry(0.12, 14, 10);
  const nPeds = quality === 'high' ? 44 : 22;
  for (let i = 0; i < nPeds; i++) {
    const g = new THREE.Group(); scene.add(g);
    const top = new THREE.MeshStandardMaterial({ color: pick(clothes), roughness: 0.9 });
    const trousers = new THREE.MeshStandardMaterial({ color: pick(['#1f2a38', '#3b3b40', '#5a4a3a', '#2c3e50']), roughness: 0.9 });
    const torso = new THREE.Mesh(torsoG, top); torso.position.y = 1.12; torso.castShadow = true; g.add(torso);
    const hd = new THREE.Mesh(headG, new THREE.MeshStandardMaterial({ color: pick(skinTones), roughness: 0.7 })); hd.position.y = 1.58; hd.castShadow = true; g.add(hd);
    const legs = [-0.09, 0.09].map((x) => { const l = new THREE.Mesh(legG, trousers); l.position.set(x, 0.78, 0); l.castShadow = true; g.add(l); return l; });
    const s = 0.92 + rnd() * 0.16; g.scale.setScalar(s);
    movers.push({ g, c: i % 2 ? walkOut : walkIn, u: rnd(), v: (0.0016 + rnd() * 0.001) * (rnd() < 0.5 ? 1 : -1), dir: 1, ph: rnd() * 6, legs });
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
  const clouds = Array.from({ length: quality === 'high' ? 16 : 8 }, () => {
    const mat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    const s = new THREE.Sprite(mat);
    const sc = 60 + rnd() * 80;
    s.scale.set(sc, sc * 0.45, 1);
    s.position.set((rnd() - 0.5) * 900, 110 + rnd() * 90, (rnd() - 0.5) * 900);
    scene.add(s);
    return { s, v: 1.5 + rnd() * 2 };
  });

  const tv = new THREE.Vector3(), chim = new THREE.Vector3();
  function update(time: number, dt: number) {
    for (const o of movers) {
      o.u = (((o.u + o.dir * o.v * dt) % 1) + 1) % 1;
      o.c.getPointAt(o.u, o.g.position); o.c.getTangentAt(o.u, tv);
      if (o.dir < 0 || o.v < 0) tv.negate();
      o.g.rotation.y = Math.atan2(tv.x, tv.z);
      if (o.legs && o.ph !== undefined) {
        const sw = Math.sin(time * 6 + o.ph) * 0.45;
        o.legs[0].rotation.x = sw; o.legs[1].rotation.x = -sw;
        o.g.position.y = 0.2 + Math.abs(Math.cos(time * 6 + o.ph)) * 0.03;
      } else {
        o.g.position.y = 0;
        o.wheels?.forEach((w) => { w.rotation.x += dt * 8; });
      }
    }
    for (const o of cross) {
      const dir = o.lane > 0 ? -1 : 1;
      o.x += dir * o.v * dt;
      if (o.x > X1 + 2) o.x = X0 - 2;
      if (o.x < X0 - 2) o.x = X1 + 2;
      o.g.position.set(o.x, 0, o.lane);
      o.g.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      o.wheels.forEach((w) => { w.rotation.x += dt * 8; });
    }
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
  return { update };
}

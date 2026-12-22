import * as THREE from 'three';
import { SKY } from './assets';
import { band } from './path';

/**
 * La lumière du parcours. Le soleil se couche pendant qu'on marche : fin
 * d'après-midi au-dessus du quartier, lumière rasante dans la rue du Four,
 * crépuscule devant la salle des fêtes. La nuit tombe pendant la séance, dans
 * la salle obscure : le passage du soleil à la lune ne se voit jamais. Dehors,
 * les fenêtres, les vitrines et les lampadaires ont pris le relais.
 *
 * Tout est fonction de la position de lecture (`s`, en chapitres) : remonter la
 * page fait revenir le jour. Une seule lumière directionnelle sert de soleil
 * puis de lune, le nombre de lumières reste fixe (aucun shader recompilé).
 */
interface Step {
  s: number;
  /** soleil (ou lune) : élévation et azimut en degrés, intensité, couleur */
  elev: number; az: number; sun: number; sunC: string;
  /** ambiance : ciel photographié, puis lumière diffuse du ciel */
  env: number; hemi: number; hemiC: string;
  fogC: string; fog: number; exposure: number;
  /** ciel : part peinte (0 = photo seule), zénith, horizon, halo du soleil, étoiles */
  paint: number; zenith: string; horizon: string; halo: number; stars: number;
  /** lumières de la ville (fenêtres, lampadaires, vitrines) */
  city: number;
}

const STEPS: Step[] = [
  { s: 0.0, elev: 22, az: 70, sun: 5.4, sunC: '#ffd6a0', env: 0.9, hemi: 0.2, hemiC: '#cfe0ff', fogC: '#ecd3ab', fog: 0.0023, exposure: 0.95, paint: 0.35, zenith: '#5f8fc0', horizon: '#ffdfae', halo: 0.75, stars: 0, city: 0.1 },
  { s: 1.05, elev: 22, az: 62, sun: 5.6, sunC: '#ffdcae', env: 0.95, hemi: 0.22, hemiC: '#cfe0ff', fogC: '#dfd3bd', fog: 0.0015, exposure: 0.98, paint: 0.3, zenith: '#5f8fc0', horizon: '#ffe3b8', halo: 0.6, stars: 0, city: 0.1 },
  { s: 1.7, elev: 17, az: 80, sun: 4.4, sunC: '#ffcf96', env: 0.95, hemi: 0.25, hemiC: '#d6defa', fogC: '#ecd2ae', fog: 0.0026, exposure: 0.92, paint: 0.4, zenith: '#5c88ba', horizon: '#ffd79c', halo: 0.9, stars: 0, city: 0.25 },
  { s: 3.0, elev: 13, az: 82, sun: 4.4, sunC: '#ffb974', env: 0.8, hemi: 0.35, hemiC: '#d8cbe2', fogC: '#eebf94', fog: 0.003, exposure: 0.97, paint: 0.65, zenith: '#5577ab', horizon: '#ffbf80', halo: 1, stars: 0, city: 0.45 },
  { s: 3.9, elev: 7, az: 86, sun: 3.2, sunC: '#ff9552', env: 0.55, hemi: 0.5, hemiC: '#b9a6cf', fogC: '#d79a86', fog: 0.0032, exposure: 1.05, paint: 0.9, zenith: '#3f5690', horizon: '#ff9f68', halo: 1, stars: 0.1, city: 0.8 },
  { s: 4.5, elev: 4, az: 88, sun: 1.8, sunC: '#ff7d45', env: 0.42, hemi: 0.6, hemiC: '#8f8cc0', fogC: '#a87986', fog: 0.0032, exposure: 1.1, paint: 1, zenith: '#2c3f78', horizon: '#ef8566', halo: 0.8, stars: 0.3, city: 0.95 },
  // la bascule se fait dans la salle obscure
  { s: 4.56, elev: 44, az: 150, sun: 0, sunC: '#a9c0f0', env: 0.2, hemi: 0.6, hemiC: '#5a71b4', fogC: '#1a2546', fog: 0.0026, exposure: 1.15, paint: 1, zenith: '#0a1230', horizon: '#33426f', halo: 0, stars: 1, city: 1 },
  { s: 4.7, elev: 44, az: 150, sun: 0.75, sunC: '#a9c0f0', env: 0.2, hemi: 0.6, hemiC: '#5a71b4', fogC: '#1a2546', fog: 0.0026, exposure: 1.15, paint: 1, zenith: '#0a1230', horizon: '#33426f', halo: 0, stars: 1, city: 1 },
  { s: 7.0, elev: 40, az: 150, sun: 0.85, sunC: '#a9c0f0', env: 0.2, hemi: 0.65, hemiC: '#5a71b4', fogC: '#1c294a', fog: 0.0036, exposure: 1.2, paint: 1, zenith: '#081028', horizon: '#3a4a78', halo: 0, stars: 1, city: 1 },
];

const NUM = ['elev', 'az', 'sun', 'env', 'hemi', 'fog', 'exposure', 'paint', 'halo', 'stars', 'city'] as const;
const COL = ['sunC', 'hemiC', 'fogC', 'zenith', 'horizon'] as const;
const COLORS = STEPS.map((k) => Object.fromEntries(COL.map((c) => [c, new THREE.Color(k[c])])) as Record<typeof COL[number], THREE.Color>);

export type Mood = Record<typeof NUM[number], number> & Record<typeof COL[number], THREE.Color> & { dir: THREE.Vector3 };

/** Lumière à la position de lecture `s` (objet réutilisé d'une image à l'autre). */
export function makeMood(): (s: number) => Mood {
  const out = { dir: new THREE.Vector3() } as Mood;
  COL.forEach((c) => { out[c] = new THREE.Color(); });
  return (s) => {
    let k = 0;
    while (k < STEPS.length - 2 && s >= STEPS[k + 1].s) k++;
    const a = STEPS[k], b = STEPS[k + 1], x = THREE.MathUtils.clamp((s - a.s) / (b.s - a.s), 0, 1), t = x * x * (3 - 2 * x);
    NUM.forEach((n) => { out[n] = a[n] + (b[n] - a[n]) * t; });
    COL.forEach((c) => { out[c].copy(COLORS[k][c]).lerp(COLORS[k + 1][c], t); });
    // du soleil à la lune : la direction saute, dans le noir
    if (a.s === 4.5) { out.elev = a.elev; out.az = a.az; out.sun = a.sun * (1 - t); }
    out.dir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - out.elev), THREE.MathUtils.degToRad(out.az));
    return out;
  };
}

/**
 * Dôme du ciel : la photo HDR le jour, teintée puis relayée par un dégradé
 * peint au couchant (les nuages de la photo y restent en relief), étoiles la nuit.
 */
export function makeSky(map: THREE.Texture | null): { mesh: THREE.Mesh; update(m: Mood, camera: THREE.Vector3): void } {
  const uniforms = {
    map: { value: map }, hasMap: { value: map ? 1 : 0 }, rot: { value: 0 },
    paint: { value: 0 }, zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, haze: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color() }, halo: { value: 0 }, stars: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'ciel', uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float hasMap, rot, paint, halo, stars;
uniform vec3 zenith, horizon, haze, sunDir, sunC;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec2 uv = vec2(fract((atan(d.z, d.x) + rot) / 6.2831853 + 0.5), asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5);
  vec3 photo = hasMap > 0.5 ? min(textureLod(map, uv, 0.0).rgb, vec3(4.0)) : horizon;
  vec3 grad = mix(horizon, zenith, pow(y, 0.55));
  // relief des nuages : ce qui est peu saturé dans la photo ; ils prennent la couleur de l'horizon
  float hi = max(photo.r, max(photo.g, photo.b)), lo = min(photo.r, min(photo.g, photo.b));
  float cloud = smoothstep(0.55, 0.95, lo / max(hi, 1e-3)) * hasMap;
  float toSun = max(dot(d, sunDir), 0.0);
  vec3 lit = mix(grad * 0.8, horizon * 1.15, 0.35 + 0.5 * toSun);
  vec3 dusk = mix(grad, lit, cloud * 0.55 * (1.0 - stars * 0.75));
  vec3 col = mix(photo, dusk, paint);
  // halo du couchant, puis le disque
  col += sunC * halo * (pow(toSun, 6.0) * 0.35 + pow(toSun, 60.0) * 0.6 + pow(toSun, 3000.0) * 6.0);
  // étoiles : une cellule sur cent, plus rares près de l'horizon
  vec3 cell = floor(d * 190.0);
  float h = hash(cell);
  float star = step(0.9935, h) * smoothstep(0.55, 0.0, length(fract(d * 190.0) - 0.5));
  col += vec3(0.85, 0.92, 1.0) * star * stars * stars * smoothstep(0.05, 0.35, d.y) * (0.4 + 1.6 * fract(h * 911.0));
  // l'horizon se fond dans la brume de la ville
  col = mix(haze, col, smoothstep(-0.02, 0.16, d.y));
  gl_FragColor = vec4(col, 1.0);
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2200, 48, 24), material);
  mesh.renderOrder = -1000; mesh.frustumCulled = false;
  return {
    mesh,
    update(m, camera) {
      mesh.position.copy(camera);
      const u = uniforms;
      u.rot.value = (SKY.sunU - 0.5) * Math.PI * 2 - Math.atan2(m.dir.z, m.dir.x);
      u.paint.value = m.paint; u.halo.value = m.halo; u.stars.value = m.stars;
      u.zenith.value.copy(m.zenith); u.horizon.value.copy(m.horizon); u.haze.value.copy(m.fogC);
      u.sunDir.value.copy(m.dir); u.sunC.value.copy(m.sunC);
    },
  };
}

/**
 * Éclairage public : une flaque de lumière au pied de chaque lampadaire et un
 * halo autour de sa lanterne. Des panneaux additifs, pas de vraies lampes :
 * leur coût ne dépend pas du nombre de lampadaires.
 */
export function makeStreetGlow(lamps: { x: number; z: number }[]): { group: THREE.Group; set(k: number): void } {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.5)'); r.addColorStop(0.6, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  const common = { map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 } as const;
  const pool = new THREE.MeshBasicMaterial({ ...common, color: '#ffb45e', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const halo = new THREE.PointsMaterial({ ...common, color: '#ffc988', size: 2.6, sizeAttenuation: true });
  const group = new THREE.Group();
  const disc = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
  const im = new THREE.InstancedMesh(disc, pool, Math.max(1, lamps.length));
  lamps.forEach((l, i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l.x, 0.235, l.z)));
  im.computeBoundingSphere(); im.renderOrder = 2;
  const pts = new THREE.BufferGeometry();
  pts.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.x, 4.25, l.z]), 3));
  const points = new THREE.Points(pts, halo); points.renderOrder = 3;
  group.add(im, points);
  return { group, set(k) { group.visible = k > 0.02; pool.opacity = 0.62 * k; halo.opacity = 0.85 * k; } };
}

/** Où se placent les deux lampes de rue réelles, selon la scène (elles servent ensuite sous terre). */
export const STREET_LIGHTS: { s: readonly [number, number, number, number]; at: [number, number, number][]; k: number }[] = [
  { s: [3.75, 4.0, 4.3, 4.5], at: [[5.5, 4.4, -16.5], [15.2, 3.8, -14.6]], k: 11 },
  { s: [4.78, 4.86, 5.6, 5.84], at: [[-11, 4, -14.4], [1, 4.2, -13.6]], k: 26 },
  { s: [6.62, 6.8, 9, 10], at: [[25.6, 5.5, -4.4], [-12, 7, -25]], k: 45 },
];
export const streetLevel = (s: number, k: number) => band(s, STREET_LIGHTS[k].s);

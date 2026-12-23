import * as THREE from 'three';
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
  /** ciel photographié : 0 fin d'après-midi, 1 couchant, 2 nuit étoilée ; et sa luminosité */
  sky: number; gain: number;
  /** lumières de la ville (fenêtres, lampadaires, vitrines) */
  city: number;
}

const STEPS: Step[] = [
  { s: 0.0, elev: 22, az: 70, sun: 5.4, sunC: '#ffd6a0', env: 0.9, hemi: 0.2, hemiC: '#cfe0ff', fogC: '#ecd3ab', fog: 0.00115, exposure: 0.95, sky: 0, gain: 1, city: 0.1 },
  { s: 1.05, elev: 22, az: 62, sun: 5.6, sunC: '#ffdcae', env: 0.95, hemi: 0.22, hemiC: '#cfe0ff', fogC: '#dfd3bd', fog: 0.0009, exposure: 0.98, sky: 0, gain: 1, city: 0.1 },
  { s: 1.7, elev: 17, az: 80, sun: 4.4, sunC: '#ffcf96', env: 0.95, hemi: 0.25, hemiC: '#d6defa', fogC: '#ecd2ae', fog: 0.0018, exposure: 0.92, sky: 0.1, gain: 1, city: 0.25 },
  { s: 3.0, elev: 13, az: 82, sun: 4.4, sunC: '#ffb974', env: 0.8, hemi: 0.35, hemiC: '#d8cbe2', fogC: '#eebf94', fog: 0.003, exposure: 0.97, sky: 0.4, gain: 0.95, city: 0.45 },
  { s: 3.9, elev: 7, az: 86, sun: 3.2, sunC: '#ff9552', env: 0.55, hemi: 0.5, hemiC: '#b8abc0', fogC: '#d79a86', fog: 0.0032, exposure: 1.05, sky: 1, gain: 0.8, city: 0.8 },
  { s: 4.5, elev: 4, az: 88, sun: 1.8, sunC: '#ff7d45', env: 0.42, hemi: 0.6, hemiC: '#9793ae', fogC: '#a87986', fog: 0.0032, exposure: 1.1, sky: 1, gain: 0.55, city: 0.95 },
  // la bascule se fait dans la salle obscure
  { s: 4.56, elev: 44, az: 150, sun: 0, sunC: '#b9c4da', env: 0.2, hemi: 0.6, hemiC: '#66738f', fogC: '#1c2230', fog: 0.0026, exposure: 1.15, sky: 2, gain: 0.075, city: 1 },
  { s: 4.7, elev: 44, az: 150, sun: 0.75, sunC: '#b9c4da', env: 0.2, hemi: 0.6, hemiC: '#66738f', fogC: '#1c2230', fog: 0.0026, exposure: 1.15, sky: 2, gain: 0.075, city: 1 },
  { s: 7.0, elev: 40, az: 150, sun: 0.85, sunC: '#b9c4da', env: 0.2, hemi: 0.65, hemiC: '#66738f', fogC: '#1b212e', fog: 0.0019, exposure: 1.2, sky: 2, gain: 0.085, city: 1 },
];

const NUM = ['elev', 'az', 'sun', 'env', 'hemi', 'fog', 'exposure', 'sky', 'gain', 'city'] as const;
const COL = ['sunC', 'hemiC', 'fogC'] as const;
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
    if (a.s === 4.5) { out.elev = a.elev; out.az = a.az; out.sun = a.sun * (1 - t); out.sky = 1; }
    out.dir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - out.elev), THREE.MathUtils.degToRad(out.az));
    return out;
  };
}

/** Ciels photographiés (Poly Haven, CC0), de la fin d'après-midi à la nuit : l'image visible et sa lumière d'ambiance. */
export const SKIES = (['jour', 'couchant', 'nuit'] as const).map((n) => ({ image: `/quartier/ciel/${n}.jpg`, light: `/quartier/ciel/${n}.hdr` }));
/** Soleil (ou lune) dans ces photos : même place dans les trois, à 60 % de la largeur. */
const SKY_U = 0.603;

/**
 * Dôme du ciel : trois photos fondues l'une dans l'autre au fil du parcours.
 * Les images ne gardent que la moitié haute, hautes lumières comprimées
 * (v / (1 + 0,4 v)) ; le shader fait l'opération inverse. Près de l'horizon, le
 * ciel se fond dans la brume qui enveloppe la ville.
 */
export function makeSky(maps: THREE.Texture[]): { mesh: THREE.Mesh; update(m: Mood, camera: THREE.Vector3): void } {
  const uniforms = {
    skyA: { value: maps[0] }, skyB: { value: maps[1] }, skyC: { value: maps[2] }, rot: { value: 0 }, blend: { value: 0 }, gain: { value: 1 }, haze: { value: new THREE.Color() },
  };
  const material = new THREE.ShaderMaterial({
    name: 'ciel', uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D skyA, skyB, skyC; uniform float rot, blend, gain; uniform vec3 haze;
varying vec3 vDir;
vec3 qSky(sampler2D t, vec2 uv) { vec3 c = textureLod(t, uv, 0.0).rgb * 2.0690; return c / max(vec3(0.03), 1.0 - 0.4 * c); }
void main() {
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.002);
  vec2 uv = vec2(fract((atan(d.z, d.x) + rot) / 6.2831853 + 0.5), clamp(asin(y) / 1.5707963, 0.004, 0.996));
  vec3 col = mix(mix(qSky(skyA, uv), qSky(skyB, uv), clamp(blend, 0.0, 1.0)), qSky(skyC, uv), clamp(blend - 1.0, 0.0, 1.0)) * gain;
  col = mix(haze, col, smoothstep(-0.02, 0.13, d.y));
  // grain infime : évite les bandes dans les dégradés
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.006 * (0.1 + col);
  gl_FragColor = vec4(col, 1.0);
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2200, 48, 24), material);
  mesh.renderOrder = -1000; mesh.frustumCulled = false;
  return {
    mesh,
    update(m, camera) {
      mesh.position.copy(camera);
      uniforms.rot.value = (SKY_U - 0.5) * Math.PI * 2 - Math.atan2(m.dir.z, m.dir.x);
      uniforms.blend.value = m.sky; uniforms.gain.value = m.gain; uniforms.haze.value.copy(m.fogC);
    },
  };
}

/** Rotation de la lumière d'ambiance pour que son soleil suive la lumière directionnelle. */
export const envRotation = (dir: THREE.Vector3) => (SKY_U - 0.5) * Math.PI * 2 - Math.atan2(dir.z, dir.x);

/**
 * Éclairage public : une flaque de lumière au pied de chaque lampadaire et un
 * halo autour de sa lanterne. Des panneaux additifs, pas de vraies lampes :
 * leur coût ne dépend pas du nombre de lampadaires.
 */
export function makeStreetGlow(lamps: { x: number; z: number }[], far: { x: number; z: number }[] = []): { group: THREE.Group; set(k: number): void } {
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
  pts.setAttribute('position', new THREE.Float32BufferAttribute([...lamps, ...far].flatMap((l) => [l.x, 4.25, l.z]), 3));
  const points = new THREE.Points(pts, halo); points.renderOrder = 3;
  group.add(im, points);
  return { group, set(k) { group.visible = k > 0.02; pool.opacity = 0.62 * k; halo.opacity = 0.85 * k; } };
}

/** Où se placent les deux lampes de rue réelles, selon la scène (elles servent ensuite sous terre). */
export const STREET_LIGHTS: { s: readonly [number, number, number, number]; at: [number, number, number][]; k: number }[] = [
  { s: [3.75, 4.0, 4.3, 4.5], at: [[5.5, 4.4, -16.5], [15.2, 3.8, -14.6]], k: 11 },
  { s: [4.78, 4.86, 5.6, 5.84], at: [[-11, 4, -14.4], [1, 4.2, -13.6]], k: 26 },
  { s: [6.62, 6.8, 9, 10], at: [[25.6, 5.5, -4.4], [-12, 3.4, -21]], k: 26 },
];
export const streetLevel = (s: number, k: number) => band(s, STREET_LIGHTS[k].s);

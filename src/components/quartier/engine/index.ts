import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildCity } from './city';
import { buildLife } from './life';
import { makeTextures } from './textures';
import { STATIONS, STOPS, ROOF_STOP, UNDERGROUND_STOP } from './path';

/**
 * Moteur du quartier : un rendu three.js impératif, monté par le composant
 * React. Le défilement ne fait que choisir une position sur le trajet de la
 * caméra ; la ville vit d'elle-même (circulation, passants, fumée).
 */

export interface QuartierOptions {
  canvas: HTMLCanvasElement;
  chapters: HTMLElement[];
  tags: { el: HTMLElement; at: keyof typeof ANCHORS }[];
  reduceMotion: boolean;
  onChapter?: (index: number) => void;
}

export interface Quartier {
  setXray(on: boolean): void;
  dispose(): void;
}

const ANCHORS = {
  bakery: new THREE.Vector3(-10, 7.5, 8.4),
  sport: new THREE.Vector3(12.4, 7.5, 8.6),
  asso: new THREE.Vector3(-12, 7.5, -8.4),
  server: new THREE.Vector3(-20, -2.5, -25),
  plot: new THREE.Vector3(29, 6, -8),
};
export type AnchorName = keyof typeof ANCHORS;

export async function createQuartier(opts: QuartierOptions): Promise<Quartier> {
  const { canvas, chapters, tags, reduceMotion } = opts;
  const small = window.matchMedia('(max-width: 780px)').matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  // `?qualite=basse` force le rendu allégé (tests, machines modestes).
  const forced = new URLSearchParams(location.search).get('qualite');
  const quality: 'high' | 'low' = forced === 'basse' || (forced !== 'haute' && (small || memory < 4)) ? 'low' : 'high';

  // Les plaques émaillées sont dessinées avec la police du site : on l'attend.
  try { await document.fonts.ready; } catch { /* police de repli */ }

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // ---------------------------------------------------------------- rendu
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(quality === 'high' ? 1.75 : 1.25, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 3000);

  // ---------------------------------------------------------------- ciel et lumière
  // Après-midi de fin d'été : soleil assez bas pour des ombres longues.
  const elevation = 26, azimuth = 100;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth));
  const sky = new Sky();
  sky.scale.setScalar(5000);
  const su = sky.material.uniforms;
  su.turbidity.value = 5.5; su.rayleigh.value = 1.4; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.82;
  su.sunPosition.value.copy(sunDir);
  scene.add(sky);

  // Lumière d'ambiance et reflets : une carte peinte (ciel, horizon, sol, halo du soleil).
  // Calculer cette carte depuis le shader de ciel produit des NaN sous l'horizon sur
  // certains GPU, qui noircissent toute l'image dans le tampon flottant.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = paintEnvironment(sunDir);
  const envRT = pmrem.fromEquirectangular(envTex);
  envTex.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.0;

  // brume : la couleur de l'horizon, pour que la ville se fonde au loin
  const fogDensity = quality === 'high' ? 0.0009 : 0.0012;
  const fogDay = new THREE.Color('#c3cfd9'), fogDown = new THREE.Color('#15171b');
  const fog = new THREE.FogExp2(fogDay.getHex(), fogDensity);
  scene.fog = fog;
  scene.background = fogDown;

  const sun = new THREE.DirectionalLight('#ffe4c2', 4.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'high' ? 4096 : 2048, quality === 'high' ? 4096 : 2048);
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 400;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight('#cfe0ff', '#5a4a38', 0.35));

  // ---------------------------------------------------------------- ville
  const tex = makeTextures(rnd, renderer.capabilities.getMaxAnisotropy());
  const city = buildCity(scene, tex, rnd, quality);
  // Opaques par défaut ; ils ne deviennent transparents que pendant les rayons X.
  city.fade.forEach((m) => { m.transparent = false; m.depthWrite = true; });
  const life = buildLife(scene, rnd, tex.cloud, city.keys.bakery.chimney, quality);

  // impulsions dans les câbles
  const pulseG = new THREE.SphereGeometry(0.16, 10, 8);
  const pulses = city.cables.curves.slice(0, 3).flatMap((c, i) => Array.from({ length: 4 }, (_, k) => {
    const m = new THREE.Mesh(pulseG, new THREE.MeshBasicMaterial({ color: '#e1fff0', transparent: true, opacity: 0, depthWrite: false }));
    scene.add(m);
    return { c, m, o: k / 4 + i * 0.09 };
  }));

  // ---------------------------------------------------------------- post-traitement
  const size = new THREE.Vector2();
  // Tampon flottant pour la lumière (le soleil dépasse 1) quand le GPU sait l'écrire ; sinon 8 bits.
  const floatOK = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const target = new THREE.WebGLRenderTarget(1, 1, { type: floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: quality === 'high' ? 4 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  let gtao: GTAOPass | null = null;
  if (quality === 'high') {
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.blendIntensity = 0.9;
    gtao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.4, thickness: 1.5, scale: 1, samples: 12 });
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.5, 0.93);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    renderer.getDrawingBufferSize(size);
    camera.aspect = w / h;
    // écran étroit : on élargit le champ plutôt que de reculer (on traverserait les façades)
    camera.fov = camera.aspect < 1 ? 42 + (1 - camera.aspect) * 34 : 42;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  // ---------------------------------------------------------------- trajet
  const camCurve = new THREE.CatmullRomCurve3(STATIONS.map((s) => s.p), false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(STATIONS.map((s) => s.l), false, 'centripetal');
  const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  let lastChapter = -1;
  function readScroll() {
    const vh = window.innerHeight;
    let i = 0;
    for (let k = chapters.length - 1; k >= 0; k--) if (chapters[k].getBoundingClientRect().top <= 1 || k === 0) { i = k; break; }
    if (i !== lastChapter) { lastChapter = i; opts.onChapter?.(i); }
    const r = chapters[i].getBoundingClientRect();
    const p = clamp(-r.top / Math.max(1, chapters[i].offsetHeight - vh));
    if (i >= STOPS.length - 1) return { c: STOPS.length - 1, idx: STOPS[STOPS.length - 1] };
    // halte au début du chapitre, trajet ensuite
    const t = smooth(clamp((p - 0.38) / 0.62));
    return { c: i + t, idx: STOPS[i] + (STOPS[i + 1] - STOPS[i]) * t };
  }

  // ---------------------------------------------------------------- boucle
  let xray = 0, xrayTarget = 0, raf = 0, time = 0, last = performance.now(), first = true, roll = 0, lastYaw = 0;
  const camP = new THREE.Vector3(), camL = new THREE.Vector3(), tP = new THREE.Vector3(), tL = new THREE.Vector3(), tmp = new THREE.Vector3(), proj = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let transparentNow = false;
  let shadowExtent = 0;

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!reduceMotion) time += dt;

    const { c, idx } = readScroll();
    const u = idx / (STATIONS.length - 1);
    camCurve.getPoint(u, tP); lookCurve.getPoint(u, tL);
    if (!reduceMotion) { tmp.copy(tP).sub(tL).applyAxisAngle(up, Math.sin(time * 0.2) * 0.03); tP.copy(tL).add(tmp); }
    if (first) { camP.copy(tP); camL.copy(tL); first = false; }
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 6);
    camP.lerp(tP, k); camL.lerp(tL, k);
    camera.position.copy(camP);
    camera.up.set(0, 1, 0);
    camera.lookAt(camL);
    // légère inclinaison dans les virages, comme une caméra embarquée
    const yaw = Math.atan2(camL.x - camP.x, camL.z - camP.z);
    let dy = yaw - lastYaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
    lastYaw = yaw;
    const targetRoll = reduceMotion || dt === 0 ? 0 : clamp((dy / dt) * 0.06, -0.06, 0.06);
    roll += (targetRoll - roll) * (1 - Math.exp(-dt * 4));
    camera.rotateZ(roll);

    // ombres : la boîte d'ombre suit le regard et s'élargit quand on prend de la hauteur
    const ext = clamp(camP.y * 1.3 + 25, 38, 140);
    if (Math.abs(ext - shadowExtent) > 2) {
      shadowExtent = ext;
      const sc = sun.shadow.camera;
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
      sc.updateProjectionMatrix();
    }
    sun.target.position.set(camL.x, 0, camL.z);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 200);

    // toits soulevés
    (Object.keys(ROOF_STOP) as (keyof typeof ROOF_STOP)[]).forEach((name) => {
      const lift = ease(clamp(1 - Math.abs(c - ROOF_STOP[name]) * 1.5));
      const kb = city.keys[name];
      kb.roof.position.y = kb.height + lift * 5;
      kb.roof.rotation.x = -lift * 0.2;
    });

    // rayons X : sol et murs s'effacent ; sous la place, toujours
    xray += (xrayTarget - xray) * (reduceMotion ? 1 : 0.08);
    const see = Math.max(xray, clamp(1 - Math.abs(c - UNDERGROUND_STOP) * 1.3));
    const opacity = 1 - see * 0.85;
    const nowTransparent = opacity < 0.995;
    if (nowTransparent !== transparentNow) {
      transparentNow = nowTransparent;
      city.fade.forEach((m) => { m.transparent = nowTransparent; m.depthWrite = !nowTransparent; m.needsUpdate = true; });
    }
    if (nowTransparent) city.fade.forEach((m) => { m.opacity = opacity; });
    city.cables.material.opacity = see;
    city.cables.plotMaterial.opacity = see * 0.8;
    city.roomLights[0].intensity = see * 14;
    city.roomLights[1].intensity = see * 10;
    // sous terre, on ne voit plus le ciel (il serait vu par en dessous) : fond sombre
    const down = clamp(1 - Math.abs(c - UNDERGROUND_STOP) * 1.3);
    sky.visible = down < 0.5;
    fog.color.copy(fogDay).lerp(fogDown, down);
    fog.density = fogDensity * (1 - down * 0.6);
    for (const p of pulses) { const v = (time * 0.3 + p.o) % 1; p.c.getPoint(v, p.m.position); (p.m.material as THREE.MeshBasicMaterial).opacity = see * Math.sin(v * Math.PI); }
    city.racks.forEach((l, i) => { l.emissiveIntensity = 0.3 + (Math.sin(time * 3 + i * 1.7) > 0.3 ? 1.6 : 0.2) * (0.3 + see * 0.7); });
    if (gtao) gtao.enabled = see < 0.2;

    // la ville vit
    life.update(time, reduceMotion ? 0 : dt);
    const a = city.anim;
    a.jet.scale.y = 1 + Math.sin(time * 5) * 0.12;
    const rp = (time * 0.6) % 1; a.ripple.scale.setScalar(0.5 + rp * 3); (a.ripple.material as THREE.MeshStandardMaterial).opacity = 0.6 * (1 - rp);
    a.jib.rotation.y = Math.sin(time * 0.12) * 1.3; a.load.rotation.y = Math.sin(time * 0.8) * 0.15;
    a.baker.rotation.y = Math.sin(time * 0.7) * 0.8;
    a.armL.rotation.z = -0.3 - Math.abs(Math.sin(time * 2.2)) * 2.4; a.armR.rotation.z = 0.3 + Math.abs(Math.sin(time * 2.2)) * 2.4;
    a.bell.emissiveIntensity = Math.sin(time * 1.5) > 0.7 ? 2 : 0;
    a.bakeryPhone.emissiveIntensity = 1.2 + Math.sin(time * 4) * 0.6;
    a.assoPhones.forEach((m, i) => { m.emissiveIntensity = Math.sin(time * 3 - i) > 0.5 ? 2 : 0.4; });

    // étiquettes, en vue d'ensemble
    const show = clamp(1 - Math.abs(c - 1) * 1.6);
    for (const t of tags) {
      proj.copy(ANCHORS[t.at]).project(camera);
      const x = (proj.x + 1) / 2 * window.innerWidth, y = (1 - proj.y) / 2 * window.innerHeight;
      let o = proj.z < 1 ? show : 0;
      if (t.at === 'server') o *= see;
      t.el.style.opacity = o.toFixed(2);
      t.el.style.pointerEvents = o > 0.5 ? 'auto' : 'none';
      t.el.tabIndex = o > 0.5 ? 0 : -1;
      t.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }

    composer.render(dt);
  }
  raf = requestAnimationFrame(frame);

  return {
    setXray(on) { xrayTarget = on ? 1 : 0; },
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat: THREE.Material) => {
          Object.values(mat).forEach((v) => { if (v instanceof THREE.Texture) v.dispose(); });
          mat.dispose();
        });
      });
      envRT.dispose(); pmrem.dispose(); target.dispose(); composer.dispose(); renderer.dispose();
    },
  };
}

/** Carte d'environnement équirectangulaire peinte : zénith, horizon voilé, sol, soleil. */
function paintEnvironment(sunDir: THREE.Vector3): THREE.Texture {
  const w = 512, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (g) {
    const sky = g.createLinearGradient(0, 0, 0, h / 2);
    sky.addColorStop(0, '#5f8fc4'); sky.addColorStop(0.7, '#a9c3dc'); sky.addColorStop(1, '#dfe6ea');
    g.fillStyle = sky; g.fillRect(0, 0, w, h / 2);
    const ground = g.createLinearGradient(0, h / 2, 0, h);
    ground.addColorStop(0, '#8d8a78'); ground.addColorStop(0.2, '#5d6449'); ground.addColorStop(1, '#3b3a30');
    g.fillStyle = ground; g.fillRect(0, h / 2, w, h / 2);
    // soleil : position équirectangulaire (u = azimut, v = élévation)
    const u = 0.5 + Math.atan2(sunDir.x, -sunDir.z) / (2 * Math.PI);
    const v = 0.5 - Math.asin(sunDir.y) / Math.PI;
    const sx = (((u % 1) + 1) % 1) * w, sy = v * h;
    const halo = g.createRadialGradient(sx, sy, 0, sx, sy, 60);
    halo.addColorStop(0, 'rgba(255,250,235,1)'); halo.addColorStop(0.15, 'rgba(255,236,200,.8)'); halo.addColorStop(1, 'rgba(255,230,190,0)');
    g.fillStyle = halo; g.fillRect(0, 0, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

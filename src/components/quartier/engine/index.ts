import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { makeLoaders, MODELS, PEOPLE } from './assets';
import { prepareTemplates } from './people';
import { applyPbr } from './pbr';
import { loadProps } from './props';
import { breathe, makeWarmup, variant, warmPasses } from './warmup';
import { buildCity } from './city';
import { buildLife } from './life';
import { makeTextures } from './textures';
import type { Timers } from './keys';
import type { KeyName } from './layout';
import { band, DARK, INSIDE, makePath, TRIGGERS, UNDERGROUND, type Key } from './path';
import { envRotation, makeMood, makeSky, makeStreetGlow, SKIES, STREET_LIGHTS, streetLevel } from './light';
import { lucieAt } from './lucie';

/**
 * Moteur du quartier : un rendu three.js impératif, monté par le composant
 * React. Le défilement ne fait que choisir une position sur le trajet de la
 * caméra (amortie, pour que la molette ne donne pas d'à-coups) ; la ville vit
 * d'elle-même (circulation, passants, fumée) et les scènes des bâtiments se
 * déclenchent quand on y arrive.
 */

export type AnchorName = KeyName | 'server' | 'plot';

export interface QuartierOptions {
  canvas: HTMLCanvasElement;
  chapters: HTMLElement[];
  /** Côté du texte de chaque chapitre : l'objet regardé de près se place de l'autre côté. */
  sides: ('left' | 'right')[];
  tags: { el: HTMLElement; at: AnchorName }[];
  reduceMotion: boolean;
  /** Point du plan de quartier (repère du monde, x et z) : la position de Lucie, ou de la caméra. */
  dot?: SVGElement | null;
  /** Le plan lui-même : il s'efface pendant les gros plans, qu'il recouvrirait. */
  plan?: HTMLElement | SVGElement | null;
}

export interface Quartier {
  setXray(on: boolean): void;
  dispose(): void;
}

export async function createQuartier(opts: QuartierOptions): Promise<Quartier> {
  const { canvas, chapters, sides, tags, reduceMotion } = opts;
  const small = window.matchMedia('(max-width: 780px)').matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  // `?qualite=basse` ou `?qualite=haute` fixe le rendu ; sinon il s'adapte à l'appareil,
  // puis s'allège tout seul si les images n'arrivent pas assez vite.
  const forced = new URLSearchParams(location.search).get('qualite');
  const quality: 'high' | 'low' = forced === 'basse' || (forced !== 'haute' && (small || memory < 4)) ? 'low' : 'high';
  const adaptive = forced !== 'basse' && forced !== 'haute';

  // Les plaques émaillées sont dessinées avec la police du site : on l'attend.
  try { await document.fonts.ready; } catch { /* police de repli */ }
  // La construction se fait par étapes (`breathe`) : entre deux, le navigateur reprend la main
  // (défilement, texte). D'un seul bloc, elle figeait la page une à deux secondes à l'arrivée.

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // ---------------------------------------------------------------- rendu
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  let pixelRatio = Math.min(quality === 'high' ? 1.5 : 1.25, window.devicePixelRatio || 1);
  renderer.setPixelRatio(pixelRatio);
  // Taille définitive tout de suite, quand la carte n'a encore rien à faire : redimensionner le
  // canvas attend la fin de tout le travail graphique en cours (le ciel, plus loin : 0,6 s figée).
  renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
  // Neutral (Khronos PBR Neutral) : les couleurs des textures et des écrans restent
  // celles de l'image source, seules les hautes lumières sont compressées. AgX
  // délavait les écrans (le rendu tonal s'applique à toute l'image, écrans compris).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  // Une carte d'ombre par image : le composer appelle renderer.render plusieurs fois (scène, puis
  // normales du GTAO) et three la recalculait à chaque appel, deux fois par image.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap est déprécié depuis three r18x

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.08, 3000);

  // ---------------------------------------------------------------- ciel et lumière
  // Position du soleil à l'ouverture ; il se couche pendant le parcours (light.ts).
  const loaders = makeLoaders(renderer);
  // Trois ciels photographiés (light.ts) : l'image visible, et une petite carte de sa lumière
  // (ambiance et reflets). On change de carte dans une pièce fermée : on ne le voit pas.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const fogDown = new THREE.Color('#15171b');
  const envRTs: THREE.WebGLRenderTarget[] = [];
  const skyMaps = await Promise.all(SKIES.map(async (k) => {
    const t = await loaders.image.loadAsync(k.image);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    return t;
  }));
  await breathe();
  for (const k of SKIES) {
    const t = await loaders.hdr.loadAsync(k.light);
    t.mapping = THREE.EquirectangularReflectionMapping;
    envRTs.push(pmrem.fromEquirectangular(t)); t.dispose();
    await breathe();
  }
  scene.environment = envRTs[0].texture;
  const mood = makeMood();
  const sky = makeSky(skyMaps);
  scene.add(sky.mesh);
  scene.background = fogDown;

  // brume : la couleur de l'horizon de ce ciel, pour que la ville s'y fonde au loin
  const fog = new THREE.FogExp2('#e3d3bb', 0.0015);
  scene.fog = fog;

  const sun = new THREE.DirectionalLight('#fff0dc', 3.4);
  sun.castShadow = true;
  const shadowSize = quality === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 400;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#cfe0ff', '#5a4a38', 0.15);
  scene.add(hemi);
  // Une seule lampe d'intérieur, déplacée dans le bâtiment où l'on entre :
  // le nombre de lumières reste fixe, aucun matériau n'est recompilé en chemin.
  const lamp = new THREE.PointLight('#ffe6c8', 0, 11, 1.5);
  scene.add(lamp);

  // ---------------------------------------------------------------- ville
  await breathe();
  const tex = makeTextures(rnd, renderer.capabilities.getMaxAnisotropy());
  await breathe();
  const city = buildCity(scene, tex, rnd, quality);
  await breathe();
  // Opaques par défaut ; ils ne deviennent transparents que pendant les rayons X.
  city.fade.forEach((m) => { m.transparent = false; m.depthWrite = true; });
  const streetGlow = makeStreetGlow(city.props.lamps, city.farLamps);
  scene.add(streetGlow.group);
  const lanterns: THREE.MeshStandardMaterial[] = [];
  const life = buildLife(scene, rnd, tex.cloud, city.keys.buildings.bakery.chimney, quality);
  await breathe();
  const B = city.keys.buildings;
  const anchors: Record<AnchorName, THREE.Vector3> = {
    bakery: B.bakery.tag, sport: B.sport.tag, cinema: B.cinema.tag, asso: B.asso.tag,
    server: new THREE.Vector3(-20, -2.5, -25), plot: new THREE.Vector3(29, 6, -8),
  };

  // impulsions dans les câbles
  const pulseG = new THREE.SphereGeometry(0.16, 10, 8);
  const pulses = city.cables.curves.slice(0, 4).flatMap((c, i) => Array.from({ length: 4 }, (_, k) => {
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
  const noAo: THREE.Object3D[] = [];
  if (quality === 'high') {
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.blendIntensity = 0.9;
    gtao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.4, thickness: 1.5, scale: 1, samples: 12 });
    // Les normales de l'occlusion ignorent la découpe des feuillages : chaque arbre y comptait pour un
    // rectangle plein. On les cache pendant cette passe, avec le ciel et les panneaux lumineux.
    const g = gtao as unknown as { _overrideVisibility(): void; _visibilityCache: THREE.Object3D[] }, hide = g._overrideVisibility.bind(gtao);
    g._overrideVisibility = () => {
      hide();
      scene.traverseVisible((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && !Array.isArray(m) && (m.alphaTest > 0 || m.transparent) && !(o as THREE.SkinnedMesh).isSkinnedMesh) { noAo.push(o); }
      });
      noAo.forEach((o) => { o.visible = false; g._visibilityCache.push(o); });
      noAo.length = 0;
    };
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.5, 0.93);
  composer.addPass(bloom);
  const output = new OutputPass();
  // réglage que la passe ne ferait qu'à sa première image (et qui recompilerait son shader) :
  // posé d'avance, le shader compilé en arrière-plan (warmPasses) est le bon
  output.material.defines = { SRGB_TRANSFER: '', NEUTRAL_TONE_MAPPING: '' };
  Object.assign(output, { _outputColorSpace: renderer.outputColorSpace, _toneMapping: renderer.toneMapping });
  composer.addPass(output);
  // sans MSAA (qualité basse), un anticrénelage en fin de chaîne : les arêtes fines ne scintillent plus
  if (quality === 'low') composer.addPass(new SMAAPass());

  // ---------------------------------------------------------------- défilement
  // Positions des chapitres mises en cache (lire la mise en page à chaque image coûte).
  let tops: number[] = [], heights: number[] = [];
  function measure() {
    const y = window.scrollY;
    tops = chapters.map((c) => c.getBoundingClientRect().top + y);
    heights = chapters.map((c) => Math.max(1, c.offsetHeight));
  }
  /** Position de lecture en chapitres : 2,5 = la moitié du chapitre 2. */
  function readScroll(): number {
    const y = window.scrollY;
    let i = 0;
    for (let k = 0; k < tops.length; k++) if (tops[k] <= y + 1) i = k;
    return Math.min(chapters.length - 0.001, i + clamp((y - tops[i]) / heights[i]));
  }

  let viewW = 1, viewH = 1;
  function resize() {
    viewW = canvas.clientWidth || window.innerWidth; viewH = canvas.clientHeight || window.innerHeight;
    // même taille : on ne touche pas au canvas (le redimensionner attend la carte graphique)
    const now = renderer.getSize(size);
    if (now.x !== viewW || now.y !== viewH) renderer.setSize(viewW, viewH, false);
    composer.setSize(viewW, viewH);
    renderer.getDrawingBufferSize(size);
    camera.aspect = viewW / viewH;
    measure();
  }
  resize();
  window.addEventListener('resize', resize);
  const ro = new ResizeObserver(measure);
  ro.observe(document.body);

  // ---------------------------------------------------------------- trajet
  const keys: Key[] = makePath(city.keys);
  const camCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.p), false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.l), false, 'centripetal');
  const isStop = (k: Key) => (k.hold ?? 0) > 0 || !!k.stop;
  /** Position sur le trajet (en images clés, 3,5 = entre la 3e et la 4e) pour une position de lecture. */
  function keyAt(s: number): number {
    for (let k = 0; k < keys.length - 1; k++) {
      const a = keys[k], b = keys[k + 1], start = a.at + (a.hold ?? 0);
      if (s < start) return k;
      if (s < b.at) {
        const t = (s - start) / (b.at - start), sa = isStop(a), sb = isStop(b);
        // départ et arrivée en douceur aux arrêts ; vitesse continue aux points de passage
        const e = sa && sb ? t * t * (3 - 2 * t) : sa ? t * t * (2 - t) : sb ? 1 - (1 - t) * (1 - t) * (1 + t) : t;
        return k + e;
      }
    }
    return keys.length - 1;
  }
  const lerpKey = (u: number, f: (k: Key) => number) => {
    const k = Math.floor(u), t = u - k;
    const a = f(keys[k]), b = f(keys[Math.min(keys.length - 1, k + 1)]);
    return a + (b - a) * t * t * (3 - 2 * t);
  };

  // ---------------------------------------------------------------- boucle
  let xray = 0, xrayTarget = 0, raf = 0, time = 0, last = performance.now(), roll = 0, lastYaw = 0;
  let s = readScroll();
  const timers: Timers = { order: 0, coucou: 0, gym: 0, tv: 0, film: 0, sms: 0 };
  const camP = new THREE.Vector3(), camL = new THREE.Vector3(), proj = new THREE.Vector3();
  let transparentNow = false, streetK = 0;
  const cloudC = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  const roomAt = city.roomLights.map((l) => ({ p: l.position.clone(), c: l.color.clone(), d: l.distance }));
  let shadowExtent = 0;
  // qualité adaptative : on mesure la durée des images une fois la ville compilée
  let ema = 16, slowFor = 0, level = 0, started = 0;
  function degrade() {
    level++;
    if (level === 1 && gtao) { gtao.enabled = false; gtao = null; }
    else if (level <= 3) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); }
    else if (level === 4) { bloom.enabled = false; sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(1024, 1024); }
  }

  const vue: { quartierVue?: number[] } = new URLSearchParams(location.search).has('mesures') ? (window as unknown as { quartierVue?: number[] }) : {};
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const raw = Math.max(0, now - last);
    const dt = Math.min(0.05, raw / 1000);
    last = now;
    if (!reduceMotion) time += dt;
    if (adaptive && level < 4) {
      started += dt;
      if (started > 3 && raw < 200) {
        ema += (raw - ema) * 0.05;
        slowFor = ema > 25 ? slowFor + dt : Math.max(0, slowFor - dt);
        if (slowFor > 2) { degrade(); slowFor = 0; ema = 16; }
      }
    }

    // la lecture suit le défilement avec un peu d'inertie : la caméra glisse au lieu de sauter
    const goal = readScroll();
    s += (goal - s) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 4.5));
    if (Math.abs(goal - s) < 1e-4) s = goal;

    const u = keyAt(s);
    const n = keys.length - 1;
    camCurve.getPoint(u / n, camP); lookCurve.getPoint(u / n, camL);
    camera.position.copy(camP);
    camera.up.set(0, 1, 0);
    camera.lookAt(camL);
    // légère inclinaison dans les virages, comme une caméra embarquée ; jamais dans les pièces
    const yaw = Math.atan2(camL.x - camP.x, camL.z - camP.z);
    let dy = yaw - lastYaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
    lastYaw = yaw;
    const fovKey = lerpKey(u, (k) => k.fov ?? 42);
    const targetRoll = reduceMotion || dt === 0 || fovKey > 44 ? 0 : clamp((dy / dt) * 0.05, -0.05, 0.05);
    roll += (targetRoll - roll) * (1 - Math.exp(-dt * 4));
    camera.rotateZ(roll);
    // `?mesures` : point de vue libre, pour contrôler un mur ou un virage (voir docs/quartier.md)
    if (vue.quartierVue?.length === 6) { const v = vue.quartierVue; camera.position.set(v[0], v[1], v[2]); camP.copy(camera.position); camera.lookAt(v[3], v[4], v[5]); }

    // champ : élargi dans les pièces et sur écran étroit (on n'y recule pas, on traverserait les murs)
    camera.fov = camera.aspect < 1 ? fovKey + (1 - camera.aspect) * 34 : fovKey;
    // gros plans : l'objet regardé se décale pour laisser la place au texte
    const focus = lerpKey(u, (k) => k.focus ?? 0);
    const side = sides[Math.min(sides.length - 1, Math.floor(s))] ?? 'left';
    let sx = 0, sy = 0;
    if (viewW >= 640) sx = (side === 'right' ? -1 : 1) * Math.min(0.42, 470 / viewW) * focus;
    else sy = 0.36 * focus;
    if (Math.abs(sx) + Math.abs(sy) > 1e-3) camera.setViewOffset(viewW, viewH, -sx * viewW / 2, sy * viewH / 2, viewW, viewH);
    else { camera.clearViewOffset(); camera.updateProjectionMatrix(); }

    // ombres : la boîte d'ombre suit le regard et s'élargit quand on prend de la hauteur
    const ext = clamp(camP.y * 1.3 + 25, 38, 140);
    if (Math.abs(ext - shadowExtent) > 2) {
      shadowExtent = ext;
      const sc = sun.shadow.camera;
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
      sc.updateProjectionMatrix();
    }
    sun.target.position.set(camL.x, 0, camL.z);
    // l'heure qu'il est : tout se règle sur la position de lecture (light.ts)
    const M = mood(s);
    sun.position.copy(sun.target.position).addScaledVector(M.dir, 200);
    sun.color.copy(M.sunC); sun.intensity = M.sun;
    renderer.toneMappingExposure = M.exposure;
    bloom.strength = 0.16 + M.city * 0.22; bloom.threshold = 0.95 - M.city * 0.1;

    // scènes des bâtiments : un chronomètre par scène, remis à zéro si l'on remonte
    (Object.keys(TRIGGERS) as (keyof Timers)[]).forEach((k) => {
      timers[k] = s >= TRIGGERS[k] ? (reduceMotion ? 10 : timers[k] + dt) : 0;
    });
    city.keys.update(s, time, reduceMotion ? 0 : dt, timers);

    // dans une pièce : la lampe s'y allume ; dans la salle obscure, le jour s'éteint
    // la lampe s'allume dès qu'on approche (vue de la rue, la boutique n'est pas un trou noir),
    // et donne toute sa lumière une fois dedans
    let inside = 0, near = 0, room: KeyName = 'bakery';
    (Object.keys(INSIDE) as KeyName[]).forEach((k) => {
      const r = INSIDE[k], b = band(s, r), n = band(s, [r[0] - 0.3, r[1] - 0.2, r[2] + 0.1, r[3] + 0.2]);
      if (Math.max(b, n) > Math.max(inside, near)) { inside = b; near = n; room = k; }
    });
    const dark = band(s, DARK);
    lamp.position.copy(B[room].light);
    lamp.intensity = Math.max(inside * 8.5, near * (6 + M.city * 6)) * (1 - dark * 0.9);
    scene.environmentIntensity = M.env * (1 - dark * 0.85);
    const envK = s < 3.62 ? 0 : s < 4.56 ? 1 : 2; // dans la salle de sport, puis dans la salle obscure
    if (scene.environment !== envRTs[envK].texture) scene.environment = envRTs[envK].texture;
    scene.environmentRotation.set(0, envRotation(M.dir), 0);
    hemi.color.copy(M.hemiC); hemi.intensity = M.hemi * (1 - dark * 0.9);
    city.night(M.city);
    life.setLights(M.city);
    streetGlow.set(M.city);
    lanterns.forEach((m) => { m.emissiveIntensity = 0.6 + M.city * 4; });

    // rayons X : sol et murs s'effacent ; sous la place, toujours
    xray += (xrayTarget - xray) * (reduceMotion ? 1 : 0.08);
    const down = band(s, UNDERGROUND);
    const see = Math.max(xray, down);
    const opacity = 1 - see * 0.85;
    const nowTransparent = opacity < 0.995;
    if (nowTransparent !== transparentNow) {
      transparentNow = nowTransparent;
      city.fade.forEach((m) => { m.transparent = nowTransparent; m.depthWrite = !nowTransparent; m.needsUpdate = true; });
    }
    if (nowTransparent) city.fade.forEach((m) => { m.opacity = opacity; });
    city.cables.material.opacity = see;
    city.cables.plotMaterial.opacity = see * 0.8;
    // Deux lampes réelles, partagées : la salle des machines, et avant et après elle la rue
    // (aux places de STREET_LIGHTS). Leur nombre ne change pas : rien n'est recompilé.
    let street = 0;
    STREET_LIGHTS.forEach((l, k) => { const v = streetLevel(s, k); if (v > street) { street = v; streetK = k; } });
    city.roomLights.forEach((l, i) => {
      if (street > 0) { l.position.fromArray(STREET_LIGHTS[streetK].at[i]); l.color.set('#ffb76a'); l.distance = 34; l.intensity = street * STREET_LIGHTS[streetK].k; }
      else { l.position.copy(roomAt[i].p); l.color.copy(roomAt[i].c); l.distance = roomAt[i].d; l.intensity = see * (i ? 10 : 14); }
    });
    // sous terre, on ne voit plus le ciel (il serait vu par en dessous) : fond sombre
    sky.mesh.visible = down < 0.5;
    sky.update(M, camP);
    life.tintClouds(cloudC.copy(M.fogC).lerp(white, 0.4), 0);
    fog.color.copy(M.fogC).lerp(fogDown, down);
    fog.density = M.fog * (1 - down * 0.6) * (1 - inside * 0.8);
    if (opts.plan) opts.plan.style.opacity = clamp(1 - focus * 1.6).toFixed(2);
    if (opts.dot) {
      const L = lucieAt(s);
      const onMap = L.visible ? L : { x: clamp(camP.x, -28, 34), z: clamp(camP.z, -30, 22) };
      opts.dot.setAttribute('transform', `translate(${onMap.x.toFixed(2)} ${onMap.z.toFixed(2)})`);
    }
    for (const p of pulses) { const v = (time * 0.3 + p.o) % 1; p.c.getPoint(v, p.m.position); (p.m.material as THREE.MeshBasicMaterial).opacity = see * Math.sin(v * Math.PI); }
    city.racks.forEach((l, i) => { l.emissiveIntensity = 0.3 + (Math.sin(time * 3 + i * 1.7) > 0.3 ? 1.6 : 0.2) * (0.3 + see * 0.7); });
    if (gtao) gtao.enabled = see < 0.2;

    // la ville vit
    const step = lucieAt(s);
    const onRoad = step.visible ? [{ x: step.x, z: step.z }] : [];
    if (camera.position.y < 3.5) {
      onRoad.push({ x: camera.position.x, z: camera.position.z });
      // et personne ne se gare entre la caméra et Lucie : on laisse la vue libre, comme un passage
      const dx = step.x - camera.position.x, dz = step.z - camera.position.z, far = Math.hypot(dx, dz);
      if (step.visible && far < 13) for (let k = 1.5; k < far; k += 1.5) onRoad.push({ x: camera.position.x + (dx * k) / far, z: camera.position.z + (dz * k) / far });
    }
    life.update(time, reduceMotion ? 0 : dt, onRoad);
    const a = city.anim;
    a.jet.scale.y = 1 + Math.sin(time * 5) * 0.12;
    const rp = (time * 0.6) % 1; a.ripple.scale.setScalar(0.5 + rp * 3); (a.ripple.material as THREE.MeshStandardMaterial).opacity = 0.6 * (1 - rp);
    a.jib.rotation.y = Math.sin(time * 0.12) * 1.3; a.load.rotation.y = Math.sin(time * 0.8) * 0.15;

    // étiquettes, en vue d'ensemble : des épingles. Chacune monte au-dessus de son bâtiment
    // juste assez pour ne pas recouvrir celles déjà posées (des plus basses à l'écran aux plus hautes).
    const show = band(s, [0.6, 0.95, 1.4, 1.7]);
    if (show > 0) {
      const items = tags.map((t) => {
        proj.copy(anchors[t.at]).project(camera);
        let o = proj.z < 1 ? show : 0;
        if (t.at === 'server') o *= see;
        return { t, x: (proj.x + 1) / 2 * viewW, y: (1 - proj.y) / 2 * viewH, o, w: t.el.offsetWidth, h: t.el.offsetHeight };
      }).sort((a, b) => b.y - a.y);
      const placed: [number, number, number, number][] = [];
      for (const it of items) {
        let lift = 14;
        if (it.o > 0.05) {
          const hit = () => placed.some(([x0, x1, y0, y1]) => it.x + it.w / 2 + 6 > x0 && it.x - it.w / 2 - 6 < x1 && it.y - lift > y0 - 6 && it.y - lift - it.h < y1 + 6);
          while (hit() && lift < 400) lift += 6;
          placed.push([it.x - it.w / 2, it.x + it.w / 2, it.y - lift - it.h, it.y - lift]);
        }
        const el = it.t.el;
        el.style.opacity = it.o.toFixed(2);
        el.style.pointerEvents = it.o > 0.5 ? 'auto' : 'none';
        el.tabIndex = it.o > 0.5 ? 0 : -1;
        el.style.setProperty('--lift', `${lift}px`);
        // les étiquettes basses passent devant les tiges des étiquettes hautes, qui les traversent
        el.style.zIndex = String(1000 - Math.round(lift));
        el.style.transform = `translate(${it.x}px, ${it.y - lift}px) translate(-50%, -100%)`;
      }
    } else {
      for (const t of tags) { t.el.style.opacity = '0'; t.el.style.pointerEvents = 'none'; t.el.tabIndex = -1; }
    }

    renderer.shadowMap.needsUpdate = true;
    composer.render(dt);
  }
  // Shaders compilés en arrière-plan avant tout affichage (voir warmup.ts) : la première image
  // et chaque arrivée (matières, modèles, arbres, voitures, grue) n'en compilent plus aucun
  // d'un bloc dans le fil principal, qui figeait la page plusieurs secondes au chargement.
  const warmup = makeWarmup(renderer, camera, scene, target, () => (gtao as unknown as { normalMaterial?: THREE.Material } | null)?.normalMaterial ?? null);

  // Matières photographiques de toute la ville, puis bâtiments modélisés : téléchargés pendant
  // que la ville se compile, ils remplacent les textures peintes et l'enveloppe procédurale
  // une fois leurs shaders prêts. Chacun est préparé hors scène, puis montré d'un coup.
  let alive = true;
  const pending: Promise<unknown>[] = [];
  const track = <T,>(p: Promise<T>) => { pending.push(p.catch(() => undefined)); return p; };
  /** Compile `root` hors scène, puis l'affiche (`show`) si le moteur vit encore. */
  const stage = async (root: THREE.Object3D, show: () => void) => {
    await warmup(root);
    if (alive) show();
  };
  const adoptMaterial = (m: THREE.Material) => {
    if (m.transparent || city.fade.includes(m)) return; // verres : toujours transparents, hors du fondu
    m.transparent = transparentNow; m.depthWrite = !transparentNow;
    city.fade.push(m);
  };
  const initial = Promise.all([
    warmup(scene),
    warmPasses(renderer, camera, target, composer.passes.map((pass, i) => ({ pass, toScreen: i === composer.passes.length - 1 }))),
  ]);
  track(initial.then(() => applyPbr(tex, city.surfaces, loaders, quality, renderer.capabilities.getMaxAnisotropy(), () => alive, (swap) => warmup(scene, swap))))
    .catch((err) => console.warn('Quartier : matières photographiques indisponibles', err));
  const propsGroup = new THREE.Group();
  track(loadProps(propsGroup, city.props, loaders.gltf, quality, adoptMaterial, () => alive)
    .then(() => stage(propsGroup, () => {
      scene.add(propsGroup); city.props.group.visible = false;
      propsGroup.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m?.name === 'lanterne' && !lanterns.includes(m)) lanterns.push(m); });
    })))
    .catch((err) => console.warn('Quartier : arbres et mobilier modélisés indisponibles, volumes simples gardés', err));
  // chantier et grue : la tête de la grue tourne et la charge se balance, comme avant
  track(loaders.gltf.loadAsync(quality === 'high' ? '/quartier/chantier.glb' : '/quartier/chantier-basse.glb').then((g) => {
    if (!alive) return;
    const root = g.scene;
    const tete = root.children.find((c) => c.name.startsWith('grue_tete'));
    const charge = tete?.children.find((c) => c.name.startsWith('grue_charge'));
    if (!tete || !charge) throw new Error('grue incomplète');
    root.position.set(29, 0, -8);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      (Array.isArray(m.material) ? m.material : [m.material]).forEach(adoptMaterial);
    });
    return stage(root, () => {
      scene.add(root);
      city.site.group.visible = false; city.site.crane.visible = false;
      city.anim.jib = tete; city.anim.load = charge;
    });
  })).catch((err) => console.warn('Quartier : chantier modélisé indisponible, version simple gardée', err));
  track(loaders.gltf.loadAsync('/quartier/voitures.glb').then((g) => {
    if (!alive) return;
    const cars = new THREE.Group();
    const show = life.adoptCars(g.scene, cars);
    return stage(cars, () => { scene.add(cars); show(); });
  })).catch((err) => console.warn('Quartier : voitures modélisées indisponibles, voitures simples gardées', err));
  // passants et personnages des bâtiments, MakeHuman : à la place des silhouettes simples
  track(loaders.gltf.loadAsync(PEOPLE[quality]).then((g) => {
    if (!alive) return;
    const templates = prepareTemplates(g.scene, quality === 'high');
    if (!templates.length) throw new Error('aucun personnage');
    const crowd = new THREE.Group();
    const showStreet = life.adoptPeople(templates, crowd);
    const showKeys = city.keys.adoptPeople(templates, crowd);
    return stage(crowd, () => { showStreet(); scene.add(crowd); showKeys(); });
  })).catch((err) => console.warn('Quartier : personnages modélisés indisponibles, silhouettes gardées', err));
  // bâtiments qu'on visite, modélisés : chacun remplace son enveloppe procédurale à l'arrivée
  (Object.keys(MODELS) as (keyof typeof MODELS)[]).forEach((key) => {
    track(loaders.gltf.loadAsync(MODELS[key][quality]).then((g) => {
      if (!alive) return;
      const show = city.keys.adopt[key]?.(g.scene, (m) => {
        const st = m as THREE.MeshStandardMaterial;
        // reflets mesurés : verre, laiton et zinc des modèles sont trop lisses sous ce ciel lumineux
        if (st.isMeshStandardMaterial && !st.userData.bakedAo) {
          if (st.metalness > 0.5) st.roughness = Math.max(st.roughness, 0.35);
          st.envMapIntensity = st.transparent ? 0.5 : 0.85;
          if (st.transparent) st.roughness = Math.max(st.roughness, 0.1);
          if (st.aoMap) st.aoMapIntensity = 0.8;
        }
        adoptMaterial(m);
      });
      if (show) return stage(g.scene, show);
    })).catch((err) => console.warn(`Quartier : modèle « ${key} » indisponible, version procédurale gardée`, err));
  });

  // La ville procédurale s'affiche dès que ses shaders sont prêts (le texte reste lisible et la
  // page défile pendant ce temps). La première image envoie encore textures et géométrie à la
  // carte (une demi-seconde) : elle passe avant le fondu d'apparition, le canvas est invisible.
  await initial;
  raf = requestAnimationFrame(frame);

  // Préchauffage. Le premier passage sous la place rend toute la ville transparente d'un coup
  // (un programme de shader neuf par matière) : la caméra ramait la première fois. Une fois tout
  // chargé, on compile la variante transparente de chaque matière sur des copies (l'image continue
  // d'avancer) et on envoie toutes les textures, pendant que le lecteur est encore en haut de page.
  const warm = async () => {
    await Promise.all(pending);
    if (!alive) return;
    if (new URLSearchParams(location.search).has('mesures')) {
      // `?mesures` : ce que pèse chaque objet, dans la console
      const rows: { objet: string; triangles: number; ombre: boolean }[] = [];
      scene.traverse((o) => {
        const m = o as THREE.InstancedMesh; if (!m.isMesh || !m.visible) return;
        const g = m.geometry, t = ((g.index?.count ?? g.getAttribute('position').count) / 3) * (m.isInstancedMesh ? m.count : 1);
        rows.push({ objet: `${(m.material as THREE.Material).name || m.name || m.type} ${m.isInstancedMesh ? `×${m.count}` : ''}`, triangles: Math.round(t), ombre: m.castShadow });
      });
      console.warn('BOUTIQUES ' + city.shops.map((b) => `${b.trade} ${b.at.toArray().map((v) => v.toFixed(1))} ${b.out.toArray().map((v) => v.toFixed(0))}`).join(' ; '));
      console.warn('EMPRISES ' + JSON.stringify(city.footprints.map((f) => f.map((v) => Math.round(v * 100) / 100))));
      console.warn('MESURES ' + JSON.stringify(rows.sort((a, b) => b.triangles - a.triangles).slice(0, 24)));
    }
    const textures = new Set<THREE.Texture>();
    scene.traverse((o) => {
      const mats = (o as THREE.Mesh).material;
      (Array.isArray(mats) ? mats : mats ? [mats] : []).forEach((m: THREE.Material) => {
        Object.values(m).forEach((v) => { if (v instanceof THREE.Texture) textures.add(v); });
      });
    });
    for (const t of textures) { renderer.initTexture(t); }
    const swap = new Map<THREE.Material, THREE.Material>();
    for (const m of city.fade) swap.set(m, variant(m, (c) => { c.transparent = !transparentNow; c.depthWrite = transparentNow; }));
    await warmup(scene, swap);
  };
  warm().catch((err) => console.warn('Quartier : préchauffage incomplet', err));

  return {
    setXray(on) { xrayTarget = on ? 1 : 0; },
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      loaders.dispose();
      window.removeEventListener('resize', resize);
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat: THREE.Material) => {
          Object.values(mat).forEach((v) => { if (v instanceof THREE.Texture) v.dispose(); });
          mat.dispose();
        });
      });
      envRTs.forEach((t) => t.dispose()); skyMaps.forEach((t) => t.dispose()); pmrem.dispose(); target.dispose(); composer.dispose(); renderer.dispose();
    },
  };
}

function clamp(x: number, a = 0, b = 1) { return Math.min(b, Math.max(a, x)); }

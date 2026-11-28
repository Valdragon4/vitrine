import * as THREE from 'three';
import { copyPatch } from './shaders';

/**
 * Compilation des shaders en arrière-plan, sans geler l'image.
 *
 * three compile un programme au premier tracé de l'objet qui en a besoin, d'un bloc, dans le
 * fil principal : sous Direct3D, environ 200 ms par programme. Au chargement, chaque arrivée
 * (premier rendu, matières photographiques, bâtiments modélisés, arbres, voitures, grue)
 * en demandait une série : la page restait figée des secondes entières.
 *
 * Ici, on compile d'abord avec `compileAsync` (en parallèle, hors du fil principal quand le
 * navigateur le permet), sur des maillages « mandataires » qui partagent la géométrie des vrais
 * objets ; l'objet n'entre dans la scène, ou la matière ne change, qu'une fois ses programmes
 * prêts. Trois passes sont couvertes : le rendu principal, les normales du GTAO et les ombres.
 * Leurs programmes sont mis en cache par three et resservent tels quels au vrai rendu.
 */

/**
 * Rend la main au navigateur (une image, puis les événements en attente). Onglet en arrière-plan :
 * plus d'images, la minuterie prend le relais pour que le chargement continue.
 */
export const breathe = () => new Promise<void>((r) => {
  const t = setTimeout(r, 100);
  requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); });
});

/**
 * Lance la compilation par paquets : la partie synchrone de `compileAsync` (texte des shaders,
 * appels WebGL) prend quelques ms par programme, des centaines d'un bloc pour toute la ville.
 */
async function compileInChunks(renderer: THREE.WebGLRenderer, camera: THREE.Camera, objects: THREE.Object3D[], targetScene: THREE.Scene,
  target: THREE.WebGLRenderTarget | null, size = 8): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  for (let i = 0; i < objects.length; i += size) {
    if (i) await breathe();
    const g = new THREE.Group();
    objects.slice(i, i + size).forEach((o) => g.add(o));
    renderer.setRenderTarget(target);
    jobs.push(renderer.compileAsync(g, camera, targetScene));
    renderer.setRenderTarget(null);
  }
  await Promise.all(jobs);
}

const shadowSide = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;

/** Copie d'une matière avec un changement, mêmes réglages de compilation (grain des modèles, etc.). */
export function variant<M extends THREE.Material>(m: M, change: (c: M) => void): M {
  const c = m.clone() as M;
  copyPatch(m, c);   // mêmes retouches de shader (grain, découpe) : même programme que l'original
  change(c);
  return c;
}

export interface Warmup {
  /**
   * Compile tout ce que demandent `roots` (hors scène ou dans la scène). Avec `swap`, seules les
   * matières remplacées comptent, sous leur nouvelle forme : on prépare un changement de matière
   * avant de l'appliquer.
   */
  (roots: THREE.Object3D | THREE.Object3D[], swap?: Map<THREE.Material, THREE.Material>): Promise<void>;
}

/**
 * Matières du post-traitement (GTAO, bloom, anticrénelage, sortie) : hors de la scène, elles se
 * compilaient d'un bloc à la première image (le GTAO à lui seul, plus d'une seconde sous
 * Direct3D). Compilées ici sur un triangle plein écran de même forme que celui des passes
 * (position et uv, sans normale : la normale changerait le programme). `toScreen` : passes rendues
 * à l'écran (la dernière), les autres le sont dans une cible.
 */
export async function warmPasses(renderer: THREE.WebGLRenderer, camera: THREE.Camera, target: THREE.WebGLRenderTarget,
  passes: { pass: object; toScreen: boolean }[]): Promise<void> {
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  const groups = { rt: new THREE.Scene(), screen: new THREE.Scene() };
  const seen = new Set<THREE.Material>();
  for (const { pass, toScreen } of passes) {
    const found: THREE.Material[] = [];
    for (const v of Object.values(pass)) {
      if (v instanceof THREE.ShaderMaterial) found.push(v);
      else if (Array.isArray(v)) v.forEach((x) => { if (x instanceof THREE.ShaderMaterial) found.push(x); });
    }
    for (const m of found) {
      if (seen.has(m)) continue;
      seen.add(m);
      const mesh = new THREE.Mesh(quad, m);
      mesh.frustumCulled = false;
      (toScreen ? groups.screen : groups.rt).add(mesh);
    }
  }
  renderer.setRenderTarget(target);
  const a = renderer.compileAsync(groups.rt, camera);
  renderer.setRenderTarget(null);
  const b = renderer.compileAsync(groups.screen, camera);
  await Promise.all([a, b]);
}

export function makeWarmup(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene,
  target: THREE.WebGLRenderTarget, normalOverride: () => THREE.Material | null): Warmup {
  // les ombres se rendent sans brouillard ni environnement : une scène vide en tient lieu
  const bare = new THREE.Scene();
  const white = new THREE.Color(1, 1, 1);
  const depthFor = new Map<string, THREE.MeshDepthMaterial>();

  return async (roots, swap) => {
    const lit = new THREE.Group(), shadow = new THREE.Group();
    const seen = new Set<string>();
    for (const root of Array.isArray(roots) ? roots : [roots]) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const inst = (mesh as THREE.InstancedMesh).isInstancedMesh === true;
        const col = inst && !!(mesh as THREE.InstancedMesh).instanceColor;
        const geo = mesh.geometry;
        const sig = `${(mesh as THREE.SkinnedMesh).isSkinnedMesh === true}|${inst}|${col}|${Object.keys(geo.attributes).sort().join()}|${Object.keys(geo.morphAttributes).join()}`;
        const proxy = (group: THREE.Group, mat: THREE.Material, key: string) => {
          if (seen.has(key)) return;
          seen.add(key);
          const skin = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? mesh as THREE.SkinnedMesh : null;
          let p: THREE.Mesh;
          if (skin) {
            // personnages : même squelette, sinon le programme compilé n'aurait pas le skinning
            const s = new THREE.SkinnedMesh(geo, mat);
            s.bind(skin.skeleton, skin.bindMatrix);
            p = s;
          } else p = inst ? new THREE.InstancedMesh(geo, mat, 1) : new THREE.Mesh(geo, mat);
          if (col) (p as THREE.InstancedMesh).setColorAt(0, white);
          p.receiveShadow = mesh.receiveShadow;
          group.add(p);
        };
        for (const m0 of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (!m0) continue;
          if (swap && !swap.has(m0)) continue;
          const m = swap?.get(m0) ?? m0;
          proxy(lit, m, `${sig}|m|${m.uuid}`);
          const normal = normalOverride();
          if (normal) proxy(lit, normal, `${sig}|n`);
          if (mesh.castShadow) {
            // même matière d'ombre que three (WebGLShadowMap.getDepthMaterial)
            const sm = m as THREE.MeshStandardMaterial;
            const side = m.shadowSide ?? shadowSide[m.side as keyof typeof shadowSide];
            const cut = sm.alphaTest > 0 || m.alphaToCoverage;
            const dk = `${side}|${!!sm.map}|${!!sm.alphaMap}|${cut}`;
            let d = depthFor.get(dk);
            if (!d) {
              d = new THREE.MeshDepthMaterial({ side, map: sm.map ?? null, alphaMap: sm.alphaMap ?? null, alphaTest: m.alphaToCoverage ? 0.5 : sm.alphaTest });
              depthFor.set(dk, d);
            }
            proxy(shadow, d, `${sig}|d|${dk}`);
          }
        }
      });
    }
    if (!lit.children.length && !shadow.children.length) return;
    // la ville est rendue dans la cible du composer (sans rendu tonal) : three la lit pendant la
    // partie synchrone de compileAsync, on la relâche aussitôt
    await Promise.all([
      compileInChunks(renderer, camera, [...lit.children], scene, target),
      compileInChunks(renderer, camera, [...shadow.children], bare, target),
    ]);
  };
}
